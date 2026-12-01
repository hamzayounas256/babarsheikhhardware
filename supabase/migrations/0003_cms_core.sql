-- 0003_cms_core.sql
-- Media library, site settings, theme, pages + page builder (drafts/revisions/publish/rollback),
-- dynamic forms, SEO, redirects, translations and the DB-backed rate limiter.

-- ---------------------------------------------------------------------------
-- Media
-- ---------------------------------------------------------------------------
create table public.media_folders (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.media_folders (id) on delete restrict,
  name text not null check (length(trim(name)) between 1 and 80),
  created_at timestamptz not null default now()
);
create unique index media_folders_unique_name
  on public.media_folders (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name));

create table public.media (
  id uuid primary key default gen_random_uuid(),
  folder_id uuid references public.media_folders (id) on delete set null,
  bucket text not null default 'catalog-media' check (bucket in ('catalog-media')),
  storage_path text not null unique,
  original_name text,
  mime_type text not null check (mime_type in
    ('image/jpeg','image/png','image/webp','image/avif','image/gif','application/pdf')),
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 15728640),
  width integer check (width > 0),
  height integer check (height > 0),
  kind text not null generated always as (
    case when mime_type = 'application/pdf' then 'document' else 'image' end) stored,
  alt_text text,
  alt_text_ur text,
  caption text,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Storage object names are always server-generated random names; never trust user file names.
  -- folder/filename, lower-case, no dot-segments: e.g. products/3f2a9c1e-....webp
  constraint media_safe_path check (storage_path ~ '^([a-z0-9_-]+/)+[a-z0-9][a-z0-9_.-]{3,150}$' and storage_path !~ '\.\.')
);
create index media_folder_idx on public.media (folder_id);
create index media_created_idx on public.media (created_at desc);
create index media_name_trgm_idx on public.media using gin (lower(coalesce(original_name, '')) extensions.gin_trgm_ops);
create trigger media_updated_at before update on public.media
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Site settings (key/value). Values are validated by the application with Zod.
-- is_public=false keys are never readable by visitors.
-- ---------------------------------------------------------------------------
create table public.site_settings (
  key text primary key check (key ~ '^[a-z][a-z0-9_.]{1,60}$'),
  value jsonb not null,
  is_public boolean not null default true,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
create trigger site_settings_updated_at before update on public.site_settings
  for each row execute function public.set_updated_at();

-- Theme: one row. `draft` is edited/previewed by staff; `published` is what visitors get.
create table public.theme_settings (
  id smallint primary key default 1 check (id = 1),
  draft jsonb not null default '{}'::jsonb check (jsonb_typeof(draft) = 'object'),
  published jsonb not null default '{}'::jsonb check (jsonb_typeof(published) = 'object'),
  published_at timestamptz,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.theme_settings (id) values (1);
create trigger theme_settings_updated_at before update on public.theme_settings
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Pages + page builder
-- ---------------------------------------------------------------------------
create table public.pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*(/[a-z0-9]+(-[a-z0-9]+)*)*$' and length(slug) <= 120),
  title text not null check (length(trim(title)) between 1 and 160),
  template text not null default 'default' check (template in ('default','landing','contact','legal','blank')),
  status text not null default 'draft' check (status in ('draft','published','archived')),
  is_home boolean not null default false,
  is_legal boolean not null default false,
  -- Legal/policy pages stay visibly "pending owner review" until the owner approves.
  legal_approved boolean not null default false,
  published_revision_id uuid,
  published_at timestamptz,
  has_unpublished_changes boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Slugs that belong to application routes cannot be used by CMS pages.
  constraint pages_slug_not_reserved check (split_part(slug, '/', 1) not in
    ('admin','api','login','logout','auth','forgot-password','reset-password','products','categories','brands',
     'services','blog','search','compare','basket','enquiry','repair','track','spare-parts','find-a-spare-part',
     'sitemap','robots','_next','static','ur','en'))
);
create unique index pages_single_home on public.pages (is_home) where is_home;
create trigger pages_updated_at before update on public.pages
  for each row execute function public.set_updated_at();

create table public.page_sections (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages (id) on delete cascade,
  type text not null check (type in (
    'hero_banner','hero_slider','announcement_bar','category_grid','category_carousel','product_grid',
    'product_carousel','featured_products','new_arrivals','promo_banner','image_text','rich_text','video',
    'service_cards','brand_showcase','testimonials','faqs','image_gallery','store_info','contact_info',
    'contact_form','repair_cta','general_cta','blog_articles','business_highlights','divider','spacer')),
  config jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index page_sections_page_idx on public.page_sections (page_id, sort_order);
create trigger page_sections_updated_at before update on public.page_sections
  for each row execute function public.set_updated_at();

create table public.page_revisions (
  id uuid primary key default gen_random_uuid(),
  page_id uuid not null references public.pages (id) on delete cascade,
  version integer not null check (version > 0),
  snapshot jsonb not null,
  note text,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (page_id, version)
);
alter table public.pages
  add constraint pages_published_revision_fk
  foreign key (published_revision_id) references public.page_revisions (id) on delete set null;

-- Any edit to a page or its sections marks the page as having unpublished changes.
-- (Two functions: a single one cannot reference old.page_id when fired from `pages`, which has no such column.)
create or replace function public.mark_page_dirty()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- publication bookkeeping (published_revision_id, status, published_at) must not re-dirty the page
  if new.title is distinct from old.title or new.template is distinct from old.template
     or new.slug is distinct from old.slug then
    new.has_unpublished_changes := true;
  end if;
  return new;
end;
$$;

create or replace function public.mark_page_dirty_from_section()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_page uuid;
begin
  if tg_op = 'DELETE' then v_page := old.page_id; else v_page := new.page_id; end if;
  update public.pages set has_unpublished_changes = true where id = v_page and not has_unpublished_changes;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
create trigger pages_dirty before update on public.pages
  for each row execute function public.mark_page_dirty();
create trigger page_sections_dirty after insert or update or delete on public.page_sections
  for each row execute function public.mark_page_dirty_from_section();

-- Publish: snapshot the draft sections into an immutable revision and point the page at it, atomically.
create or replace function public.publish_page(p_page uuid, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_page public.pages;
  v_version integer;
  v_rev uuid;
  v_snapshot jsonb;
begin
  if not public.is_service_context() and not public.has_permission('cms.publish') then
    raise exception 'Not permitted to publish pages' using errcode = '42501';
  end if;

  select * into v_page from public.pages where id = p_page for update;
  if not found then raise exception 'Page not found' using errcode = 'P0002'; end if;
  if v_page.status = 'archived' then raise exception 'Archived pages cannot be published'; end if;

  select jsonb_build_object(
    'title', v_page.title,
    'template', v_page.template,
    'sections', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'type', s.type, 'config', s.config, 'is_visible', s.is_visible)
                       order by s.sort_order, s.created_at)
      from public.page_sections s where s.page_id = p_page), '[]'::jsonb))
  into v_snapshot;

  select coalesce(max(version), 0) + 1 into v_version from public.page_revisions where page_id = p_page;

  insert into public.page_revisions (page_id, version, snapshot, note, created_by)
  values (p_page, v_version, v_snapshot, p_note, auth.uid())
  returning id into v_rev;

  update public.pages
     set published_revision_id = v_rev, status = 'published', published_at = now(),
         has_unpublished_changes = false, updated_by = coalesce(auth.uid(), updated_by)
   where id = p_page;

  perform public.write_audit('page.publish', 'page', p_page::text, jsonb_build_object('version', v_version));
  return v_rev;
