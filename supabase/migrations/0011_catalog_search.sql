-- 0011_catalog_search.sql
-- Public catalog search + listing, executed entirely in the database.
--
-- These functions are SECURITY INVOKER: they run as the caller (anon), so Row-Level Security guarantees
-- only published, public rows can ever be returned. Filtering, sorting and pagination happen here, not
-- in the browser, so a catalog of tens of thousands of products costs one indexed query per page.

-- Build a prefix tsquery from user text, e.g. "gas stov" -> 'gas':* & 'stov':*
create or replace function public.search_tsquery(p_query text)
returns tsquery
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_norm text := public.normalize_search(p_query);
  v_tokens text[];
  v_expr text;
begin
  if v_norm = '' then return null; end if;
  v_tokens := regexp_split_to_array(v_norm, ' ');
  select string_agg(quote_literal(t) || ':*', ' & ')
    into v_expr
    from unnest(v_tokens) as t
   where length(t) > 0;
  if v_expr is null then return null; end if;
  return to_tsquery('simple', v_expr);
exception when others then
  return plainto_tsquery('simple', v_norm);
end;
$$;

-- p_attr_filters: { "<attribute_id>": ["<option_id>", ...], ... }  (AND across attributes, OR within one)
-- p_sort: relevance | newest | price_asc | price_desc | name
-- word_similarity compares the query against the best-matching WORDS of the product text. The whole-document
-- similarity() is meaningless for a short query against a long document. A threshold of 0.3 lets a single wrong
-- letter ("hinje" -> "hinge", ~0.33) still match; ranking pushes exact matches above fuzzy ones.
-- (An explicit comparison is used because hosted Supabase does not allow `SET pg_trgm.*` on a function.)
create or replace function public.catalog_search(
  p_query text default null,
  p_category_path text default null,
  p_brand_ids uuid[] default null,
  p_min_price numeric default null,
  p_max_price numeric default null,
  p_availability text[] default null,
  p_attr_filters jsonb default null,
  p_featured boolean default null,
  p_new_arrival boolean default null,
  p_product_types text[] default null,
  p_sort text default 'relevance',
  p_limit integer default 24,
  p_offset integer default 0
)
returns table (product_id uuid, relevance real, min_price numeric, total_count bigint)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_norm text := public.normalize_search(coalesce(p_query, ''));
  v_ts tsquery := public.search_tsquery(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 24), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_attr record;
  v_sql text;
