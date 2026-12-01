-- 0004_catalog.sql
-- Units, brands, categories (arbitrary depth), dynamic attributes, products, variants, media links,
-- compatibility, and search columns.
--
-- IMPORTANT SECURITY NOTE: Supabase exposes tables through the REST API to anyone holding the anon
-- key. Row-Level Security limits ROWS, but whatever columns live on a readable row are readable.
-- Therefore purchase costs and wholesale prices live in `variant_private` (staff-only) and exact
-- stock quantities live in the inventory tables (staff-only); the public sees only `availability`.

-- ---------------------------------------------------------------------------
-- Units
-- ---------------------------------------------------------------------------
create table public.units (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z0-9_]+$'),
  name text not null,
  name_ur text,
  kind text not null check (kind in ('count','weight','length','volume')),
  allows_fraction boolean not null default false,
  sort_order integer not null default 0
);

insert into public.units (code, name, name_ur, kind, allows_fraction, sort_order) values
  ('piece','Piece','عدد','count',false,1),
  ('pair','Pair','جوڑا','count',false,2),
  ('set','Set','سیٹ','count',false,3),
  ('dozen','Dozen','درجن','count',false,4),
  ('packet','Packet','پیکٹ','count',false,5),
  ('box','Box','ڈبہ','count',false,6),
  ('roll','Roll','رول','count',false,7),
  ('tube','Tube','ٹیوب','count',false,8),
  ('bundle','Bundle','بنڈل','count',false,9),
  ('kg','Kilogram','کلوگرام','weight',true,10),
  ('gram','Gram','گرام','weight',true,11),
  ('foot','Foot','فٹ','length',true,12),
  ('inch','Inch','انچ','length',true,13),
  ('metre','Metre','میٹر','length',true,14),
  ('mm','Millimetre','ملی میٹر','length',true,15),
  ('litre','Litre','لیٹر','volume',true,16),
  ('ml','Millilitre','ملی لیٹر','volume',true,17);

-- factor: 1 from_unit = factor * to_unit. product_id NULL = global conversion.
create table public.unit_conversions (
  id uuid primary key default gen_random_uuid(),
  product_id uuid,
  from_unit_id uuid not null references public.units (id) on delete cascade,
  to_unit_id uuid not null references public.units (id) on delete cascade,
  factor numeric(18,6) not null check (factor > 0),
  check (from_unit_id <> to_unit_id)
);
create unique index unit_conversions_unique
  on public.unit_conversions (coalesce(product_id, '00000000-0000-0000-0000-000000000000'::uuid), from_unit_id, to_unit_id);

-- ---------------------------------------------------------------------------
-- Brands
-- ---------------------------------------------------------------------------
create table public.brands (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 1 and 120),
  name_ur text,
  description text,
  description_ur text,
  logo_media_id uuid references public.media (id) on delete restrict,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index brands_status_idx on public.brands (status, sort_order, name);
create trigger brands_updated_at before update on public.brands
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Categories: unlimited nesting, cycle-proof, materialized path for URLs.
-- ---------------------------------------------------------------------------
create table public.categories (
  id uuid primary key default gen_random_uuid(),
  parent_id uuid references public.categories (id) on delete restrict,
  slug text not null check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 1 and 120),
  name_ur text,
  description text,
  description_ur text,
  image_media_id uuid references public.media (id) on delete restrict,
  banner_media_id uuid references public.media (id) on delete restrict,
  sort_order integer not null default 0,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  -- maintained by trigger
  path text not null,
  depth integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index categories_path_key on public.categories (path);
create unique index categories_sibling_slug_key
  on public.categories (coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), slug);
create index categories_parent_idx on public.categories (parent_id, sort_order);
create index categories_status_idx on public.categories (status);
create index categories_path_prefix_idx on public.categories (path text_pattern_ops);

create or replace function public.categories_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_cursor uuid;
  v_guard integer := 0;
  v_parent_path text;
  v_parent_depth integer;
