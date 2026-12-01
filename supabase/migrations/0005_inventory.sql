-- 0005_inventory.sql
-- Inventory ledger, balances, reservations, suppliers and purchases.
--
-- RULES
--  * Stock is NEVER overwritten directly. Balances are changed only by _apply_stock_movement(),
--    which appends to an immutable ledger inside the same transaction.
--  * Quantity can never go negative and can never drop below what is reserved.
--  * Every movement may carry an idempotency key so a retried request cannot apply twice.

create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create unique index inventory_locations_one_default on public.inventory_locations (is_default) where is_default;
-- Structural default so stock can be recorded immediately; the owner can rename it.
insert into public.inventory_locations (name, is_default) values ('Main Store', true);

create table public.inventory_balances (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity numeric(14,3) not null default 0 check (quantity >= 0),
  reserved numeric(14,3) not null default 0 check (reserved >= 0),
  reorder_threshold numeric(14,3) not null default 0 check (reorder_threshold >= 0),
  updated_at timestamptz not null default now(),
  primary key (variant_id, location_id),
  check (reserved <= quantity)
);
create index inventory_balances_low_idx on public.inventory_balances (variant_id) where quantity <= reorder_threshold;

create table public.inventory_transactions (
  id bigint generated always as identity primary key,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity_delta numeric(14,3) not null check (quantity_delta <> 0),
  balance_after numeric(14,3) not null check (balance_after >= 0),
  movement_type text not null check (movement_type in
    ('opening','purchase','adjustment','damage','return_in','return_out','sale','repair_consumption','correction')),
  unit_id uuid references public.units (id) on delete set null,
  unit_quantity numeric(14,3),
  ref_type text,
  ref_id uuid,
  idempotency_key text unique check (idempotency_key is null or length(idempotency_key) between 3 and 200),
  note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index inventory_tx_variant_idx on public.inventory_transactions (variant_id, created_at desc);
create index inventory_tx_ref_idx on public.inventory_transactions (ref_type, ref_id);
create trigger inventory_transactions_immutable before update or delete on public.inventory_transactions
  for each row execute function public.forbid_modification();

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  ref_type text,
  ref_id uuid,
  status text not null default 'active' check (status in ('active','released')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  released_at timestamptz
);
create index stock_reservations_active_idx on public.stock_reservations (variant_id) where status = 'active';
create index stock_reservations_ref_idx on public.stock_reservations (ref_type, ref_id);

-- ---------------------------------------------------------------------------
-- Public availability: derived from stock, exposes no quantities.
-- ---------------------------------------------------------------------------
create or replace function public.refresh_variant_availability(p_variant uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_track boolean;
  v_avail numeric;
  v_threshold numeric;
begin
  select track_inventory into v_track from public.product_variants where id = p_variant;
  if not coalesce(v_track, false) then return; end if;

  select coalesce(sum(quantity - reserved), 0), coalesce(max(reorder_threshold), 0)
    into v_avail, v_threshold
    from public.inventory_balances where variant_id = p_variant;

  update public.product_variants
     set availability = case
       when v_avail <= 0 then 'out_of_stock'
       when v_threshold > 0 and v_avail <= v_threshold then 'low_stock'
       else 'in_stock' end
   where id = p_variant
     and availability is distinct from case
       when v_avail <= 0 then 'out_of_stock'
       when v_threshold > 0 and v_avail <= v_threshold then 'low_stock'
       else 'in_stock' end;
end;
$$;

create or replace function public.balances_availability_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_variant_availability(new.variant_id);
  return null;
end;
$$;
create trigger inventory_balances_availability after insert or update on public.inventory_balances
  for each row execute function public.balances_availability_trigger();

-- Switching a variant to tracked stock re-derives availability immediately.
create or replace function public.variant_track_changed_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.refresh_variant_availability(new.id);
  return null;
end;
$$;
create trigger product_variants_track_changed after update of track_inventory on public.product_variants
  for each row when (new.track_inventory) execute function public.variant_track_changed_trigger();

-- ---------------------------------------------------------------------------
-- Core atomic movement. INTERNAL: not executable by clients (see 0010_grants.sql).
-- ---------------------------------------------------------------------------
create or replace function public._apply_stock_movement(
  p_variant uuid,
  p_location uuid,
  p_delta numeric,
  p_type text,
  p_note text default null,
  p_ref_type text default null,
  p_ref_id uuid default null,
  p_idempotency_key text default null,
  p_unit uuid default null,
  p_unit_qty numeric default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_qty numeric;
  v_reserved numeric;
  v_new numeric;
  v_existing bigint;
  v_id bigint;
begin
  if p_delta = 0 then raise exception 'Quantity change cannot be zero' using errcode = '22023'; end if;

  insert into public.inventory_balances (variant_id, location_id)
  values (p_variant, p_location)
  on conflict (variant_id, location_id) do nothing;

  -- Row lock serializes every concurrent change to this (variant, location).
  select quantity, reserved into v_qty, v_reserved
    from public.inventory_balances
   where variant_id = p_variant and location_id = p_location
   for update;

  -- Idempotency is checked AFTER taking the lock so two simultaneous retries cannot both apply.
  if p_idempotency_key is not null then
    select id into v_existing from public.inventory_transactions where idempotency_key = p_idempotency_key;
    if found then return v_existing; end if;
  end if;

  v_new := v_qty + p_delta;
  if v_new < 0 then
    raise exception 'Insufficient stock: % on hand, change of % requested', v_qty, p_delta using errcode = '23514';
  end if;
  if v_new < v_reserved then
    raise exception 'Insufficient unreserved stock: % reserved of % on hand', v_reserved, v_qty using errcode = '23514';
  end if;

  update public.inventory_balances set quantity = v_new, updated_at = now()
   where variant_id = p_variant and location_id = p_location;

  insert into public.inventory_transactions
    (variant_id, location_id, quantity_delta, balance_after, movement_type, unit_id, unit_quantity,
     ref_type, ref_id, idempotency_key, note, created_by)
  values (p_variant, p_location, p_delta, v_new, p_type, p_unit, p_unit_qty,
          p_ref_type, p_ref_id, p_idempotency_key, p_note, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

-- Client-facing wrapper: authorization + optional unit conversion into the variant's own unit.
create or replace function public.record_stock_movement(
  p_variant uuid,
  p_delta numeric,
  p_type text,
  p_location uuid default null,
  p_note text default null,
  p_idempotency_key text default null,
  p_unit uuid default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loc uuid := p_location;
  v_delta numeric := p_delta;
  v_variant public.product_variants;
begin
  if not public.is_service_context() and not public.has_permission('inventory.manage') then
    raise exception 'Not permitted to change stock' using errcode = '42501';
  end if;
  if p_type not in ('opening','adjustment','damage','return_in','return_out','correction') then
    raise exception 'Movement type % cannot be recorded manually', p_type using errcode = '22023';
  end if;
  -- direction sanity: damage / return_out always reduce stock, opening / return_in always add
  if (p_type in ('damage','return_out') and p_delta > 0) or (p_type in ('opening','return_in') and p_delta < 0) then
    raise exception 'Quantity sign does not match movement type %', p_type using errcode = '22023';
  end if;

  select * into v_variant from public.product_variants where id = p_variant;
  if not found then raise exception 'Variant not found' using errcode = 'P0002'; end if;

  if v_loc is null then select id into v_loc from public.inventory_locations where is_default; end if;

  if p_unit is not null and v_variant.selling_unit_id is not null then
    v_delta := public.convert_quantity(v_variant.product_id, p_delta, p_unit, v_variant.selling_unit_id);
  end if;

  return public._apply_stock_movement(p_variant, v_loc, v_delta, p_type, p_note, null, null,
                                      p_idempotency_key, p_unit, case when p_unit is not null then p_delta end);
end;
$$;

-- Reservations
create or replace function public.reserve_stock(
  p_variant uuid, p_quantity numeric, p_ref_type text default null, p_ref_id uuid default null, p_location uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loc uuid := p_location;
  v_qty numeric;
  v_reserved numeric;
  v_id uuid;
begin
  if not public.is_service_context() and not public.has_permission('inventory.manage') then
    raise exception 'Not permitted to reserve stock' using errcode = '42501';
  end if;
  if p_quantity <= 0 then raise exception 'Quantity must be positive' using errcode = '22023'; end if;
  if v_loc is null then select id into v_loc from public.inventory_locations where is_default; end if;

  insert into public.inventory_balances (variant_id, location_id) values (p_variant, v_loc)
  on conflict (variant_id, location_id) do nothing;

  select quantity, reserved into v_qty, v_reserved from public.inventory_balances
   where variant_id = p_variant and location_id = v_loc for update;

  if v_qty - v_reserved < p_quantity then
    raise exception 'Only % available to reserve', v_qty - v_reserved using errcode = '23514';
  end if;

  update public.inventory_balances set reserved = reserved + p_quantity, updated_at = now()
   where variant_id = p_variant and location_id = v_loc;

  insert into public.stock_reservations (variant_id, location_id, quantity, ref_type, ref_id, created_by)
  values (p_variant, v_loc, p_quantity, p_ref_type, p_ref_id, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public._release_reservation(p_reservation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.stock_reservations;
begin
  select * into r from public.stock_reservations where id = p_reservation for update;
  if not found or r.status <> 'active' then return; end if;

  perform 1 from public.inventory_balances where variant_id = r.variant_id and location_id = r.location_id for update;
  update public.inventory_balances set reserved = greatest(reserved - r.quantity, 0), updated_at = now()
   where variant_id = r.variant_id and location_id = r.location_id;
  update public.stock_reservations set status = 'released', released_at = now() where id = p_reservation;
end;
$$;

create or replace function public.release_reservation(p_reservation uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_service_context() and not public.has_permission('inventory.manage') then
    raise exception 'Not permitted to release reservations' using errcode = '42501';
  end if;
  perform public._release_reservation(p_reservation);
end;
$$;

-- ---------------------------------------------------------------------------
-- Suppliers & purchases
-- ---------------------------------------------------------------------------
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  contact_person text,
  phone text,
  whatsapp text,
  email text,
  address text,
  notes text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger suppliers_updated_at before update on public.suppliers
  for each row execute function public.set_updated_at();

create table public.supplier_products (
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  supplier_sku text,
  last_cost numeric(14,2) check (last_cost is null or last_cost >= 0),
  last_purchased_at timestamptz,
  primary key (supplier_id, variant_id)
);

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  reference text unique,
  supplier_id uuid references public.suppliers (id) on delete restrict,
  supplier_invoice_no text,
  status text not null default 'draft' check (status in ('draft','received','cancelled')),
  purchased_at date not null default current_date,
  notes text,
  total numeric(14,2) not null default 0,
  received_at timestamptz,
  received_by uuid references public.profiles (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index purchases_supplier_idx on public.purchases (supplier_id, purchased_at desc);
create trigger purchases_updated_at before update on public.purchases
  for each row execute function public.set_updated_at();

create table public.purchase_items (
  id uuid primary key default gen_random_uuid(),
  purchase_id uuid not null references public.purchases (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_id uuid references public.units (id) on delete set null,
  unit_cost numeric(14,2) not null check (unit_cost >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_cost, 2)) stored
);
create index purchase_items_purchase_idx on public.purchase_items (purchase_id);

create or replace function public.assign_reference()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.reference is null then
    new.reference := public.next_reference(tg_argv[0]);
  end if;
  return new;
end;
$$;
create trigger purchases_reference before insert on public.purchases
  for each row execute function public.assign_reference('PUR');

create or replace function public.purchase_totals_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := case when tg_op = 'DELETE' then old.purchase_id else new.purchase_id end;
  v_status text;
begin
  select status into v_status from public.purchases where id = v_id;
  if not found then return null; end if;   -- parent already deleted (cascade)
  if v_status is distinct from 'draft' then
    raise exception 'Items of a % purchase cannot be changed', v_status using errcode = '23514';
  end if;
  update public.purchases
     set total = coalesce((select sum(line_total) from public.purchase_items where purchase_id = v_id), 0)
   where id = v_id;
  return null;
end;
$$;
create trigger purchase_items_totals after insert or update or delete on public.purchase_items
  for each row execute function public.purchase_totals_trigger();

-- Receive a purchase: one ledger movement per item, applied exactly once.
create or replace function public.receive_purchase(p_purchase uuid, p_location uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p public.purchases;
  v_loc uuid := p_location;
  i record;
  v_qty numeric;
begin
  if not public.is_service_context()
     and not (public.has_permission('suppliers.manage') and public.has_permission('inventory.manage')) then
    raise exception 'Not permitted to receive purchases' using errcode = '42501';
  end if;

  select * into v_p from public.purchases where id = p_purchase for update;
  if not found then raise exception 'Purchase not found' using errcode = 'P0002'; end if;
  if v_p.status = 'received' then return; end if;      -- idempotent
  if v_p.status <> 'draft' then raise exception 'Only draft purchases can be received'; end if;
  if not exists (select 1 from public.purchase_items where purchase_id = p_purchase) then
    raise exception 'A purchase needs at least one item';
  end if;

  if v_loc is null then select id into v_loc from public.inventory_locations where is_default; end if;

  for i in
    select pi.id, pi.variant_id, pi.quantity, pi.unit_id, pi.unit_cost, pv.product_id, pv.selling_unit_id
      from public.purchase_items pi join public.product_variants pv on pv.id = pi.variant_id
     where pi.purchase_id = p_purchase
  loop
    v_qty := public.convert_quantity(i.product_id, i.quantity, i.unit_id, i.selling_unit_id);
    perform public._apply_stock_movement(i.variant_id, v_loc, v_qty, 'purchase',
      'Purchase ' || coalesce(v_p.reference, ''), 'purchase', p_purchase,
      'purchase:' || p_purchase::text || ':' || i.id::text, i.unit_id, i.quantity);

    if v_p.supplier_id is not null then
      insert into public.supplier_products (supplier_id, variant_id, last_cost, last_purchased_at)
      values (v_p.supplier_id, i.variant_id, i.unit_cost, now())
      on conflict (supplier_id, variant_id)
      do update set last_cost = excluded.last_cost, last_purchased_at = excluded.last_purchased_at;
    end if;
  end loop;

  update public.purchases set status = 'received', received_at = now(), received_by = auth.uid() where id = p_purchase;
  perform public.write_audit('purchase.receive', 'purchase', p_purchase::text, '{}'::jsonb);
end;
$$;
