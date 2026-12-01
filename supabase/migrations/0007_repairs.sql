-- 0007_repairs.sql
-- Repair services catalogue, public repair requests, repair jobs, quotations, parts and status history.
--
-- TRACKING SECURITY: the customer receives a high-entropy random token once. Only its SHA-256 hash
-- is stored. Lookups require BOTH the reference and the token, so references (sequential) and
-- phone numbers alone can never expose a repair record.

create table public.service_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  name_ur text,
  description text,
  description_ur text,
  image_media_id uuid references public.media (id) on delete restrict,
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger service_categories_updated_at before update on public.service_categories
  for each row execute function public.set_updated_at();

create table public.services (
  id uuid primary key default gen_random_uuid(),
  category_id uuid references public.service_categories (id) on delete set null,
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  name_ur text,
  summary text,
  summary_ur text,
  description text,
  description_ur text,
  image_media_id uuid references public.media (id) on delete restrict,
  inspection_requirements text,
  process_steps jsonb not null default '[]'::jsonb check (jsonb_typeof(process_steps) = 'array'),
  pricing_mode text not null default 'inspection_required'
    check (pricing_mode in ('fixed','from','inspection_required','quote')),
  price_from numeric(14,2) check (price_from is null or price_from >= 0),
  inspection_fee numeric(14,2) check (inspection_fee is null or inspection_fee >= 0),
  pricing_note text,
  offers_shop_repair boolean not null default true,
  offers_home_visit boolean not null default false,
  -- gas / electrical work: shows professional-only safety guidance, never DIY instructions
  is_safety_critical boolean not null default false,
  safety_notice text,
  sort_order integer not null default 0,
  -- The owner decides which services are genuinely offered; only published ones are public.
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (pricing_mode not in ('fixed','from') or price_from is not null)
);
create index services_status_idx on public.services (status, sort_order);
create trigger services_updated_at before update on public.services
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Status vocabulary and allowed transitions
-- ---------------------------------------------------------------------------
create table public.repair_statuses (
  key text primary key,
  label text not null,
  customer_label text not null,
  is_terminal boolean not null default false,
  sort_order integer not null
);
insert into public.repair_statuses (key, label, customer_label, is_terminal, sort_order) values
  ('new_request','New Request','Request received',false,1),
  ('received','Received','Appliance received',false,2),
  ('awaiting_inspection','Awaiting Inspection','Waiting for inspection',false,3),
  ('inspection_completed','Inspection Completed','Inspection completed',false,4),
  ('quotation_prepared','Quotation Prepared','Preparing your quotation',false,5),
  ('awaiting_customer_approval','Awaiting Customer Approval','Waiting for your approval',false,6),
  ('approved','Approved','Approved',false,7),
  ('in_progress','In Progress','Repair in progress',false,8),
  ('awaiting_spare_parts','Awaiting Spare Parts','Waiting for spare parts',false,9),
  ('quality_safety_check','Quality and Safety Check','Final quality and safety check',false,10),
  ('ready_for_collection','Ready for Collection','Ready for collection',false,11),
  ('completed','Completed','Completed',true,12),
  ('cancelled','Cancelled','Cancelled',true,13),
  ('declined','Declined','Declined',true,14);

create table public.repair_status_transitions (
  from_status text not null references public.repair_statuses (key),
  to_status text not null references public.repair_statuses (key),
  primary key (from_status, to_status)
);
insert into public.repair_status_transitions (from_status, to_status) values
  ('new_request','received'),('new_request','cancelled'),('new_request','declined'),
  ('received','awaiting_inspection'),('received','cancelled'),('received','declined'),
  ('awaiting_inspection','inspection_completed'),('awaiting_inspection','cancelled'),('awaiting_inspection','declined'),
  ('inspection_completed','quotation_prepared'),('inspection_completed','cancelled'),('inspection_completed','declined'),
  ('quotation_prepared','awaiting_customer_approval'),('quotation_prepared','cancelled'),
  ('awaiting_customer_approval','approved'),('awaiting_customer_approval','declined'),
  ('awaiting_customer_approval','quotation_prepared'),('awaiting_customer_approval','cancelled'),
  ('approved','in_progress'),('approved','cancelled'),
  ('in_progress','awaiting_spare_parts'),('in_progress','quality_safety_check'),('in_progress','cancelled'),
  ('awaiting_spare_parts','in_progress'),('awaiting_spare_parts','cancelled'),
  ('quality_safety_check','ready_for_collection'),('quality_safety_check','in_progress'),
  ('ready_for_collection','completed');

