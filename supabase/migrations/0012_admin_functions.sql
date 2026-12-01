-- 0012_admin_functions.sql
-- Atomic helpers used by the admin dashboard. SECURITY INVOKER unless noted, so RLS still applies.

-- Fix (found by tests): the variant-attribute trigger runs as the editing user and calls the internal
-- refresh_variant_signature(), whose EXECUTE was revoked in 0010. Run the trigger as owner instead.
-- The trigger still validates that the attribute is variant-defining; RLS has already authorised the row.
alter function public.vav_changed() security definer;
-- Recomputing availability from stock exposes nothing and changes nothing the caller could not; allow staff.
grant execute on function public.refresh_variant_availability(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Save one variant + its attribute selection (+ private pricing) in ONE transaction.
-- The deferred unique signature constraint is checked when this transaction commits.
-- ---------------------------------------------------------------------------
create or replace function public.save_variant(p jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_product uuid := (p ->> 'product_id')::uuid;
  v_track boolean := coalesce((p ->> 'track_inventory')::boolean, true);
  v_default boolean := coalesce((p ->> 'is_default')::boolean, false);
begin
  if not public.is_service_context() and not public.has_permission('products.manage') then
    raise exception 'Not permitted to edit products' using errcode = '42501';
  end if;

  if v_default then
    update public.product_variants set is_default = false
     where product_id = v_product and is_default and (v_id is null or id <> v_id);
  end if;

  if v_id is null then
    insert into public.product_variants
      (product_id, sku, barcode, name, retail_price, discount_price, selling_unit_id, weight_kg, track_inventory,
       availability, is_active, is_default, sort_order)
    values
      (v_product, trim(p ->> 'sku'), nullif(trim(coalesce(p ->> 'barcode', '')), ''), nullif(trim(coalesce(p ->> 'name', '')), ''),
       nullif(p ->> 'retail_price', '')::numeric, nullif(p ->> 'discount_price', '')::numeric,
       nullif(p ->> 'selling_unit_id', '')::uuid, nullif(p ->> 'weight_kg', '')::numeric, v_track,
       case when v_track then 'out_of_stock' else coalesce(nullif(p ->> 'availability', ''), 'in_stock') end,
       coalesce((p ->> 'is_active')::boolean, true), v_default, coalesce((p ->> 'sort_order')::integer, 0))
    returning id into v_id;
  else
    update public.product_variants set
      sku = trim(p ->> 'sku'),
      barcode = nullif(trim(coalesce(p ->> 'barcode', '')), ''),
      name = nullif(trim(coalesce(p ->> 'name', '')), ''),
      retail_price = nullif(p ->> 'retail_price', '')::numeric,
      discount_price = nullif(p ->> 'discount_price', '')::numeric,
      selling_unit_id = nullif(p ->> 'selling_unit_id', '')::uuid,
      weight_kg = nullif(p ->> 'weight_kg', '')::numeric,
      track_inventory = v_track,
      availability = case when v_track then availability else coalesce(nullif(p ->> 'availability', ''), availability) end,
      is_active = coalesce((p ->> 'is_active')::boolean, is_active),
      is_default = v_default,
      sort_order = coalesce((p ->> 'sort_order')::integer, sort_order)
    where id = v_id and product_id = v_product;
    if not found then raise exception 'Variant not found' using errcode = 'P0002'; end if;
  end if;

  delete from public.variant_attribute_values where variant_id = v_id;
  insert into public.variant_attribute_values (variant_id, attribute_id, option_id)
  select v_id, (e ->> 'attribute_id')::uuid, (e ->> 'option_id')::uuid
    from jsonb_array_elements(coalesce(p -> 'attributes', '[]'::jsonb)) e
   where coalesce(e ->> 'option_id', '') <> '';

  -- Purchase cost / wholesale are only written by staff who may see them.
  if (p ? 'purchase_cost' or p ? 'wholesale_price') and public.has_permission('products.view_costs') then
    insert into public.variant_private (variant_id, purchase_cost, wholesale_price)
    values (v_id, nullif(p ->> 'purchase_cost', '')::numeric, nullif(p ->> 'wholesale_price', '')::numeric)
    on conflict (variant_id) do update set purchase_cost = excluded.purchase_cost, wholesale_price = excluded.wholesale_price;
  end if;

  perform public.refresh_variant_availability(v_id);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Duplicate a product (as a DRAFT) with categories, aliases, specs, media links and variants.
-- ---------------------------------------------------------------------------
create or replace function public.duplicate_product(p_product uuid)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  src public.products;
  v_new uuid;
  v_suffix text := substr(md5(random()::text), 1, 5);
  v record;
  v_var uuid;
begin
  if not public.is_service_context() and not public.has_permission('products.manage') then
    raise exception 'Not permitted to edit products' using errcode = '42501';
  end if;
  select * into src from public.products where id = p_product;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;

  insert into public.products (slug, name, name_ur, product_type, brand_id, model_number, manufacturer_part_number,
    short_description, short_description_ur, description, description_ur, specifications, warranty_text, warranty_text_ur,
    compatibility_notes, requires_professional_installation, video_urls, price_mode, selling_unit_id, status, created_by)
  values (left(src.slug, 100) || '-copy-' || v_suffix, src.name || ' (copy)', src.name_ur, src.product_type, src.brand_id,
    src.model_number, src.manufacturer_part_number, src.short_description, src.short_description_ur, src.description,
    src.description_ur, src.specifications, src.warranty_text, src.warranty_text_ur, src.compatibility_notes,
    src.requires_professional_installation, src.video_urls, src.price_mode, src.selling_unit_id, 'draft', auth.uid())
  returning id into v_new;

  insert into public.product_categories (product_id, category_id, is_primary) select v_new, category_id, is_primary from public.product_categories where product_id = p_product;
  insert into public.product_aliases (product_id, alias, kind) select v_new, alias, kind from public.product_aliases where product_id = p_product;
  insert into public.product_attribute_values (product_id, attribute_id, option_id, value_text, value_number, value_number_max, value_bool)
    select v_new, attribute_id, option_id, value_text, value_number, value_number_max, value_bool from public.product_attribute_values where product_id = p_product;
  insert into public.product_media (product_id, media_id, role, sort_order, is_primary) select v_new, media_id, role, sort_order, is_primary from public.product_media where product_id = p_product;

  for v in select * from public.product_variants where product_id = p_product and archived_at is null order by sort_order loop
    insert into public.product_variants (product_id, sku, name, retail_price, discount_price, selling_unit_id, weight_kg, track_inventory, availability, is_active, is_default, sort_order)
    values (v_new, left(v.sku, 50) || '-C' || upper(v_suffix), v.name, v.retail_price, v.discount_price, v.selling_unit_id, v.weight_kg, v.track_inventory,
            case when v.track_inventory then 'out_of_stock' else v.availability end, v.is_active, v.is_default, v.sort_order)
    returning id into v_var;
    insert into public.variant_attribute_values (variant_id, attribute_id, option_id, value_text, value_number)
      select v_var, attribute_id, option_id, value_text, value_number from public.variant_attribute_values where variant_id = v.id;
  end loop;

  perform public.write_audit('product.duplicate', 'product', v_new::text, jsonb_build_object('from', p_product));
  return v_new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dashboard statistics. INVOKER: each number only counts rows the caller may see.
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_stats()
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'published_products', (select count(*) from public.products where status = 'published'),
    'draft_products', (select count(*) from public.products where status = 'draft'),
    'categories', (select count(*) from public.categories where status <> 'archived'),
    'brands', (select count(*) from public.brands where status <> 'archived'),
    'new_enquiries', (select count(*) from public.enquiries where status = 'new'),
    'pending_quotations', (select count(*) from public.quotations where status in ('draft', 'sent')),
    'new_repair_requests', (select count(*) from public.repair_requests where status = 'new_request'),
    'active_repairs', (select count(*) from public.repair_jobs where status not in ('completed', 'cancelled', 'declined')),
    'completed_repairs', (select count(*) from public.repair_jobs where status = 'completed'),
    'low_stock', (select count(*) from public.inventory_balances where reorder_threshold > 0 and quantity - reserved <= reorder_threshold),
    'unread_submissions', (select count(*) from public.form_submissions where status = 'new'),
    'published_pages', (select count(*) from public.pages where status = 'published')
  )
$$;

-- ---------------------------------------------------------------------------
-- Where is a media file used? (for safe deletion). DEFINER so JSON references in drafts are found too.
-- ---------------------------------------------------------------------------
create or replace function public.media_usage(p_media uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not (public.is_service_context() or public.has_permission('media.manage')) then '[]'::jsonb else
  coalesce((select jsonb_agg(u) from (
    select 'product' as type, p.name as label from public.product_media pm join public.products p on p.id = pm.product_id where pm.media_id = p_media
    union all select 'variant', v.sku from public.variant_media vm join public.product_variants v on v.id = vm.variant_id where vm.media_id = p_media
    union all select 'category', name from public.categories where image_media_id = p_media or banner_media_id = p_media
    union all select 'brand', name from public.brands where logo_media_id = p_media
    union all select 'service', name from public.services where image_media_id = p_media
    union all select 'service category', name from public.service_categories where image_media_id = p_media
    union all select 'banner', coalesce(title, 'Banner') from public.banners where image_media_id = p_media or mobile_image_media_id = p_media
    union all select 'article', title from public.blog_posts where cover_media_id = p_media
    union all select 'gallery', g.title from public.gallery_items gi join public.galleries g on g.id = gi.gallery_id where gi.media_id = p_media
    union all select 'page draft', pg.title from public.page_sections s join public.pages pg on pg.id = s.page_id where s.config::text like '%' || p_media::text || '%'
    union all select 'published page', pg.title from public.pages pg join public.page_revisions r on r.id = pg.published_revision_id where r.snapshot::text like '%' || p_media::text || '%'
    union all select 'settings', key from public.site_settings where value::text like '%' || p_media::text || '%'
    union all select 'SEO', entity_type from public.seo_metadata where og_media_id = p_media
  ) u), '[]'::jsonb) end
$$;

-- ---------------------------------------------------------------------------
-- Reorder rows (drag & drop) in one statement. Whitelisted tables only; INVOKER so RLS applies.
-- ---------------------------------------------------------------------------
create or replace function public.reorder_rows(p_table text, p_ids uuid[])
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_table not in ('categories', 'menu_items', 'page_sections', 'attribute_options', 'attributes', 'faqs', 'banners',
                     'testimonials', 'brands', 'services', 'service_categories', 'product_variants', 'form_fields') then
    raise exception 'Reordering is not supported for %', p_table using errcode = '22023';
  end if;
  execute format(
    'update public.%I t set sort_order = o.ord from unnest($1) with ordinality as o(id, ord) where t.id = o.id',
    p_table) using p_ids;
end;
$$;

-- product_media has a composite key, so it gets its own reorder
create or replace function public.reorder_product_media(p_product uuid, p_media uuid[])
returns void
language sql
set search_path = ''
as $$
  update public.product_media pm set sort_order = o.ord, is_primary = (o.ord = 1)
    from unnest(p_media) with ordinality as o(id, ord)
   where pm.product_id = p_product and pm.media_id = o.id and pm.role = 'gallery';
$$;

revoke all on function public.save_variant(jsonb), public.duplicate_product(uuid), public.dashboard_stats(),
  public.media_usage(uuid), public.reorder_rows(text, uuid[]), public.reorder_product_media(uuid, uuid[]) from public, anon;
grant execute on function public.save_variant(jsonb), public.duplicate_product(uuid), public.dashboard_stats(),
  public.media_usage(uuid), public.reorder_rows(text, uuid[]), public.reorder_product_media(uuid, uuid[]) to authenticated, service_role;