end;
$$;

-- Restore a previous revision into the DRAFT (and optionally publish it immediately = rollback).
create or replace function public.restore_page_revision(p_page uuid, p_revision uuid, p_publish boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_snap jsonb;
  v_result uuid;
begin
  if not public.is_service_context() and not public.has_permission('cms.publish') then
    raise exception 'Not permitted to restore page revisions' using errcode = '42501';
  end if;

  select snapshot into v_snap from public.page_revisions where id = p_revision and page_id = p_page;
  if v_snap is null then raise exception 'Revision not found for this page' using errcode = 'P0002'; end if;

  perform 1 from public.pages where id = p_page for update;

  delete from public.page_sections where page_id = p_page;
  insert into public.page_sections (page_id, type, config, sort_order, is_visible)
  select p_page, e.value ->> 'type', coalesce(e.value -> 'config', '{}'::jsonb), (e.ordinality - 1)::integer,
         coalesce((e.value ->> 'is_visible')::boolean, true)
  from jsonb_array_elements(v_snap -> 'sections') with ordinality as e(value, ordinality);

  update public.pages set title = coalesce(v_snap ->> 'title', title),
         template = coalesce(v_snap ->> 'template', template), has_unpublished_changes = true
   where id = p_page;

  perform public.write_audit('page.restore', 'page', p_page::text, jsonb_build_object('revision', p_revision));

  if p_publish then
    v_result := public.publish_page(p_page, 'Rolled back to a previous revision');
  end if;
  return v_result;
end;
$$;

-- Revisions are append-only history.
create or replace function public.forbid_modification()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% rows are immutable', tg_table_name using errcode = '42501';
end;
$$;
create trigger page_revisions_immutable before update on public.page_revisions
  for each row execute function public.forbid_modification();

-- ---------------------------------------------------------------------------
-- Dynamic forms
-- ---------------------------------------------------------------------------
create table public.forms (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9-]{1,60}$'),
  name text not null,
  description text,
  success_message text not null default 'Thank you. We have received your message.',
  is_active boolean not null default true,
  -- System forms feed real workflows (contact, spare-part finder, repair request).
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger forms_updated_at before update on public.forms
  for each row execute function public.set_updated_at();

create table public.form_fields (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z0-9_]{0,60}$'),
  type text not null check (type in
    ('text','email','phone','number','textarea','select','radio','checkbox','date','file','consent')),
  label text not null,
  label_ur text,
  description text,
  placeholder text,
  is_required boolean not null default false,
  options jsonb not null default '[]'::jsonb check (jsonb_typeof(options) = 'array'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  -- Locked fields cannot be deleted/hidden/made optional: workflows depend on them.
  is_locked boolean not null default false,
  created_at timestamptz not null default now(),
  unique (form_id, key)
);
create index form_fields_form_idx on public.form_fields (form_id, sort_order);

create or replace function public.protect_locked_form_fields()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.is_locked then raise exception 'Field "%" is required by the system and cannot be deleted', old.key using errcode = '23514'; end if;
    return old;
  end if;
  if old.is_locked then
    if new.is_visible is false or new.is_required is false or new.key <> old.key or new.type <> old.type
       or new.is_locked is false then
      raise exception 'Field "%" is required by the system and cannot be hidden, made optional or changed', old.key using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;
create trigger form_fields_protect before update or delete on public.form_fields
  for each row execute function public.protect_locked_form_fields();

create table public.form_submissions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete restrict,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  attachments jsonb not null default '[]'::jsonb check (jsonb_typeof(attachments) = 'array'),
  status text not null default 'new' check (status in ('new','read','archived')),
  -- Idempotency key supplied by the page so a double-click / retry cannot create duplicates.
  client_token text unique check (client_token is null or length(client_token) between 16 and 100),
  ip_hash text,
  locale text,
  created_at timestamptz not null default now()
);
create index form_submissions_form_idx on public.form_submissions (form_id, created_at desc);

