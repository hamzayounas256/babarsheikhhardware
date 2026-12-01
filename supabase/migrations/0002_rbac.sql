-- 0002_rbac.sql
-- Staff profiles, roles, permissions, audit log and the helper functions used by every RLS policy.
--
-- SECURITY MODEL
--  * Anyone can sign up in Supabase Auth if signups are enabled, but a new auth user gets a profile
--    that is INACTIVE and has NO role, therefore NO permissions. Disable public signups in the
--    Supabase dashboard as well (documented in docs/SUPABASE_SETUP.md).
--  * Permissions are evaluated in the database (has_permission) so RLS does not trust client claims.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  phone text,
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z_]+$'),
  name text not null,
  description text,
  -- Lower rank = more privileged. A user may only manage staff of strictly lower privilege (higher rank number).
  rank integer not null check (rank >= 0),
  is_system boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.permissions (
  key text primary key check (key ~ '^[a-z_]+\.[a-z_]+$'),
  module text not null,
  description text not null
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_key text not null references public.permissions (key) on delete cascade,
  primary key (role_id, permission_key)
);

-- One role per staff member (unique user_id). Relax the constraint later if multi-role is needed.
create table public.user_roles (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete restrict,
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now()
);
create index user_roles_role_id_idx on public.user_roles (role_id);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text,
  entity_id text,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_created_at_idx on public.audit_logs (created_at desc);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

-- ---------------------------------------------------------------------------
-- Seed: permission catalogue and system roles. This is application configuration,
-- not business content.
-- ---------------------------------------------------------------------------
insert into public.permissions (key, module, description) values
  ('products.manage', 'catalog', 'Create, edit, archive and publish products and variants'),
  ('products.view_costs', 'catalog', 'See purchase costs and wholesale prices'),
  ('categories.manage', 'catalog', 'Manage categories, attributes and brands'),
  ('inventory.view', 'inventory', 'View stock levels and movements'),
  ('inventory.manage', 'inventory', 'Adjust stock and record movements'),
  ('suppliers.manage', 'inventory', 'Manage suppliers and purchase records'),
  ('enquiries.view', 'sales', 'View enquiries'),
  ('enquiries.manage', 'sales', 'Update, assign and annotate enquiries'),
  ('quotations.manage', 'sales', 'Create and manage quotations'),
  ('sales.manage', 'sales', 'Create invoices and record payments'),
  ('customers.manage', 'sales', 'View and edit customer records'),
  ('repairs.view', 'repairs', 'View all repair requests and jobs'),
  ('repairs.manage', 'repairs', 'Create and manage repair jobs, quotations and parts'),
  ('repairs.work_assigned', 'repairs', 'View and update repair jobs assigned to me'),
  ('cms.manage', 'cms', 'Edit pages, sections, menus, banners and content'),
  ('cms.publish', 'cms', 'Publish and roll back pages'),
  ('media.manage', 'cms', 'Upload and manage media'),
  ('forms.manage', 'cms', 'Manage forms and view submissions'),
  ('settings.manage', 'cms', 'Edit business settings and theme'),
  ('seo.manage', 'cms', 'Edit SEO metadata and redirects'),
  ('staff.manage', 'admin', 'Invite, deactivate and assign roles to lower-privilege staff'),
  ('audit.view', 'admin', 'View the audit log'),
  ('data.export', 'admin', 'Export business data');

insert into public.roles (key, name, description, rank, is_system) values
  ('owner', 'Owner', 'Full control, including other administrators', 0, true),
  ('administrator', 'Administrator', 'Manages the whole system except owners', 10, true),
  ('manager', 'Manager', 'Runs day-to-day operations', 20, true),
  ('product_editor', 'Product Editor', 'Manages catalog content', 30, true),
  ('content_editor', 'Content Editor', 'Manages website content', 30, true),
  ('inventory_manager', 'Inventory Manager', 'Manages stock, suppliers and purchases', 30, true),
  ('technician', 'Technician', 'Works on assigned repair jobs', 40, true),
  ('customer_support', 'Customer Support', 'Handles enquiries, customers and quotations', 40, true);

