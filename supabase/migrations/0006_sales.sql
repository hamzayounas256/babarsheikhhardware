-- 0006_sales.sql
-- Customers, enquiries (product / spare-part / general), quotations, invoices and offline payments.
--
-- Public visitors never write to these tables directly. Submissions arrive through the Next.js
-- server, which validates input, rate-limits, and calls create_enquiry() with the service key.
-- create_enquiry() re-reads every product, price and publication status from the database and
-- ignores anything the browser claimed about them.

create or replace function public.normalize_phone(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when digits = '' then null
    when digits like '00%' then substr(digits, 3)
    when digits like '0%' then '92' || substr(digits, 2)      -- Pakistani local format 03xx... -> 923xx...
    else digits end
  from (select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g') as digits) d
$$;

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  phone text,
  phone_normalized text,
  whatsapp text,
  email text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index customers_phone_key on public.customers (phone_normalized) where phone_normalized is not null;
create index customers_email_idx on public.customers (lower(email)) where email is not null;
create index customers_name_trgm_idx on public.customers using gin (lower(name) extensions.gin_trgm_ops);
create trigger customers_updated_at before update on public.customers
  for each row execute function public.set_updated_at();

create or replace function public.customers_normalize_phone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.phone_normalized := public.normalize_phone(new.phone);
  return new;
end;
$$;
create trigger customers_phone before insert or update of phone on public.customers
  for each row execute function public.customers_normalize_phone();

-- ---------------------------------------------------------------------------
-- Enquiries
-- ---------------------------------------------------------------------------
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  reference text unique,
  type text not null check (type in ('product','spare_part','general','contact')),
  customer_id uuid references public.customers (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text not null,
  whatsapp text,
  email text,
  message text check (message is null or length(message) <= 4000),
  preferred_contact text check (preferred_contact in ('phone','whatsapp','email')),
  status text not null default 'new' check (status in ('new','contacted','quoted','won','lost','closed')),
  assigned_to uuid references public.profiles (id) on delete set null,
  locale text,
  client_token text unique check (client_token is null or length(client_token) between 16 and 100),
  appliance jsonb not null default '{}'::jsonb check (jsonb_typeof(appliance) = 'object'),
  source_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index enquiries_status_idx on public.enquiries (status, created_at desc);
create index enquiries_customer_idx on public.enquiries (customer_id);
create index enquiries_assigned_idx on public.enquiries (assigned_to) where assigned_to is not null;
create trigger enquiries_updated_at before update on public.enquiries
  for each row execute function public.set_updated_at();
create trigger enquiries_reference before insert on public.enquiries
  for each row execute function public.assign_reference('ENQ');

create table public.enquiry_items (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  product_id uuid references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  -- snapshots: the enquiry stays meaningful even if the catalog changes later
  product_name text not null,
  variant_label text,
  sku text,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_name text,
  quoted_unit_price numeric(14,2) check (quoted_unit_price is null or quoted_unit_price >= 0),
  note text
);
create index enquiry_items_enquiry_idx on public.enquiry_items (enquiry_id);
create index enquiry_items_variant_idx on public.enquiry_items (variant_id);

create table public.enquiry_notes (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  author_id uuid references public.profiles (id) on delete set null,
  body text not null check (length(trim(body)) > 0),
  created_at timestamptz not null default now()
);
create index enquiry_notes_enquiry_idx on public.enquiry_notes (enquiry_id, created_at);

-- Customer-supplied photos live in the PRIVATE bucket.
create table public.enquiry_attachments (
  id uuid primary key default gen_random_uuid(),
  enquiry_id uuid not null references public.enquiries (id) on delete cascade,
  bucket text not null default 'private-uploads' check (bucket = 'private-uploads'),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 8388608),
  created_at timestamptz not null default now()
);
create index enquiry_attachments_enquiry_idx on public.enquiry_attachments (enquiry_id);

-- ---------------------------------------------------------------------------
-- create_enquiry(): the ONLY way a visitor's enquiry is stored. Service-role only.
-- ---------------------------------------------------------------------------
create or replace function public.create_enquiry(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_type text := p ->> 'type';
  v_token text := nullif(p ->> 'client_token', '');
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_phone text := trim(coalesce(p ->> 'phone', ''));
  v_phone_n text := public.normalize_phone(p ->> 'phone');
  v_whatsapp text := nullif(trim(coalesce(p ->> 'whatsapp', '')), '');
  v_email text := nullif(trim(coalesce(p ->> 'email', '')), '');
  v_message text := nullif(trim(coalesce(p ->> 'message', '')), '');
  v_customer uuid;
  v_enquiry public.enquiries;
  v_item jsonb;
  v_qty numeric;
  v_row record;
  v_count integer := 0;
begin
  if not public.is_service_context() then
    raise exception 'create_enquiry is restricted to the application server' using errcode = '42501';
  end if;

  if v_token is not null then
    select * into v_enquiry from public.enquiries where client_token = v_token;
    if found then
      return jsonb_build_object('id', v_enquiry.id, 'reference', v_enquiry.reference, 'duplicate', true);
    end if;
  end if;

  if v_type is null or v_type not in ('product','spare_part','general','contact') then
    raise exception 'Invalid enquiry type' using errcode = '22023';
  end if;
  if length(v_name) < 1 or length(v_name) > 120 then raise exception 'Name is required (max 120 characters)' using errcode = '22023'; end if;
  if v_phone_n is null or length(v_phone_n) not between 10 and 15 then
    raise exception 'A valid phone number is required' using errcode = '22023';
  end if;
  if v_message is not null and length(v_message) > 4000 then raise exception 'Message is too long' using errcode = '22023'; end if;
  if v_email is not null and v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Email address is not valid' using errcode = '22023';
  end if;

  insert into public.customers (name, phone, whatsapp, email)
  values (v_name, v_phone, v_whatsapp, v_email)
  on conflict (phone_normalized) where phone_normalized is not null
  do update set email = coalesce(public.customers.email, excluded.email),
                whatsapp = coalesce(public.customers.whatsapp, excluded.whatsapp)
  returning id into v_customer;

  insert into public.enquiries
    (type, customer_id, name, phone, whatsapp, email, message, preferred_contact, locale, client_token, appliance, source_url)
  values
    (v_type, v_customer, v_name, v_phone, v_whatsapp, v_email, v_message,
     nullif(p ->> 'preferred_contact', ''), nullif(p ->> 'locale', ''), v_token,
     coalesce(p -> 'appliance', '{}'::jsonb), nullif(left(p ->> 'source_url', 500), ''))
  returning * into v_enquiry;

  for v_item in select * from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) loop
    v_count := v_count + 1;
    if v_count > 50 then raise exception 'Too many items in one enquiry' using errcode = '22023'; end if;

    v_qty := (v_item ->> 'quantity')::numeric;
    if v_qty is null or v_qty <= 0 or v_qty > 100000 then
      raise exception 'Invalid quantity' using errcode = '22023';
    end if;

    -- Re-read everything from the catalog; the browser's idea of price/name/status is ignored.
    select pv.id as variant_id, pv.product_id, pv.sku, pv.name as variant_name, pv.retail_price, pv.discount_price,
           pr.name as product_name, pr.price_mode, u.name as unit_name,
           (select string_agg(coalesce(o.label, o.value, vav.value_text, vav.value_number::text), ', ' order by a.sort_order, a.name)
              from public.variant_attribute_values vav
              join public.attributes a on a.id = vav.attribute_id
              left join public.attribute_options o on o.id = vav.option_id
             where vav.variant_id = pv.id) as attr_label
      into v_row
      from public.product_variants pv
      join public.products pr on pr.id = pv.product_id
      left join public.units u on u.id = pv.selling_unit_id
     where pv.id = (v_item ->> 'variant_id')::uuid
       and pv.is_active and pv.archived_at is null and pr.status = 'published';

    if not found then
      raise exception 'One of the selected products is no longer available' using errcode = '22023';
    end if;

    insert into public.enquiry_items
      (enquiry_id, product_id, variant_id, product_name, variant_label, sku, quantity, unit_name, quoted_unit_price, note)
    values
      (v_enquiry.id, v_row.product_id, v_row.variant_id, v_row.product_name,
       coalesce(v_row.attr_label, v_row.variant_name), v_row.sku, v_qty, v_row.unit_name,
       case when v_row.price_mode = 'fixed' then coalesce(v_row.discount_price, v_row.retail_price) end,
       nullif(left(v_item ->> 'note', 500), ''));
  end loop;

  if v_type = 'product' and v_count = 0 then
    raise exception 'A product enquiry needs at least one item' using errcode = '22023';
  end if;

  return jsonb_build_object('id', v_enquiry.id, 'reference', v_enquiry.reference, 'duplicate', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Quotations
-- ---------------------------------------------------------------------------
create table public.quotations (
  id uuid primary key default gen_random_uuid(),
  reference text unique,
  enquiry_id uuid references public.enquiries (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  status text not null default 'draft' check (status in ('draft','sent','accepted','declined','expired','cancelled')),
  valid_until date,
  notes text,
  customer_notes text,
  subtotal numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  total numeric(14,2) not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_amount <= subtotal or subtotal = 0)
);
create index quotations_status_idx on public.quotations (status, created_at desc);
create index quotations_enquiry_idx on public.quotations (enquiry_id);
create trigger quotations_updated_at before update on public.quotations
  for each row execute function public.set_updated_at();
create trigger quotations_reference before insert on public.quotations
  for each row execute function public.assign_reference('QUO');

create table public.quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  description text not null check (length(trim(description)) > 0),
  sku text,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_name text,
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  sort_order integer not null default 0
);
create index quotation_items_quotation_idx on public.quotation_items (quotation_id, sort_order);

create table public.quotation_status_history (
  id bigint generated always as identity primary key,
  quotation_id uuid not null references public.quotations (id) on delete cascade,
  from_status text,
  to_status text not null,
  note text,
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index quotation_status_history_idx on public.quotation_status_history (quotation_id, created_at);

create or replace function public.quotation_status_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.quotation_status_history (quotation_id, from_status, to_status, changed_by)
    values (new.id, null, new.status, auth.uid());
    return new;
  end if;

  if new.status is distinct from old.status then
    if not (
      (old.status = 'draft' and new.status in ('sent','cancelled')) or
      (old.status = 'sent' and new.status in ('accepted','declined','expired','cancelled','draft')) or
      (old.status = 'expired' and new.status in ('draft','cancelled')) or
      (old.status = 'declined' and new.status in ('draft'))
    ) then
      raise exception 'Quotation cannot move from % to %', old.status, new.status using errcode = '23514';
    end if;
    insert into public.quotation_status_history (quotation_id, from_status, to_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  end if;

  -- an accepted quotation is a record of an agreement: its prices are frozen
  if old.status = 'accepted' and (new.discount_amount is distinct from old.discount_amount) then
    raise exception 'An accepted quotation cannot be modified' using errcode = '23514';
  end if;
  if new.status = 'draft' then
    new.total := greatest(new.subtotal - new.discount_amount, 0);
  end if;
  return new;
end;
$$;
create trigger quotations_status_ins after insert on public.quotations
  for each row execute function public.quotation_status_trigger();
create trigger quotations_status_upd before update on public.quotations
  for each row execute function public.quotation_status_trigger();

create or replace function public.document_totals_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_parent uuid;
  v_status text;
begin
  if tg_table_name = 'quotation_items' then
    v_parent := case when tg_op = 'DELETE' then old.quotation_id else new.quotation_id end;
    select status into v_status from public.quotations where id = v_parent;
    if not found then return null; end if;
    if v_status <> 'draft' then
      raise exception 'Items can only be changed while the quotation is a draft' using errcode = '23514';
    end if;
    update public.quotations q
       set subtotal = coalesce((select sum(line_total) from public.quotation_items where quotation_id = v_parent), 0)
     where q.id = v_parent;
    update public.quotations set total = greatest(subtotal - discount_amount, 0) where id = v_parent;
  else
    v_parent := case when tg_op = 'DELETE' then old.invoice_id else new.invoice_id end;
    select status into v_status from public.invoices where id = v_parent;
    if not found then return null; end if;
    if v_status <> 'draft' then
      raise exception 'Items can only be changed while the invoice is a draft' using errcode = '23514';
    end if;
    update public.invoices i
       set subtotal = coalesce((select sum(line_total) from public.invoice_items where invoice_id = v_parent), 0)
     where i.id = v_parent;
    update public.invoices set total = greatest(subtotal - discount_amount, 0) where id = v_parent;
  end if;
  return null;
end;
$$;
create trigger quotation_items_totals after insert or update or delete on public.quotation_items
  for each row execute function public.document_totals_trigger();

-- ---------------------------------------------------------------------------
-- Invoices & payments (offline payment RECORDING only; not a payment gateway)
-- ---------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique,
  quotation_id uuid references public.quotations (id) on delete set null,
  customer_id uuid references public.customers (id) on delete set null,
  status text not null default 'draft' check (status in ('draft','issued','partially_paid','paid','void')),
  issued_at timestamptz,
  due_date date,
  notes text,
  subtotal numeric(14,2) not null default 0,
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0),
  total numeric(14,2) not null default 0,
  amount_paid numeric(14,2) not null default 0 check (amount_paid >= 0),
  -- Never a certified tax invoice unless the owner configures and verifies tax registration.
  is_tax_invoice boolean not null default false check (not is_tax_invoice),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (amount_paid <= total or status = 'draft')
);
create index invoices_status_idx on public.invoices (status, created_at desc);
create index invoices_customer_idx on public.invoices (customer_id);
create trigger invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  variant_id uuid references public.product_variants (id) on delete set null,
  description text not null check (length(trim(description)) > 0),
  sku text,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_name text,
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored,
  sort_order integer not null default 0
);
create index invoice_items_invoice_idx on public.invoice_items (invoice_id, sort_order);
create trigger invoice_items_totals after insert or update or delete on public.invoice_items
  for each row execute function public.document_totals_trigger();

-- Totals on the invoice header also follow its own discount edits while in draft.
create or replace function public.invoice_header_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'draft' then
    new.total := greatest(new.subtotal - new.discount_amount, 0);
  elsif old.status <> 'draft' and (new.discount_amount is distinct from old.discount_amount) then
    raise exception 'An issued invoice cannot be modified' using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger invoices_header before update on public.invoices
  for each row execute function public.invoice_header_trigger();

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices (id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  method text not null check (method in ('cash','bank_transfer','easypaisa','jazzcash','cheque','other')),
  reference text,
  received_at timestamptz not null default now(),
  received_by uuid references public.profiles (id) on delete set null,
  note text,
  created_at timestamptz not null default now()
);
create index payments_invoice_idx on public.payments (invoice_id);
-- Payments form a financial ledger: no edits, no deletions.
create trigger payments_immutable before update or delete on public.payments
  for each row execute function public.forbid_modification();

create or replace function public.payments_apply_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_paid numeric;
begin
  select * into v_inv from public.invoices where id = new.invoice_id for update;
  if v_inv.status not in ('issued','partially_paid') then
    raise exception 'Payments can only be recorded against an issued, unpaid invoice' using errcode = '23514';
  end if;
  v_paid := v_inv.amount_paid + new.amount;
  if v_paid > v_inv.total then
    raise exception 'Payment exceeds the outstanding balance of %', v_inv.total - v_inv.amount_paid using errcode = '23514';
  end if;
  new.received_by := coalesce(new.received_by, auth.uid());
  update public.invoices
     set amount_paid = v_paid, status = case when v_paid = total then 'paid' else 'partially_paid' end
   where id = new.invoice_id;
  return new;
end;
$$;
create trigger payments_apply before insert on public.payments
  for each row execute function public.payments_apply_trigger();

-- Issue an invoice: number it, freeze it, release linked reservations and deduct stock atomically.
create or replace function public.issue_invoice(p_invoice uuid, p_location uuid default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.invoices;
  v_loc uuid := p_location;
  i record;
  r record;
  v_qty numeric;
begin
  if not public.is_service_context() and not public.has_permission('sales.manage') then
    raise exception 'Not permitted to issue invoices' using errcode = '42501';
  end if;

  select * into v_inv from public.invoices where id = p_invoice for update;
  if not found then raise exception 'Invoice not found' using errcode = 'P0002'; end if;
  if v_inv.status <> 'draft' then return v_inv.number; end if;   -- idempotent
  if not exists (select 1 from public.invoice_items where invoice_id = p_invoice) then
    raise exception 'An invoice needs at least one item';
  end if;

  if v_loc is null then select id into v_loc from public.inventory_locations where is_default; end if;

  -- reservations made for the originating quotation are converted into the sale
  if v_inv.quotation_id is not null then
    for r in select id from public.stock_reservations
              where ref_type = 'quotation' and ref_id = v_inv.quotation_id and status = 'active' loop
      perform public._release_reservation(r.id);
    end loop;
  end if;

  for i in
    select ii.id, ii.variant_id, ii.quantity, pv.product_id, pv.track_inventory
      from public.invoice_items ii join public.product_variants pv on pv.id = ii.variant_id
     where ii.invoice_id = p_invoice
  loop
    if i.track_inventory then
      v_qty := i.quantity;
      perform public._apply_stock_movement(i.variant_id, v_loc, -v_qty, 'sale',
        'Invoice sale', 'invoice', p_invoice, 'invoice:' || p_invoice::text || ':' || i.id::text);
    end if;
  end loop;

  update public.invoices
     set number = public.next_reference('INV'), status = 'issued', issued_at = now()
   where id = p_invoice
  returning * into v_inv;

  perform public.write_audit('invoice.issue', 'invoice', p_invoice::text, jsonb_build_object('number', v_inv.number));
  return v_inv.number;
end;
$$;