-- ---------------------------------------------------------------------------
-- SEO, redirects, translations
-- ---------------------------------------------------------------------------
create table public.seo_metadata (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type in
    ('page','product','category','brand','service','service_category','blog_post','blog_category')),
  entity_id uuid not null,
  locale text not null default 'en' check (locale in ('en','ur')),
  title text check (length(title) <= 120),
  description text check (length(description) <= 320),
  canonical_url text check (canonical_url is null or canonical_url ~* '^https?://'),
  og_media_id uuid references public.media (id) on delete set null,
  noindex boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (entity_type, entity_id, locale)
);
create trigger seo_metadata_updated_at before update on public.seo_metadata
  for each row execute function public.set_updated_at();

create table public.redirects (
  id uuid primary key default gen_random_uuid(),
  from_path text not null unique check (from_path ~ '^/[^\s]*$' and from_path !~ '^//'),
  -- Internal path or absolute https URL only. No javascript:, data:, or protocol-relative targets.
  to_path text not null check ((to_path ~ '^/[^\s]*$' and to_path !~ '^//') or to_path ~* '^https://[^\s]+$'),
  status_code smallint not null default 301 check (status_code in (301, 302, 307, 308)),
  is_active boolean not null default true,
  hit_count bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint redirects_no_self_loop check (from_path <> to_path)
);

create table public.translations (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null check (entity_type ~ '^[a-z_]+$'),
  entity_id uuid not null,
  field text not null check (field ~ '^[a-z_]+$'),
  locale text not null check (locale in ('ur')),
  value text not null,
  -- Only approved translations are shown to visitors; others fall back to English.
  status text not null default 'draft' check (status in ('draft','approved')),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (entity_type, entity_id, field, locale)
);
create index translations_entity_idx on public.translations (entity_type, entity_id);
create trigger translations_updated_at before update on public.translations
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Database-backed rate limiting (works on serverless; an in-memory limiter would not).
-- Only service_role may call this: the Next.js server endpoints do.
-- ---------------------------------------------------------------------------
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;

create or replace function public.consume_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_window timestamptz;
  v_hits integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'invalid rate limit parameters';
  end if;
  v_window := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  insert into public.rate_limits as r (key, window_start, hits)
  values (p_key, v_window, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into v_hits;

  -- opportunistic cleanup of old windows
  if random() < 0.02 then
    delete from public.rate_limits where window_start < now() - interval '2 days';
  end if;

  return v_hits <= p_limit;
end;
$$;
revoke all on function public.consume_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, integer, integer) to service_role;