-- owner: everything
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r cross join public.permissions p where r.key = 'owner';

-- administrator: everything
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r cross join public.permissions p where r.key = 'administrator';

-- manager
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on p.key in (
  'products.manage','products.view_costs','categories.manage','inventory.view','inventory.manage','suppliers.manage',
  'enquiries.view','enquiries.manage','quotations.manage','sales.manage','customers.manage',
  'repairs.view','repairs.manage','cms.manage','cms.publish','media.manage','forms.manage','seo.manage','data.export')
where r.key = 'manager';

-- product editor
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on p.key in (
  'products.manage','categories.manage','media.manage','inventory.view','seo.manage')
where r.key = 'product_editor';

-- content editor
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on p.key in (
  'cms.manage','cms.publish','media.manage','forms.manage','seo.manage')
where r.key = 'content_editor';

-- inventory manager
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on p.key in (
  'inventory.view','inventory.manage','suppliers.manage','products.view_costs')
where r.key = 'inventory_manager';

-- technician
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on p.key in (
  'repairs.work_assigned','inventory.view')
where r.key = 'technician';

-- customer support
insert into public.role_permissions (role_id, permission_key)
select r.id, p.key from public.roles r join public.permissions p on p.key in (
  'enquiries.view','enquiries.manage','customers.manage','quotations.manage','repairs.view')
where r.key = 'customer_support';

-- ---------------------------------------------------------------------------
-- Trusted-context check. `auth.uid() is null` is NOT enough (anonymous visitors also have a null uid).
-- PostgREST always sets the JWT `role` claim (anon | authenticated | service_role); direct SQL
-- (migrations, owner provisioning in the SQL editor) sets no claim at all.
-- ---------------------------------------------------------------------------
create or replace function public.is_service_context()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.role(), 'service_role') = 'service_role'
$$;

-- ---------------------------------------------------------------------------
-- Permission helpers. SECURITY DEFINER so they can read the RBAC tables regardless
-- of the caller's own RLS; they only ever answer about auth.uid().
-- ---------------------------------------------------------------------------
create or replace function public.is_active_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    where p.id = auth.uid() and p.is_active
  )
$$;

create or replace function public.has_permission(p_key text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.user_roles ur on ur.user_id = p.id
    join public.role_permissions rp on rp.role_id = ur.role_id
    where p.id = auth.uid() and p.is_active and rp.permission_key = p_key
  )
$$;

create or replace function public.current_role_rank()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select r.rank
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id
  join public.roles r on r.id = ur.role_id
  where p.id = auth.uid() and p.is_active
$$;

create or replace function public.current_role_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select r.key
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id
  join public.roles r on r.id = ur.role_id
  where p.id = auth.uid() and p.is_active
$$;

-- Every permission the caller holds (used by the app to render UI; never trusted for auth).
create or replace function public.my_permissions()
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(rp.permission_key order by rp.permission_key), '{}')
  from public.profiles p
  join public.user_roles ur on ur.user_id = p.id
  join public.role_permissions rp on rp.role_id = ur.role_id
  where p.id = auth.uid() and p.is_active
$$;

-- ---------------------------------------------------------------------------
-- New auth user -> inactive profile with no role.
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, is_active)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', null), false)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Role assignment guard (defence in depth on top of RLS).
--  * nobody may change their own role
--  * caller needs staff.manage
--  * caller may only assign/remove roles that are strictly LESS privileged than their own
--    (so only an owner can create an administrator or another owner)
--  * the last active owner can never be removed or demoted
-- service_role / direct SQL (auth.uid() is null) is allowed: that is the documented
-- one-time owner provisioning path.
-- ---------------------------------------------------------------------------
create or replace function public.guard_role_assignment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_actor_rank integer;
  v_new_rank integer;
  v_old_rank integer;
  v_target uuid;
  v_owner_role uuid;