begin
  -- Descendant path rewrites are done set-based by categories_after_update; skip nested recomputation.
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  if new.parent_id is not null then
    if tg_op = 'UPDATE' and new.parent_id = new.id then
      raise exception 'A category cannot be its own parent' using errcode = '23514';
    end if;

    -- cycle detection: walk up the ancestor chain
    v_cursor := new.parent_id;
    while v_cursor is not null loop
      if tg_op = 'UPDATE' and v_cursor = new.id then
        raise exception 'Moving this category there would create a circular hierarchy' using errcode = '23514';
      end if;
      select parent_id into v_cursor from public.categories where id = v_cursor;
      v_guard := v_guard + 1;
      if v_guard > 100 then
        raise exception 'Category hierarchy is too deep or corrupt' using errcode = '23514';
      end if;
    end loop;

    select path, depth into v_parent_path, v_parent_depth from public.categories where id = new.parent_id;
    if v_parent_path is null then
      raise exception 'Parent category does not exist' using errcode = '23503';
    end if;
    new.path := v_parent_path || '/' || new.slug;
    new.depth := v_parent_depth + 1;
  else
    new.path := new.slug;
    new.depth := 0;
  end if;
  return new;
end;
$$;
create trigger categories_before_write before insert or update of parent_id, slug on public.categories
  for each row execute function public.categories_before_write();

create or replace function public.categories_after_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.path is distinct from old.path then
    update public.categories
       set path = new.path || substr(path, length(old.path) + 1),
           depth = depth + (new.depth - old.depth)
     where path like old.path || '/%';
    -- Keep old URLs working. Remove any redirect that would now point away from a live URL
    -- (e.g. moving a category back to a previous location) so redirect loops cannot form.
    delete from public.redirects where from_path = '/categories/' || new.path;
    insert into public.redirects (from_path, to_path, status_code)
    select '/categories/' || old.path, '/categories/' || new.path, 301
    on conflict (from_path) do update set to_path = excluded.to_path, is_active = true;
  end if;

  -- Archiving a category archives its whole subtree so nothing stays public under an archived parent.
  if new.status = 'archived' and old.status <> 'archived' then
    update public.categories set status = 'archived' where path like new.path || '/%' and status <> 'archived';
  end if;
  return new;
end;
$$;
create trigger categories_after_update after update on public.categories
  for each row execute function public.categories_after_update();
create trigger categories_updated_at before update on public.categories
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Dynamic attributes (no schema change needed to add one)
-- ---------------------------------------------------------------------------
create table public.attribute_groups (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_ur text,
  sort_order integer not null default 0
);

create table public.attributes (
  id uuid primary key default gen_random_uuid(),
  group_id uuid references public.attribute_groups (id) on delete set null,
  key text not null unique check (key ~ '^[a-z][a-z0-9_]{0,60}$'),
  name text not null,
  name_ur text,
  input_type text not null check (input_type in
    ('text','number','decimal','boolean','select','multiselect','color','measurement','range')),
  unit_id uuid references public.units (id) on delete set null,
  is_required boolean not null default false,
  is_filterable boolean not null default false,
  is_searchable boolean not null default false,
  is_variant_axis boolean not null default false,
  show_on_card boolean not null default false,
  show_in_specs boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  -- only discrete choices can define a variant
  constraint attributes_variant_axis_discrete check (
    not is_variant_axis or input_type in ('select','color','text','number','decimal','measurement','boolean'))
);

create table public.attribute_options (
  id uuid primary key default gen_random_uuid(),
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  value text not null check (length(trim(value)) > 0),
  label text,
  label_ur text,
  color_hex text check (color_hex is null or color_hex ~* '^#[0-9a-f]{6}$'),
  sort_order integer not null default 0,
  unique (id, attribute_id),
  unique (attribute_id, value)
);