begin
  -- A trigram match tolerates misspellings ("stov"), the tsquery handles word/prefix matches.
  return query
  with price as (
    select v.product_id,
           min(coalesce(v.discount_price, v.retail_price)) as min_price,
           array_agg(distinct v.availability) as availabilities
      from public.product_variants v
     where v.is_active and v.archived_at is null
     group by v.product_id
  ),
  cand as (
    select p.id,
           case when v_norm = '' then 0::real
                else (coalesce(ts_rank_cd(p.search_vector, v_ts, 1), 0) * 2
                      + extensions.word_similarity(v_norm, p.search_text))::real end as rel,
           pr.min_price,
           p.created_at,
           p.name
      from public.products p
      join price pr on pr.product_id = p.id
     where p.status = 'published'
       and (v_norm = ''
            or (v_ts is not null and p.search_vector @@ v_ts)
            or extensions.word_similarity(v_norm, p.search_text) >= 0.3
            or p.search_text like '%' || v_norm || '%')
       and (p_brand_ids is null or p.brand_id = any (p_brand_ids))
       and (p_featured is null or p.is_featured = p_featured)
       and (p_new_arrival is null or p.is_new_arrival = p_new_arrival)
       and (p_product_types is null or p.product_type = any (p_product_types))
       and (p_min_price is null or pr.min_price >= p_min_price)
       and (p_max_price is null or pr.min_price <= p_max_price)
       and (p_availability is null or pr.availabilities && p_availability)
       and (p_category_path is null or exists (
              select 1 from public.product_categories pc
                join public.categories c on c.id = pc.category_id
               where pc.product_id = p.id and c.status = 'published'
                 and (c.path = p_category_path or c.path like p_category_path || '/%')))
  ),
  filtered as (
    select c.* from cand c
     where p_attr_filters is null
        or jsonb_typeof(p_attr_filters) <> 'object'
        or (
          -- (a) product-level attributes: every requested one must match
          not exists (
            select 1
              from jsonb_each(p_attr_filters) f(attr_id, opt_ids)
              join public.attributes a on a.id::text = f.attr_id
             where jsonb_typeof(f.opt_ids) = 'array' and jsonb_array_length(f.opt_ids) > 0
               and not a.is_variant_axis
               and not exists (
                 select 1 from public.product_attribute_values pav
                  where pav.product_id = c.id and pav.attribute_id = a.id
                    and pav.option_id::text in (select jsonb_array_elements_text(f.opt_ids))))
          -- (b) variant-defining attributes: ONE variant must satisfy ALL of them together, so only
          --     combinations that really exist are matched (2" + Black must be an actual variant).
          and (
            not exists (
              select 1 from jsonb_each(p_attr_filters) f(attr_id, opt_ids)
                join public.attributes a on a.id::text = f.attr_id
               where jsonb_typeof(f.opt_ids) = 'array' and jsonb_array_length(f.opt_ids) > 0 and a.is_variant_axis)
            or exists (
              select 1 from public.product_variants pv
               where pv.product_id = c.id and pv.is_active and pv.archived_at is null
                 and not exists (
                   select 1
                     from jsonb_each(p_attr_filters) f(attr_id, opt_ids)
                     join public.attributes a on a.id::text = f.attr_id
                    where jsonb_typeof(f.opt_ids) = 'array' and jsonb_array_length(f.opt_ids) > 0
                      and a.is_variant_axis
                      and not exists (
                        select 1 from public.variant_attribute_values vav
                         where vav.variant_id = pv.id and vav.attribute_id = a.id
                           and vav.option_id::text in (select jsonb_array_elements_text(f.opt_ids)))))
          )
        )
  )
  select f.id, f.rel, f.min_price, count(*) over () as total_count
    from filtered f
   order by
     case when p_sort = 'relevance' and v_norm <> '' then f.rel end desc nulls last,
     case when p_sort = 'price_asc' then f.min_price end asc nulls last,
     case when p_sort = 'price_desc' then f.min_price end desc nulls last,
     case when p_sort = 'name' then f.name end asc,
     f.created_at desc,
     f.id
   limit v_limit offset v_offset;
end;
$$;

-- Debounced autocomplete: products, categories and brands whose normalized name matches.
create or replace function public.search_suggestions(p_query text, p_limit integer default 8)
returns table (kind text, label text, label_ur text, slug text, rank real)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_norm text := public.normalize_search(coalesce(p_query, ''));
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 20);
begin
  if length(v_norm) < 2 then return; end if;

  return query
  (
    select 'product'::text, p.name, p.name_ur, p.slug,
           (extensions.word_similarity(v_norm, p.search_text) + case when p.search_text like v_norm || '%' then 1 else 0 end)::real
      from public.products p
     where p.status = 'published'
       and (p.search_text like '%' || v_norm || '%' or extensions.word_similarity(v_norm, p.search_text) >= 0.3)
  )
  union all
  (
    select 'category'::text, c.name, c.name_ur, c.path,
           extensions.similarity(public.normalize_search(c.name || ' ' || coalesce(c.name_ur, '')), v_norm)::real
      from public.categories c
     where c.status = 'published'
       and public.normalize_search(c.name || ' ' || coalesce(c.name_ur, '')) like '%' || v_norm || '%'
  )
  union all
  (
    select 'brand'::text, b.name, b.name_ur, b.slug,
           extensions.similarity(public.normalize_search(b.name || ' ' || coalesce(b.name_ur, '')), v_norm)::real
      from public.brands b
     where b.status = 'published'
       and public.normalize_search(b.name || ' ' || coalesce(b.name_ur, '')) like '%' || v_norm || '%'
  )
  order by 5 desc, 2
  limit v_limit;
end;
$$;

grant execute on function
  public.search_tsquery(text),
  public.catalog_search(text, text, uuid[], numeric, numeric, text[], jsonb, boolean, boolean, text[], text, integer, integer),
  public.search_suggestions(text, integer)
  to anon, authenticated;