begin
  if public.is_service_context() then
    -- service_role / SQL editor: the documented owner provisioning path
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;

  v_target := case when tg_op = 'DELETE' then old.user_id else new.user_id end;

  if v_target = v_actor then
    raise exception 'You cannot change your own role' using errcode = '42501';
  end if;
  if not public.has_permission('staff.manage') then
    raise exception 'Not permitted to manage staff roles' using errcode = '42501';
  end if;

  v_actor_rank := public.current_role_rank();

  if tg_op in ('INSERT', 'UPDATE') then
    select rank into v_new_rank from public.roles where id = new.role_id;
    if v_new_rank <= v_actor_rank then
      raise exception 'You can only assign roles less privileged than your own' using errcode = '42501';
    end if;
    new.assigned_by := v_actor;
    new.assigned_at := now();
  end if;

  if tg_op in ('UPDATE', 'DELETE') then
    select rank into v_old_rank from public.roles where id = old.role_id;
    if v_old_rank <= v_actor_rank then
      raise exception 'You cannot modify staff whose role is equal to or above yours' using errcode = '42501';
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger user_roles_guard
  before insert or update or delete on public.user_roles
  for each row execute function public.guard_role_assignment();

-- Last-owner protection applies to everyone, including service_role.
create or replace function public.protect_last_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_role uuid;
  v_remaining integer;
begin
  select id into v_owner_role from public.roles where key = 'owner';

  if tg_table_name = 'user_roles' then
    if old.role_id = v_owner_role and (tg_op = 'DELETE' or new.role_id <> v_owner_role) then
      select count(*) into v_remaining
      from public.user_roles ur join public.profiles p on p.id = ur.user_id
      where ur.role_id = v_owner_role and p.is_active and ur.user_id <> old.user_id;
      if v_remaining = 0 then
        raise exception 'The last active owner cannot be removed or demoted' using errcode = '23514';
      end if;
    end if;
  elsif tg_table_name = 'profiles' then
    if old.is_active and not new.is_active
       and exists (select 1 from public.user_roles where user_id = old.id and role_id = v_owner_role) then
      select count(*) into v_remaining
      from public.user_roles ur join public.profiles p on p.id = ur.user_id
      where ur.role_id = v_owner_role and p.is_active and ur.user_id <> old.id;
      if v_remaining = 0 then
        raise exception 'The last active owner cannot be deactivated' using errcode = '23514';
      end if;
    end if;
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

create trigger user_roles_protect_last_owner
  before update or delete on public.user_roles
  for each row execute function public.protect_last_owner();

create trigger profiles_protect_last_owner
  before update on public.profiles
  for each row execute function public.protect_last_owner();

-- ---------------------------------------------------------------------------
-- Staff activation: profiles.is_active is NOT directly updatable by clients (see grants in 0010).
-- This function lets a staff manager activate/deactivate LOWER-privileged staff.
-- ---------------------------------------------------------------------------
create or replace function public.set_staff_active(p_user uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_target_rank integer;
begin
  if not public.is_service_context() then
    if not public.has_permission('staff.manage') then
      raise exception 'Not permitted to manage staff' using errcode = '42501';
    end if;
    if p_user = auth.uid() then
      raise exception 'You cannot change your own active status' using errcode = '42501';
    end if;
    select r.rank into v_target_rank
    from public.user_roles ur join public.roles r on r.id = ur.role_id where ur.user_id = p_user;
    if v_target_rank is null or v_target_rank <= public.current_role_rank() then
      raise exception 'You can only manage staff less privileged than you' using errcode = '42501';
    end if;
  end if;

  update public.profiles set is_active = p_active where id = p_user;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  values (auth.uid(), case when p_active then 'staff.activate' else 'staff.deactivate' end,
          'profile', p_user::text, '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Generic audit helper callable from other SECURITY DEFINER functions / server code.
-- ---------------------------------------------------------------------------
create or replace function public.write_audit(p_action text, p_entity_type text, p_entity_id text, p_details jsonb default '{}'::jsonb)
returns void
language sql
security definer
set search_path = ''
as $$
  -- Callers must be active staff or a trusted server context. EXECUTE is also revoked from anon in 0010.
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, details)
  select auth.uid(), p_action, p_entity_type, p_entity_id, coalesce(p_details, '{}'::jsonb)
  where public.is_service_context() or public.is_active_staff();
$$;