create table public.category_attributes (
  category_id uuid not null references public.categories (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  is_required boolean,
  sort_order integer not null default 0,
  primary key (category_id, attribute_id)
);

-- Attributes that apply to a category = those assigned to it or inherited from any ancestor.
create or replace function public.category_attribute_ids(p_category uuid)
returns table (attribute_id uuid, is_required boolean, sort_order integer)
language sql
stable
set search_path = ''
as $$
  select ca.attribute_id, coalesce(ca.is_required, a.is_required), ca.sort_order
  from public.categories c
  join public.categories anc on c.path = anc.path or c.path like anc.path || '/%'
  join public.category_attributes ca on ca.category_id = anc.id
  join public.attributes a on a.id = ca.attribute_id
  where c.id = p_category
$$;

-- ---------------------------------------------------------------------------
-- Products
-- ---------------------------------------------------------------------------
create or replace function public.all_https(urls text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select urls is null or not exists (select 1 from unnest(urls) u where u !~* '^https://[^\s]+$')
$$;

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (length(trim(name)) between 1 and 200),
  name_ur text,
  product_type text not null default 'simple'
    check (product_type in ('simple','variable','spare_part','quote_only')),
  brand_id uuid references public.brands (id) on delete restrict,
  model_number text,
  manufacturer_part_number text,
  short_description text,
  short_description_ur text,
  description text,
  description_ur text,
  specifications jsonb not null default '[]'::jsonb check (jsonb_typeof(specifications) = 'array'),
  warranty_text text,
  warranty_text_ur text,
  compatibility_notes text,
  -- gas / electrical safety-critical items show professional-installation guidance
  requires_professional_installation boolean not null default false,
  video_urls text[] not null default '{}' check (public.all_https(video_urls)),
  -- fixed: price shown. request_quote: no price stored or shown.
  price_mode text not null default 'fixed' check (price_mode in ('fixed','request_quote')),
  selling_unit_id uuid references public.units (id) on delete set null,
  is_featured boolean not null default false,
  is_new_arrival boolean not null default false,
  status text not null default 'draft' check (status in ('draft','published','archived')),
  published_at timestamptz,
  search_text text not null default '',
  search_vector tsvector not null default ''::tsvector,
  created_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index products_status_idx on public.products (status, created_at desc);
create index products_featured_idx on public.products (is_featured) where is_featured and status = 'published';
create index products_new_idx on public.products (is_new_arrival) where is_new_arrival and status = 'published';
create index products_brand_idx on public.products (brand_id) where status = 'published';
create index products_search_vector_idx on public.products using gin (search_vector);
create index products_search_trgm_idx on public.products using gin (search_text extensions.gin_trgm_ops);
create trigger products_updated_at before update on public.products
  for each row execute function public.set_updated_at();

alter table public.unit_conversions
  add constraint unit_conversions_product_fk foreign key (product_id) references public.products (id) on delete cascade;

create table public.product_categories (
  product_id uuid not null references public.products (id) on delete cascade,
  category_id uuid not null references public.categories (id) on delete restrict,
  is_primary boolean not null default false,
  primary key (product_id, category_id)
);
create index product_categories_category_idx on public.product_categories (category_id, product_id);
create unique index product_categories_one_primary on public.product_categories (product_id) where is_primary;

create table public.product_aliases (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  alias text not null check (length(trim(alias)) between 1 and 120),
  kind text not null default 'roman_urdu' check (kind in ('roman_urdu','urdu','english','misspelling')),
  unique (product_id, alias)
);

-- ---------------------------------------------------------------------------
-- Variants
-- ---------------------------------------------------------------------------
create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null check (sku ~ '^[A-Za-z0-9][A-Za-z0-9._/-]{0,59}$'),
  barcode text,
  name text,
  retail_price numeric(14,2) check (retail_price is null or retail_price >= 0),
  discount_price numeric(14,2) check (discount_price is null or discount_price >= 0),
  selling_unit_id uuid references public.units (id) on delete set null,
  weight_kg numeric(10,3) check (weight_kg is null or weight_kg >= 0),
  length_mm numeric(10,2) check (length_mm is null or length_mm >= 0),
  width_mm numeric(10,2) check (width_mm is null or width_mm >= 0),
  height_mm numeric(10,2) check (height_mm is null or height_mm >= 0),
  -- Whether stock quantities drive `availability`. When false, staff set availability manually.
  track_inventory boolean not null default true,
  availability text not null default 'out_of_stock'
    check (availability in ('in_stock','low_stock','out_of_stock','made_to_order','discontinued')),
  is_active boolean not null default true,
  is_default boolean not null default false,
  sort_order integer not null default 0,
  -- canonical string of this variant's attribute selection, used to forbid duplicate combinations
  variant_signature text,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint variant_discount_below_retail check (
    discount_price is null or (retail_price is not null and discount_price < retail_price))
);
create unique index product_variants_sku_key on public.product_variants (lower(sku));
create unique index product_variants_barcode_key on public.product_variants (barcode) where barcode is not null;
create unique index product_variants_one_default on public.product_variants (product_id) where is_default and archived_at is null;
create index product_variants_product_idx on public.product_variants (product_id, sort_order) where archived_at is null;
-- A combination may exist once per product. DEFERRED so a multi-row save (via save_variant) can pass
-- through intermediate states; archived variants have NULL signature and never collide.
alter table public.product_variants
  add constraint product_variants_signature_key unique (product_id, variant_signature) deferrable initially deferred;
create trigger product_variants_updated_at before update on public.product_variants
  for each row execute function public.set_updated_at();

-- Staff-only commercial data.
create table public.variant_private (
  variant_id uuid primary key references public.product_variants (id) on delete cascade,
  purchase_cost numeric(14,2) check (purchase_cost is null or purchase_cost >= 0),
  wholesale_price numeric(14,2) check (wholesale_price is null or wholesale_price >= 0),
  updated_at timestamptz not null default now()
);
create trigger variant_private_updated_at before update on public.variant_private
  for each row execute function public.set_updated_at();

create table public.variant_price_tiers (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  min_quantity numeric(14,3) not null check (min_quantity > 0),
  unit_price numeric(14,2) not null check (unit_price >= 0),
  unique (variant_id, min_quantity)
);

-- Quote-only products never store a price (it would be readable through the public API).
create or replace function public.variant_price_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_mode text;
begin
  select price_mode into v_mode from public.products where id = new.product_id;
  if v_mode = 'request_quote' then
    new.retail_price := null;
    new.discount_price := null;
  end if;
  return new;
end;
$$;
create trigger product_variants_price_guard before insert or update of retail_price, discount_price
  on public.product_variants for each row execute function public.variant_price_guard();

create or replace function public.products_price_mode_changed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.price_mode = 'request_quote' and old.price_mode <> 'request_quote' then
    update public.product_variants set retail_price = null, discount_price = null where product_id = new.id;
    delete from public.variant_price_tiers
     where variant_id in (select id from public.product_variants where product_id = new.id);
  end if;
  return new;
end;
$$;
create trigger products_price_mode after update of price_mode on public.products
  for each row execute function public.products_price_mode_changed();

-- A product must have at least one sellable variant before it can be published.
create or replace function public.products_publish_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and (tg_op = 'INSERT' or old.status <> 'published') then
    if tg_op = 'INSERT' or not exists (
      select 1 from public.product_variants
       where product_id = new.id and is_active and archived_at is null) then
      raise exception 'A product needs at least one active variant before it can be published' using errcode = '23514';
    end if;
    -- A variable product's active variants must all be defined by the SAME, non-empty set of attributes,
    -- otherwise visitors could be offered half-specified or inconsistent combinations.
    if new.product_type = 'variable' and exists (
      with sets as (
        select v.id,
               coalesce(array_agg(vav.attribute_id order by vav.attribute_id)
                        filter (where vav.attribute_id is not null), '{}') as attrs
          from public.product_variants v
          left join public.variant_attribute_values vav on vav.variant_id = v.id
         where v.product_id = new.id and v.is_active and v.archived_at is null
         group by v.id)
      select 1 from sets
       having bool_or(attrs = '{}') or count(distinct attrs) > 1) then
      raise exception 'Every variant of a variable product must define the same size/option attributes' using errcode = '23514';
    end if;
    new.published_at := coalesce(new.published_at, now());
  end if;
  return new;
end;
$$;
create trigger products_publish_guard before insert or update of status on public.products
  for each row execute function public.products_publish_guard();

-- ---------------------------------------------------------------------------
-- Attribute values
-- ---------------------------------------------------------------------------
create table public.product_attribute_values (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  option_id uuid,
  value_text text,
  value_number numeric(18,6),
  value_number_max numeric(18,6),
  value_bool boolean,
  foreign key (option_id, attribute_id) references public.attribute_options (id, attribute_id) on delete cascade,
  check (option_id is not null or value_text is not null or value_number is not null or value_bool is not null)
);
create unique index product_attribute_values_unique
  on public.product_attribute_values (product_id, attribute_id, coalesce(option_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index pav_filter_option_idx on public.product_attribute_values (attribute_id, option_id);
create index pav_filter_number_idx on public.product_attribute_values (attribute_id, value_number);

create table public.variant_attribute_values (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  attribute_id uuid not null references public.attributes (id) on delete cascade,
  option_id uuid,
  value_text text,
  value_number numeric(18,6),
  primary key (variant_id, attribute_id),
  foreign key (option_id, attribute_id) references public.attribute_options (id, attribute_id) on delete cascade,
  check (option_id is not null or value_text is not null or value_number is not null)
);
create index vav_option_idx on public.variant_attribute_values (attribute_id, option_id);

-- Recompute a variant's signature from its attribute values.
create or replace function public.refresh_variant_signature(p_variant uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_sig text;
  v_archived timestamptz;
begin
  select archived_at into v_archived from public.product_variants where id = p_variant;
  if v_archived is not null then
    update public.product_variants set variant_signature = null where id = p_variant;
    return;
  end if;
  select string_agg(
           attribute_id::text || '=' || coalesce(option_id::text, lower(value_text), value_number::text),
           '|' order by attribute_id)
    into v_sig
    from public.variant_attribute_values where variant_id = p_variant;
  update public.product_variants set variant_signature = v_sig where id = p_variant;
end;
$$;

create or replace function public.vav_changed()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_attr uuid := case when tg_op = 'DELETE' then old.attribute_id else new.attribute_id end;
  v_var uuid := case when tg_op = 'DELETE' then old.variant_id else new.variant_id end;
begin
  if tg_op <> 'DELETE' and not exists (select 1 from public.attributes where id = v_attr and is_variant_axis) then
    raise exception 'Attribute is not marked as a variant-defining attribute' using errcode = '23514';
  end if;
  perform public.refresh_variant_signature(v_var);
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
create trigger vav_changed after insert or update or delete on public.variant_attribute_values
  for each row execute function public.vav_changed();

-- Archiving a variant frees its combination.
create or replace function public.variant_archive_signature()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.archived_at is not null then
    new.variant_signature := null;
    new.is_active := false;
    new.is_default := false;
  end if;
  return new;
end;
$$;
create trigger variant_archive_signature before update of archived_at on public.product_variants
  for each row execute function public.variant_archive_signature();

-- ---------------------------------------------------------------------------
-- Product media, relations, compatibility
-- ---------------------------------------------------------------------------
create table public.product_media (
  product_id uuid not null references public.products (id) on delete cascade,
  media_id uuid not null references public.media (id) on delete restrict,
  role text not null default 'gallery' check (role in ('gallery','document')),
  sort_order integer not null default 0,
  is_primary boolean not null default false,
  primary key (product_id, media_id)
);
create unique index product_media_one_primary on public.product_media (product_id) where is_primary;
create index product_media_media_idx on public.product_media (media_id);

create table public.variant_media (
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  media_id uuid not null references public.media (id) on delete restrict,
  sort_order integer not null default 0,
  primary key (variant_id, media_id)
);
create index variant_media_media_idx on public.variant_media (media_id);

create table public.related_products (
  product_id uuid not null references public.products (id) on delete cascade,
  related_product_id uuid not null references public.products (id) on delete cascade,
  kind text not null default 'related' check (kind in ('related','similar','accessory')),
  sort_order integer not null default 0,
  primary key (product_id, related_product_id, kind),
  check (product_id <> related_product_id)
);

create table public.appliance_models (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references public.brands (id) on delete set null,
  appliance_type text not null,
  model_number text not null,
  name text,
  created_at timestamptz not null default now()
);
create unique index appliance_models_unique
  on public.appliance_models (coalesce(brand_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(appliance_type), lower(model_number));

create table public.product_compatibility (
  product_id uuid not null references public.products (id) on delete cascade,
  appliance_model_id uuid not null references public.appliance_models (id) on delete cascade,
  -- Only owner-verified compatibility is ever shown publicly.
  is_verified boolean not null default false,
  notes text,
  primary key (product_id, appliance_model_id)
);
create index product_compatibility_model_idx on public.product_compatibility (appliance_model_id);

-- ---------------------------------------------------------------------------
-- Unit conversion helper (product-specific first, then global, via direct or inverse factor)
-- ---------------------------------------------------------------------------
create or replace function public.convert_quantity(p_product uuid, p_qty numeric, p_from uuid, p_to uuid)
returns numeric
language plpgsql
stable
set search_path = ''
as $$
declare
  v_factor numeric;
begin
  if p_from is null or p_to is null or p_from = p_to then return p_qty; end if;

  select factor into v_factor from public.unit_conversions
   where from_unit_id = p_from and to_unit_id = p_to and product_id = p_product;
  if v_factor is null then
    select factor into v_factor from public.unit_conversions
     where from_unit_id = p_from and to_unit_id = p_to and product_id is null;
  end if;
  if v_factor is not null then return p_qty * v_factor; end if;

  select factor into v_factor from public.unit_conversions
   where from_unit_id = p_to and to_unit_id = p_from and product_id = p_product;
  if v_factor is null then
    select factor into v_factor from public.unit_conversions
     where from_unit_id = p_to and to_unit_id = p_from and product_id is null;
  end if;
  if v_factor is not null then return p_qty / v_factor; end if;

  raise exception 'No unit conversion is defined for this product between the given units' using errcode = '22023';
end;
$$;

-- ---------------------------------------------------------------------------
-- Product search document (kept up to date by triggers)
-- ---------------------------------------------------------------------------
create or replace function public.refresh_product_search(p_product uuid)
returns void
language plpgsql
set search_path = ''
as $$
declare
  p public.products;
  v_brand text;
  v_brand_ur text;
  v_aliases text;
  v_cats text;
  v_skus text;
  v_attrs text;
  v_spec text;
  v_text text;
  v_vec tsvector;
begin
  select * into p from public.products where id = p_product;
  if not found then return; end if;

  select name, name_ur into v_brand, v_brand_ur from public.brands where id = p.brand_id;
  select string_agg(alias, ' ') into v_aliases from public.product_aliases where product_id = p_product;
  select string_agg(coalesce(c.name, '') || ' ' || coalesce(c.name_ur, ''), ' ') into v_cats
    from public.product_categories pc join public.categories c on c.id = pc.category_id where pc.product_id = p_product;
  select string_agg(sku || ' ' || coalesce(barcode, ''), ' ') into v_skus
    from public.product_variants where product_id = p_product and archived_at is null;
  select string_agg(coalesce(o.value, '') || ' ' || coalesce(pav.value_text, '') || ' ' || coalesce(pav.value_number::text, ''), ' ')
    into v_attrs
    from public.product_attribute_values pav
    join public.attributes a on a.id = pav.attribute_id and a.is_searchable
    left join public.attribute_options o on o.id = pav.option_id
   where pav.product_id = p_product;
  select string_agg(coalesce(e ->> 'label', '') || ' ' || coalesce(e ->> 'value', ''), ' ')
    into v_spec from jsonb_array_elements(p.specifications) e;

  v_vec :=
    setweight(to_tsvector('simple', public.normalize_search(p.name || ' ' || coalesce(p.name_ur, ''))), 'A') ||
    setweight(to_tsvector('simple', public.normalize_search(
      coalesce(v_aliases, '') || ' ' || coalesce(v_skus, '') || ' ' || coalesce(p.model_number, '') || ' ' ||
      coalesce(p.manufacturer_part_number, ''))), 'B') ||
    setweight(to_tsvector('simple', public.normalize_search(
      coalesce(v_brand, '') || ' ' || coalesce(v_brand_ur, '') || ' ' || coalesce(v_cats, '') || ' ' || coalesce(v_attrs, ''))), 'C') ||
    setweight(to_tsvector('simple', public.normalize_search(
      coalesce(p.short_description, '') || ' ' || coalesce(p.description, '') || ' ' || coalesce(v_spec, ''))), 'D');

  v_text := public.normalize_search(concat_ws(' ',
    p.name, p.name_ur, v_aliases, v_skus, p.model_number, p.manufacturer_part_number, v_brand, v_brand_ur, v_cats, v_attrs));

  update public.products set search_text = v_text, search_vector = v_vec where id = p_product;
end;
$$;

create or replace function public.products_search_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- only the searchable inputs; avoids recursion when search_* columns are written
  perform public.refresh_product_search(new.id);
  return null;
end;
$$;
-- AFTER trigger scoped to searchable columns so writing search_text/search_vector does not retrigger.
create trigger products_search_refresh after insert or update of
  name, name_ur, brand_id, model_number, manufacturer_part_number, short_description, description, specifications
  on public.products for each row execute function public.products_search_trigger();

create or replace function public.product_child_search_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_pid uuid;
begin
  if tg_table_name = 'product_variants' then
    v_pid := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  else
    v_pid := case when tg_op = 'DELETE' then old.product_id else new.product_id end;
  end if;
  perform public.refresh_product_search(v_pid);
  return null;
end;
$$;
create trigger product_aliases_search after insert or update or delete on public.product_aliases
  for each row execute function public.product_child_search_trigger();
create trigger product_categories_search after insert or update or delete on public.product_categories
  for each row execute function public.product_child_search_trigger();
create trigger product_attribute_values_search after insert or update or delete on public.product_attribute_values
  for each row execute function public.product_child_search_trigger();
create trigger product_variants_search after insert or update of sku, barcode, archived_at or delete on public.product_variants
  for each row execute function public.product_child_search_trigger();

create or replace function public.brand_renamed_search_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r record;
begin
  for r in select id from public.products where brand_id = new.id loop
    perform public.refresh_product_search(r.id);
  end loop;
  return null;
end;
$$;
create trigger brands_search after update of name, name_ur on public.brands
  for each row execute function public.brand_renamed_search_trigger();

create or replace function public.category_renamed_search_trigger()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r record;
begin
  for r in select product_id as id from public.product_categories where category_id = new.id loop
    perform public.refresh_product_search(r.id);
  end loop;
  return null;
end;
$$;
create trigger categories_search after update of name, name_ur on public.categories
  for each row execute function public.category_renamed_search_trigger();

-- ---------------------------------------------------------------------------
-- Slug changes keep old product / brand URLs alive via redirects.
-- ---------------------------------------------------------------------------
create or replace function public.slug_change_redirect()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_base text := case tg_table_name when 'products' then '/products/' when 'brands' then '/brands/' end;
begin
  if new.slug is distinct from old.slug then
    delete from public.redirects where from_path = v_base || new.slug;
    insert into public.redirects (from_path, to_path, status_code)
    values (v_base || old.slug, v_base || new.slug, 301)
    on conflict (from_path) do update set to_path = excluded.to_path, is_active = true;
  end if;
  return new;
end;
$$;
create trigger products_slug_redirect after update of slug on public.products
  for each row execute function public.slug_change_redirect();
create trigger brands_slug_redirect after update of slug on public.brands
  for each row execute function public.slug_change_redirect();