-- ---------------------------------------------------------------------------
-- Requests (from the public) and jobs (created by staff)
-- ---------------------------------------------------------------------------
create table public.repair_requests (
  id uuid primary key default gen_random_uuid(),
  reference text unique,
  tracking_token_hash text not null unique check (tracking_token_hash ~ '^[0-9a-f]{64}$'),
  customer_id uuid references public.customers (id) on delete set null,
  name text not null check (length(trim(name)) between 1 and 120),
  phone text not null,
  whatsapp text,
  email text,
  appliance_type text not null check (length(trim(appliance_type)) > 0),
  brand text,
  model text,
  serial_number text,
  problem_description text not null check (length(trim(problem_description)) between 5 and 4000),
  service_id uuid references public.services (id) on delete set null,
  service_mode text not null default 'shop' check (service_mode in ('shop','home_visit')),
  preferred_contact text check (preferred_contact in ('phone','whatsapp','email')),
  privacy_consent_at timestamptz not null,
  status text not null default 'new_request' references public.repair_statuses (key),
  client_token text unique check (client_token is null or length(client_token) between 16 and 100),
  locale text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index repair_requests_status_idx on public.repair_requests (status, created_at desc);
create index repair_requests_customer_idx on public.repair_requests (customer_id);
create trigger repair_requests_updated_at before update on public.repair_requests
  for each row execute function public.set_updated_at();
create trigger repair_requests_reference before insert on public.repair_requests
  for each row execute function public.assign_reference('RPR');

create table public.repair_jobs (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.repair_requests (id) on delete restrict,
  status text not null default 'received' references public.repair_statuses (key),
  technician_id uuid references public.profiles (id) on delete set null,
  existing_condition text,
  inspection_notes text,
  diagnosis text,
  internal_notes text,            -- NEVER shown on the public tracking page
  customer_notes text,            -- shown on the public tracking page
  collection_instructions text,
  estimated_completion date,
  completed_at timestamptz,
  warranty_days integer check (warranty_days is null or warranty_days >= 0),
  warranty_notes text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index repair_jobs_status_idx on public.repair_jobs (status);
create index repair_jobs_technician_idx on public.repair_jobs (technician_id) where technician_id is not null;
create trigger repair_jobs_updated_at before update on public.repair_jobs
  for each row execute function public.set_updated_at();

alter table public.invoices add column repair_job_id uuid references public.repair_jobs (id) on delete set null;
create index invoices_repair_job_idx on public.invoices (repair_job_id) where repair_job_id is not null;

create table public.repair_status_history (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.repair_requests (id) on delete cascade,
  job_id uuid references public.repair_jobs (id) on delete cascade,
  from_status text references public.repair_statuses (key),
  to_status text not null references public.repair_statuses (key),
  note text,
  customer_visible boolean not null default true,
  changed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index repair_status_history_request_idx on public.repair_status_history (request_id, created_at);
create trigger repair_status_history_immutable before update or delete on public.repair_status_history
  for each row execute function public.forbid_modification();

create table public.repair_attachments (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.repair_requests (id) on delete cascade,
  job_id uuid references public.repair_jobs (id) on delete cascade,
  source text not null check (source in ('customer','staff')),
  bucket text not null default 'private-uploads' check (bucket = 'private-uploads'),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg','image/png','image/webp')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 8388608),
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index repair_attachments_request_idx on public.repair_attachments (request_id);

-- Initial history row when a request is created.
create or replace function public.repair_request_history_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.repair_status_history (request_id, from_status, to_status, note, customer_visible, changed_by)
  values (new.id, null, new.status, 'Repair request submitted', true, auth.uid());
  return new;
end;
$$;
create trigger repair_requests_history after insert on public.repair_requests
  for each row execute function public.repair_request_history_trigger();

-- Creating a job moves the request on and records history.
create or replace function public.repair_job_created_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from text;
begin
  select status into v_from from public.repair_requests where id = new.request_id;
  update public.repair_requests set status = new.status where id = new.request_id;
  insert into public.repair_status_history (request_id, job_id, from_status, to_status, note, customer_visible, changed_by)
  values (new.request_id, new.id, v_from, new.status, 'Repair job opened', true, auth.uid());
  return new;
end;
$$;
create trigger repair_jobs_created after insert on public.repair_jobs
  for each row execute function public.repair_job_created_trigger();

-- Enforce valid status transitions and write history. The optional note comes from
-- change_repair_status() through a transaction-local setting.
create or replace function public.repair_job_status_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(current_setting('app.status_note', true), '');
  v_visible boolean := coalesce(nullif(current_setting('app.status_visible', true), '')::boolean, true);
begin
  if new.status is distinct from old.status then
    if not exists (select 1 from public.repair_status_transitions where from_status = old.status and to_status = new.status) then
      raise exception 'A repair cannot move from "%" to "%"', old.status, new.status using errcode = '23514';
    end if;
    if new.status = 'completed' then new.completed_at := now(); end if;

    update public.repair_requests set status = new.status where id = new.request_id;
    insert into public.repair_status_history (request_id, job_id, from_status, to_status, note, customer_visible, changed_by)
    values (new.request_id, new.id, old.status, new.status, v_note, v_visible, auth.uid());
  end if;
  return new;
end;
$$;
create trigger repair_jobs_status before update of status on public.repair_jobs
  for each row execute function public.repair_job_status_trigger();

-- A technician (without repairs.manage) may only touch their own job's working fields.
create or replace function public.repair_job_column_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.is_service_context() or public.has_permission('repairs.manage') then
    return new;
  end if;
  if not public.has_permission('repairs.work_assigned') or old.technician_id is distinct from auth.uid() then
    raise exception 'Not permitted to change this repair job' using errcode = '42501';
  end if;
  if new.request_id is distinct from old.request_id or new.technician_id is distinct from old.technician_id
     or new.customer_notes is distinct from old.customer_notes
     or new.collection_instructions is distinct from old.collection_instructions
     or new.estimated_completion is distinct from old.estimated_completion
     or new.warranty_days is distinct from old.warranty_days or new.warranty_notes is distinct from old.warranty_notes then
    raise exception 'Technicians can only update inspection notes, diagnosis, internal notes and status' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger repair_jobs_column_guard before update on public.repair_jobs
  for each row execute function public.repair_job_column_guard();

create or replace function public.change_repair_status(
  p_job uuid, p_to text, p_note text default null, p_customer_visible boolean default true)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tech uuid;
begin
  select technician_id into v_tech from public.repair_jobs where id = p_job;
  if not found then raise exception 'Repair job not found' using errcode = 'P0002'; end if;
  if not public.is_service_context()
     and not public.has_permission('repairs.manage')
     and not (public.has_permission('repairs.work_assigned') and v_tech = auth.uid()) then
    raise exception 'Not permitted to change this repair job' using errcode = '42501';
  end if;

  perform set_config('app.status_note', coalesce(p_note, ''), true);
  perform set_config('app.status_visible', p_customer_visible::text, true);
  update public.repair_jobs set status = p_to where id = p_job;
  perform set_config('app.status_note', '', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Quotations for repair work (versioned) and parts
-- ---------------------------------------------------------------------------
create table public.repair_quotations (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.repair_jobs (id) on delete cascade,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft','sent','approved','rejected','superseded')),
  labour_amount numeric(14,2) not null default 0 check (labour_amount >= 0),
  parts_amount numeric(14,2) not null default 0,
  total numeric(14,2) not null default 0,
  valid_until date,
  notes text,
  approved_at timestamptz,
  approval_method text check (approval_method in ('phone','whatsapp','in_person','other')),
  approval_note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (job_id, version)
);
create unique index repair_quotations_one_approved on public.repair_quotations (job_id) where status = 'approved';

create table public.repair_quotation_items (
  id uuid primary key default gen_random_uuid(),
  quotation_id uuid not null references public.repair_quotations (id) on delete cascade,
  description text not null check (length(trim(description)) > 0),
  variant_id uuid references public.product_variants (id) on delete set null,
  quantity numeric(14,3) not null default 1 check (quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  line_total numeric(14,2) generated always as (round(quantity * unit_price, 2)) stored
);
create index repair_quotation_items_idx on public.repair_quotation_items (quotation_id);

create or replace function public.repair_quotation_totals_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_q uuid;
  v_status text;
begin
  if tg_table_name = 'repair_quotation_items' then
    v_q := case when tg_op = 'DELETE' then old.quotation_id else new.quotation_id end;
    select status into v_status from public.repair_quotations where id = v_q;
    if not found then return null; end if;
    if v_status <> 'draft' then
      raise exception 'Items can only be changed while the quotation is a draft' using errcode = '23514';
    end if;
    update public.repair_quotations
       set parts_amount = coalesce((select sum(line_total) from public.repair_quotation_items where quotation_id = v_q), 0)
     where id = v_q;
    update public.repair_quotations set total = labour_amount + parts_amount where id = v_q;
    return null;
  end if;
  -- header: labour edits recompute total while draft; approved/sent quotations are frozen
  if tg_op = 'UPDATE' then
    if old.status <> 'draft' and new.labour_amount is distinct from old.labour_amount then
      raise exception 'A sent or approved quotation cannot be edited; create a new version' using errcode = '23514';
    end if;
  end if;
  if new.status = 'draft' then new.total := new.labour_amount + new.parts_amount; end if;
  return new;
end;
$$;
create trigger repair_quotation_items_totals after insert or update or delete on public.repair_quotation_items
  for each row execute function public.repair_quotation_totals_trigger();
create trigger repair_quotations_totals before insert or update on public.repair_quotations
  for each row execute function public.repair_quotation_totals_trigger();

-- Record the customer's approval (obtained by phone / WhatsApp / in person) and move the job on.
create or replace function public.approve_repair_quotation(p_quotation uuid, p_method text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  q public.repair_quotations;
begin
  if not public.is_service_context() and not public.has_permission('repairs.manage') then
    raise exception 'Not permitted to approve repair quotations' using errcode = '42501';
  end if;
  select * into q from public.repair_quotations where id = p_quotation for update;
  if not found then raise exception 'Quotation not found' using errcode = 'P0002'; end if;
  if q.status = 'approved' then return; end if;       -- idempotent
  if q.status <> 'sent' then raise exception 'Only a sent quotation can be approved'; end if;

  update public.repair_quotations set status = 'superseded'
   where job_id = q.job_id and id <> q.id and status in ('sent','draft');
  update public.repair_quotations
     set status = 'approved', approved_at = now(), approval_method = p_method, approval_note = p_note
   where id = p_quotation;

  perform public.change_repair_status(q.job_id, 'approved', 'Quotation approved by customer', true);
end;
$$;

create table public.repair_job_parts (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.repair_jobs (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  quantity numeric(14,3) not null check (quantity > 0),
  unit_price numeric(14,2) check (unit_price is null or unit_price >= 0),
  status text not null default 'planned' check (status in ('planned','consumed')),
  consumed_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
create index repair_job_parts_job_idx on public.repair_job_parts (job_id);

-- Consume a planned part: exactly one ledger movement, however many times this is called.
create or replace function public.consume_repair_part(p_part uuid, p_location uuid default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p public.repair_job_parts;
  v_tech uuid;
  v_loc uuid := p_location;
begin
  select * into p from public.repair_job_parts where id = p_part for update;
  if not found then raise exception 'Part not found' using errcode = 'P0002'; end if;
  select technician_id into v_tech from public.repair_jobs where id = p.job_id;

  if not public.is_service_context()
     and not public.has_permission('repairs.manage')
     and not (public.has_permission('repairs.work_assigned') and v_tech = auth.uid()) then
    raise exception 'Not permitted to consume parts for this job' using errcode = '42501';
  end if;

  if p.status = 'consumed' then return; end if;    -- idempotent
  if v_loc is null then select id into v_loc from public.inventory_locations where is_default; end if;

  perform public._apply_stock_movement(p.variant_id, v_loc, -p.quantity, 'repair_consumption',
    'Repair part', 'repair_job', p.job_id, 'repair_part:' || p_part::text);

  update public.repair_job_parts set status = 'consumed', consumed_at = now() where id = p_part;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public entry points (service-role only; the Next.js server validates + rate-limits first)
-- ---------------------------------------------------------------------------
create or replace function public.create_repair_request(p jsonb, p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_token text := nullif(p ->> 'client_token', '');
  v_name text := trim(coalesce(p ->> 'name', ''));
  v_phone_n text := public.normalize_phone(p ->> 'phone');
  v_service uuid := nullif(p ->> 'service_id', '')::uuid;
  v_mode text := coalesce(nullif(p ->> 'service_mode', ''), 'shop');
  v_customer uuid;
  r public.repair_requests;
  s public.services;
begin
  if not public.is_service_context() then
    raise exception 'create_repair_request is restricted to the application server' using errcode = '42501';
  end if;

  if v_token is not null then
    select * into r from public.repair_requests where client_token = v_token;
    if found then
      -- duplicate submission: report the existing reference, never a second token
      return jsonb_build_object('id', r.id, 'reference', r.reference, 'duplicate', true);
    end if;
  end if;

  if (p ->> 'privacy_consent') is distinct from 'true' then
    raise exception 'Privacy consent is required' using errcode = '22023';
  end if;
  if length(v_name) < 1 or length(v_name) > 120 then raise exception 'Name is required' using errcode = '22023'; end if;
  if v_phone_n is null or length(v_phone_n) not between 10 and 15 then
    raise exception 'A valid phone number is required' using errcode = '22023';
  end if;
  if v_mode not in ('shop','home_visit') then raise exception 'Invalid service mode' using errcode = '22023'; end if;

  if v_service is not null then
    select * into s from public.services where id = v_service and status = 'published';
    if not found then raise exception 'The selected service is not available' using errcode = '22023'; end if;
    if v_mode = 'home_visit' and not s.offers_home_visit then
      raise exception 'Home visits are not offered for this service' using errcode = '22023';
    end if;
    if v_mode = 'shop' and not s.offers_shop_repair then
      raise exception 'Shop repair is not offered for this service' using errcode = '22023';
    end if;
  end if;

  insert into public.customers (name, phone, whatsapp, email)
  values (v_name, trim(p ->> 'phone'), nullif(trim(coalesce(p ->> 'whatsapp', '')), ''), nullif(trim(coalesce(p ->> 'email', '')), ''))
  on conflict (phone_normalized) where phone_normalized is not null
  do update set email = coalesce(public.customers.email, excluded.email)
  returning id into v_customer;

  insert into public.repair_requests
    (tracking_token_hash, customer_id, name, phone, whatsapp, email, appliance_type, brand, model, serial_number,
     problem_description, service_id, service_mode, preferred_contact, privacy_consent_at, client_token, locale)
  values
    (p_token_hash, v_customer, v_name, trim(p ->> 'phone'), nullif(trim(coalesce(p ->> 'whatsapp', '')), ''),
     nullif(trim(coalesce(p ->> 'email', '')), ''), trim(coalesce(p ->> 'appliance_type', '')),
     nullif(trim(coalesce(p ->> 'brand', '')), ''), nullif(trim(coalesce(p ->> 'model', '')), ''),
     nullif(trim(coalesce(p ->> 'serial_number', '')), ''), trim(coalesce(p ->> 'problem_description', '')),
     v_service, v_mode, nullif(p ->> 'preferred_contact', ''), now(), v_token, nullif(p ->> 'locale', ''))
  returning * into r;

  return jsonb_build_object('id', r.id, 'reference', r.reference, 'duplicate', false);
end;
$$;

-- Returns ONLY what a customer may see. Both reference and token hash must match.
create or replace function public.track_repair(p_reference text, p_token_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r public.repair_requests;
  j public.repair_jobs;
  v_quote jsonb;
  v_history jsonb;
begin
  if not public.is_service_context() then
    raise exception 'track_repair is restricted to the application server' using errcode = '42501';
  end if;

  select * into r from public.repair_requests
   where reference = p_reference and tracking_token_hash = p_token_hash;
  if not found then return null; end if;

  select * into j from public.repair_jobs where request_id = r.id;

  select coalesce(jsonb_agg(jsonb_build_object(
           'status', h.to_status, 'label', s.customer_label, 'note', h.note, 'at', h.created_at)
           order by h.created_at, h.id), '[]'::jsonb)
    into v_history
    from public.repair_status_history h join public.repair_statuses s on s.key = h.to_status
   where h.request_id = r.id and h.customer_visible;

  if j.id is not null then
    select jsonb_build_object(
             'total', q.total, 'labour', q.labour_amount, 'parts', q.parts_amount, 'status', q.status,
             'valid_until', q.valid_until,
             'items', coalesce((select jsonb_agg(jsonb_build_object(
                         'description', qi.description, 'quantity', qi.quantity, 'unit_price', qi.unit_price,
                         'line_total', qi.line_total)) from public.repair_quotation_items qi where qi.quotation_id = q.id), '[]'::jsonb))
      into v_quote
      from public.repair_quotations q
     where q.job_id = j.id and q.status in ('sent','approved')
     order by q.version desc limit 1;
  end if;

  return jsonb_build_object(
    'reference', r.reference,
    'appliance_type', r.appliance_type, 'brand', r.brand, 'model', r.model,
    'status', coalesce(j.status, r.status),
    'status_label', (select customer_label from public.repair_statuses where key = coalesce(j.status, r.status)),
    'submitted_at', r.created_at,
    'estimated_completion', j.estimated_completion,
    'customer_notes', j.customer_notes,
    'collection_instructions', case when j.status = 'ready_for_collection' then j.collection_instructions end,
    'quotation', v_quote,
    'history', v_history);
end;
$$;
