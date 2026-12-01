-- 0008_content_navigation.sql
-- Navigation menus, banners, testimonials, FAQs, galleries and the blog.

-- ---------------------------------------------------------------------------
-- Menus
-- ---------------------------------------------------------------------------
create table public.menus (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  name text not null
);
-- Structural slots the storefront layout renders. Items are managed by the owner.
insert into public.menus (key, name) values
  ('main', 'Main navigation'),
  ('mobile', 'Mobile navigation'),
  ('footer_1', 'Footer column 1'),
  ('footer_2', 'Footer column 2'),
  ('footer_3', 'Footer column 3');

create or replace function public.is_safe_link(u text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select u is not null
     and length(u) <= 2000
     and u !~ '[\s<>"''`\\]'
     and u !~* '^\s*(javascript|data|vbscript|file|blob):'
     and u !~ '^//'
     and (u ~ '^/' or u ~* '^https?://[^/]+' or u ~* '^mailto:[^@]+@[^@]+$' or u ~* '^tel:\+?[0-9]+$' or u ~ '^#[A-Za-z0-9_-]+$')
$$;

create table public.menu_items (
  id uuid primary key default gen_random_uuid(),
  menu_id uuid not null references public.menus (id) on delete cascade,
  parent_id uuid references public.menu_items (id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 80),
  label_ur text,
  link_type text not null check (link_type in
    ('page','category','product','brand','service','blog_post','external','custom')),
  target_id uuid,
  url text,
  icon text check (icon is null or icon ~ '^[a-z0-9-]{1,40}$'),
  sort_order integer not null default 0,
  is_visible boolean not null default true,
  open_in_new_tab boolean not null default false,
  is_mega boolean not null default false,
  created_at timestamptz not null default now(),
  constraint menu_items_link_shape check (
    (link_type in ('external','custom') and url is not null and public.is_safe_link(url))
    or (link_type not in ('external','custom') and target_id is not null)
  )
);
create index menu_items_menu_idx on public.menu_items (menu_id, parent_id, sort_order);

create or replace function public.menu_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cursor uuid;
  v_depth integer := 1;
  v_parent_menu uuid;
  v_exists boolean;
begin
  if new.parent_id is not null then
    if new.parent_id = new.id then
      raise exception 'A menu item cannot be its own parent' using errcode = '23514';
    end if;
    select menu_id into v_parent_menu from public.menu_items where id = new.parent_id;
    if v_parent_menu is distinct from new.menu_id then
      raise exception 'A submenu item must belong to the same menu as its parent' using errcode = '23514';
    end if;

    v_cursor := new.parent_id;
    while v_cursor is not null loop
      if tg_op = 'UPDATE' and v_cursor = new.id then
        raise exception 'This move would create a circular menu' using errcode = '23514';
      end if;
      v_depth := v_depth + 1;
      select parent_id into v_cursor from public.menu_items where id = v_cursor;
      if v_depth > 20 then raise exception 'Menu is too deep' using errcode = '23514'; end if;
    end loop;
    if v_depth > 3 then
      raise exception 'Menus can be at most 3 levels deep' using errcode = '23514';
    end if;
  end if;

  -- Internal links must point at something that exists (no broken references).
  if new.link_type not in ('external', 'custom') then
    v_exists := case new.link_type
      when 'page' then exists (select 1 from public.pages where id = new.target_id)
      when 'category' then exists (select 1 from public.categories where id = new.target_id)
      when 'product' then exists (select 1 from public.products where id = new.target_id)
      when 'brand' then exists (select 1 from public.brands where id = new.target_id)
      when 'service' then exists (select 1 from public.services where id = new.target_id)
      when 'blog_post' then exists (select 1 from public.blog_posts where id = new.target_id)
      else false end;
    if not v_exists then
      raise exception 'The linked % no longer exists', new.link_type using errcode = '23503';
    end if;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Blog (needed before menu trigger can reference blog_posts at runtime; created here)
-- ---------------------------------------------------------------------------
create table public.blog_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null,
  name_ur text,
  sort_order integer not null default 0,
  status text not null default 'published' check (status in ('draft','published','archived'))
);

create table public.blog_posts (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  kind text not null default 'article' check (kind in ('article','buying_guide')),
  category_id uuid references public.blog_categories (id) on delete set null,
  title text not null,
  title_ur text,
  excerpt text check (excerpt is null or length(excerpt) <= 500),
  excerpt_ur text,
  -- Sanitized HTML (sanitized by the application on save AND on render).
  body text not null default '',
  body_ur text,
  cover_media_id uuid references public.media (id) on delete restrict,
  author_id uuid references public.profiles (id) on delete set null,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index blog_posts_status_idx on public.blog_posts (status, published_at desc);
create trigger blog_posts_updated_at before update on public.blog_posts
  for each row execute function public.set_updated_at();

create or replace function public.blog_publish_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and new.published_at is null then new.published_at := now(); end if;
  return new;
end;
$$;
create trigger blog_posts_publish before insert or update of status on public.blog_posts
  for each row execute function public.blog_publish_trigger();

create trigger menu_items_guard before insert or update on public.menu_items
  for each row execute function public.menu_items_guard();

-- ---------------------------------------------------------------------------
-- Banners
-- ---------------------------------------------------------------------------
create table public.banners (
  id uuid primary key default gen_random_uuid(),
  placement text not null default 'promo' check (placement in ('home_hero','promo','category','announcement')),
  title text,
  title_ur text,
  subtitle text,
  subtitle_ur text,
  image_media_id uuid references public.media (id) on delete restrict,
  mobile_image_media_id uuid references public.media (id) on delete restrict,
  link_url text check (link_url is null or public.is_safe_link(link_url)),
  button_label text,
  button_label_ur text,
  starts_at timestamptz,
  ends_at timestamptz,
  is_active boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at is null or starts_at is null or ends_at > starts_at)
);
create trigger banners_updated_at before update on public.banners
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Testimonials: only genuine, consented ones may be published.
-- ---------------------------------------------------------------------------
create table public.testimonials (
  id uuid primary key default gen_random_uuid(),
  author_name text not null,
  author_title text,
  body text not null check (length(trim(body)) between 1 and 1500),
  body_ur text,
  rating smallint check (rating is null or rating between 1 and 5),
  is_verified boolean not null default false,
  consent_obtained boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint testimonials_publish_requires_verification
    check (status <> 'published' or (is_verified and consent_obtained))
);
create trigger testimonials_updated_at before update on public.testimonials
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- FAQs
-- ---------------------------------------------------------------------------
create table public.faqs (
  id uuid primary key default gen_random_uuid(),
  scope text not null default 'general' check (scope in ('general','service','product','category')),
  scope_id uuid,
  question text not null,
  question_ur text,
  answer text not null,
  answer_ur text,
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((scope = 'general') = (scope_id is null))
);
create index faqs_scope_idx on public.faqs (scope, scope_id, sort_order);
create trigger faqs_updated_at before update on public.faqs
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Galleries
-- ---------------------------------------------------------------------------
create table public.galleries (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null,
  title_ur text,
  description text,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  created_at timestamptz not null default now()
);

create table public.gallery_items (
  gallery_id uuid not null references public.galleries (id) on delete cascade,
  media_id uuid not null references public.media (id) on delete restrict,
  caption text,
  caption_ur text,
  sort_order integer not null default 0,
  primary key (gallery_id, media_id)
);
create index gallery_items_media_idx on public.gallery_items (media_id);
