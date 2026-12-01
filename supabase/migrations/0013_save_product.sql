-- 0013_save_product.sql
-- Atomic product save: core fields + categories + aliases + attribute values + related products +
-- verified compatibility in ONE transaction (no half-saved products). SECURITY INVOKER: RLS applies.

create or replace function public.save_product(p jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_primary uuid := nullif(p ->> 'primary_category_id', '')::uuid;
  v_status text := coalesce(nullif(p ->> 'status', ''), 'draft');
  a jsonb;
  o text;
begin
  if not public.is_service_context() and not public.has_permission('products.manage') then
    raise exception 'Not permitted to edit products' using errcode = '42501';
  end if;

  if v_id is null then
    -- new products start as drafts; publishing happens after variants exist (publish guard)
    insert into public.products (slug, name, status, created_by) values (p ->> 'slug', p ->> 'name', 'draft', auth.uid())
    returning id into v_id;
  end if;

  update public.products set
    slug = p ->> 'slug',
    name = p ->> 'name',
    name_ur = nullif(p ->> 'name_ur', ''),
    product_type = coalesce(nullif(p ->> 'product_type', ''), 'simple'),
    brand_id = nullif(p ->> 'brand_id', '')::uuid,
    model_number = nullif(p ->> 'model_number', ''),
    manufacturer_part_number = nullif(p ->> 'manufacturer_part_number', ''),
    short_description = nullif(p ->> 'short_description', ''),
    short_description_ur = nullif(p ->> 'short_description_ur', ''),
    description = nullif(p ->> 'description', ''),
    description_ur = nullif(p ->> 'description_ur', ''),
    specifications = coalesce(p -> 'specifications', '[]'::jsonb),
    warranty_text = nullif(p ->> 'warranty_text', ''),
    warranty_text_ur = nullif(p ->> 'warranty_text_ur', ''),
    compatibility_notes = nullif(p ->> 'compatibility_notes', ''),
    requires_professional_installation = coalesce((p ->> 'requires_professional_installation')::boolean, false),
    video_urls = coalesce((select array_agg(x) from jsonb_array_elements_text(coalesce(p -> 'video_urls', '[]'::jsonb)) x where x <> ''), '{}'),
    price_mode = coalesce(nullif(p ->> 'price_mode', ''), 'fixed'),
    selling_unit_id = nullif(p ->> 'selling_unit_id', '')::uuid,
    is_featured = coalesce((p ->> 'is_featured')::boolean, false),
    is_new_arrival = coalesce((p ->> 'is_new_arrival')::boolean, false),
    updated_by = auth.uid()
  where id = v_id;
  if not found then raise exception 'Product not found' using errcode = 'P0002'; end if;

  -- categories
  delete from public.product_categories where product_id = v_id;
  insert into public.product_categories (product_id, category_id, is_primary)
  select v_id, c::uuid, c::uuid = coalesce(v_primary, (p -> 'category_ids' ->> 0)::uuid)
    from jsonb_array_elements_text(coalesce(p -> 'category_ids', '[]'::jsonb)) c;

  -- search aliases (Roman Urdu / Urdu / misspellings)
  delete from public.product_aliases where product_id = v_id;
  insert into public.product_aliases (product_id, alias, kind)
  select distinct on (lower(trim(e ->> 'alias'))) v_id, trim(e ->> 'alias'), coalesce(nullif(e ->> 'kind', ''), 'roman_urdu')
    from jsonb_array_elements(coalesce(p -> 'aliases', '[]'::jsonb)) e
   where trim(coalesce(e ->> 'alias', '')) <> '';

  -- non-variant attribute values (specifications / filters)
  delete from public.product_attribute_values where product_id = v_id;
  for a in select * from jsonb_array_elements(coalesce(p -> 'attribute_values', '[]'::jsonb)) loop
    if jsonb_typeof(a -> 'option_ids') = 'array' then
      for o in select * from jsonb_array_elements_text(a -> 'option_ids') loop
        insert into public.product_attribute_values (product_id, attribute_id, option_id) values (v_id, (a ->> 'attribute_id')::uuid, o::uuid);
      end loop;
    elsif coalesce(a ->> 'value_text', '') <> '' or coalesce(a ->> 'value_number', '') <> '' or a ? 'value_bool' then
      insert into public.product_attribute_values (product_id, attribute_id, value_text, value_number, value_number_max, value_bool)
      values (v_id, (a ->> 'attribute_id')::uuid, nullif(a ->> 'value_text', ''), nullif(a ->> 'value_number', '')::numeric,
              nullif(a ->> 'value_number_max', '')::numeric, (a ->> 'value_bool')::boolean);
    end if;
  end loop;

  -- related products
  delete from public.related_products where product_id = v_id;
  insert into public.related_products (product_id, related_product_id, kind, sort_order)
  select v_id, (e ->> 'product_id')::uuid, coalesce(nullif(e ->> 'kind', ''), 'related'), (row_number() over ())::integer
    from jsonb_array_elements(coalesce(p -> 'related', '[]'::jsonb)) e
   where (e ->> 'product_id')::uuid <> v_id
  on conflict do nothing;

  -- compatibility (only verified rows are ever shown publicly)
  delete from public.product_compatibility where product_id = v_id;
  insert into public.product_compatibility (product_id, appliance_model_id, is_verified, notes)
  select v_id, (e ->> 'appliance_model_id')::uuid, coalesce((e ->> 'is_verified')::boolean, false), nullif(e ->> 'notes', '')
    from jsonb_array_elements(coalesce(p -> 'compatibility', '[]'::jsonb)) e
  on conflict do nothing;

  -- status last, so the publish guard sees the final variants/attributes
  update public.products set status = v_status where id = v_id and status is distinct from v_status;

  perform public.write_audit('product.save', 'product', v_id::text, jsonb_build_object('status', v_status));
  return v_id;
end;
$$;

revoke all on function public.save_product(jsonb) from public, anon;
grant execute on function public.save_product(jsonb) to authenticated, service_role;
