-- 0010_grants_storage.sql
-- Least-privilege grants (table, column and function level) and Storage buckets/policies.
--
-- RLS decides WHICH ROWS; grants decide WHICH TABLES/COLUMNS/FUNCTIONS. Both must allow an action.
-- Postgres grants EXECUTE on new functions to PUBLIC by default, so it is revoked up-front and
-- granted back only where needed.

-- ---------------------------------------------------------------------------
-- 0. Trigger functions that write to tables the *editor* cannot write directly must run as owner.
-- ---------------------------------------------------------------------------
alter function public.refresh_variant_signature(uuid) security definer;
alter function public.refresh_product_search(uuid) security definer;
alter function public.products_search_trigger() security definer;
alter function public.product_child_search_trigger() security definer;
alter function public.brand_renamed_search_trigger() security definer;
alter function public.category_renamed_search_trigger() security definer;
alter function public.categories_after_update() security definer;
alter function public.slug_change_redirect() security definer;
alter function public.products_price_mode_changed() security definer;

-- Theme publishing: draft -> published in one step.
create or replace function public.publish_theme()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_service_context() and not public.has_permission('settings.manage') then
    raise exception 'Not permitted to publish the theme' using errcode = '42501';
  end if;
  update public.theme_settings
     set published = draft, published_at = now(), updated_by = auth.uid()
   where id = 1;
  perform public.write_audit('theme.publish', 'theme', '1', '{}'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Reset: nothing is granted implicitly
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;

-- future objects created by the migration role stay locked down until a migration grants them
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

grant usage on schema public to anon, authenticated, service_role;
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- ---------------------------------------------------------------------------
-- 2. Visitors (anon): SELECT on public tables only; sensitive columns excluded.
-- ---------------------------------------------------------------------------
grant select on
  public.units, public.unit_conversions, public.attribute_groups, public.attributes, public.attribute_options,
  public.category_attributes, public.appliance_models, public.menus, public.brands, public.categories,
  public.product_categories, public.product_aliases, public.product_attribute_values, public.product_media,
  public.related_products, public.product_compatibility, public.product_variants, public.variant_attribute_values,
  public.variant_media, public.variant_price_tiers, public.service_categories, public.services,
  public.site_settings, public.forms, public.form_fields, public.seo_metadata, public.redirects,
  public.translations, public.menu_items, public.banners, public.testimonials, public.faqs, public.galleries,
  public.gallery_items, public.blog_categories
  to anon;

-- column-limited public views of tables that contain staff identifiers / internal flags
grant select (id, slug, name, name_ur, product_type, brand_id, model_number, manufacturer_part_number,
              short_description, short_description_ur, description, description_ur, specifications, warranty_text,
              warranty_text_ur, compatibility_notes, requires_professional_installation, video_urls, price_mode,
              selling_unit_id, is_featured, is_new_arrival, status, published_at, search_text, search_vector,
              created_at, updated_at)
  on public.products to anon;
grant select (id, folder_id, bucket, storage_path, mime_type, size_bytes, width, height, kind, alt_text, alt_text_ur, caption)
  on public.media to anon;
grant select (id, slug, title, template, status, is_home, is_legal, legal_approved, published_revision_id, published_at)
  on public.pages to anon;
grant select (id, page_id, version, snapshot, created_at) on public.page_revisions to anon;
grant select (id, published, published_at) on public.theme_settings to anon;
grant select (id, slug, kind, category_id, title, title_ur, excerpt, excerpt_ur, body, body_ur, cover_media_id,
              status, published_at, created_at, updated_at)
  on public.blog_posts to anon;

-- ---------------------------------------------------------------------------
-- 3. Signed-in users (authenticated): RLS does the row filtering; grants set the ceiling.
-- ---------------------------------------------------------------------------
grant select on all tables in schema public to authenticated;
revoke select on public.number_sequences, public.rate_limits from authenticated;

-- Full DML where a write policy exists (the policy still requires the specific permission).
grant insert, update, delete on
  public.products, public.product_categories, public.product_aliases, public.product_attribute_values,
  public.product_variants, public.variant_attribute_values, public.variant_price_tiers, public.product_media,
  public.variant_media, public.related_products, public.appliance_models, public.product_compatibility,
  public.unit_conversions, public.units, public.variant_private,
  public.brands, public.categories, public.attribute_groups, public.attributes, public.attribute_options,
  public.category_attributes, public.service_categories, public.services,
  public.menu_items, public.banners, public.testimonials, public.faqs, public.galleries, public.gallery_items,
  public.blog_categories, public.blog_posts, public.page_sections, public.pages, public.media_folders,
  public.media, public.site_settings, public.translations, public.seo_metadata, public.redirects,
  public.forms, public.form_fields,
  public.inventory_locations, public.suppliers, public.supplier_products, public.purchases, public.purchase_items,
  public.customers, public.enquiries, public.enquiry_items, public.quotations, public.quotation_items,
  public.invoices, public.invoice_items, public.repair_requests, public.repair_jobs, public.repair_quotations,
  public.repair_quotation_items, public.repair_job_parts, public.user_roles
  to authenticated;

-- Restricted writes
grant update (full_name, phone) on public.profiles to authenticated;               -- never is_active
grant update (reorder_threshold) on public.inventory_balances to authenticated;   -- never quantity/reserved
grant update (status) on public.form_submissions to authenticated;
grant update (draft) on public.theme_settings to authenticated;                   -- published only via publish_theme()
grant update on public.menus to authenticated;
grant insert on public.enquiry_notes, public.payments, public.repair_attachments to authenticated;
-- Ledgers / history / audit: readable by staff (policy), writable ONLY through functions.

-- ---------------------------------------------------------------------------
-- 4. Functions
-- ---------------------------------------------------------------------------
-- Pure helpers (no data access beyond the arguments)
grant execute on function
  public.normalize_search(text), public.slugify(text), public.immutable_unaccent(text), public.is_safe_link(text),
  public.all_https(text[]), public.normalize_phone(text)
  to anon, authenticated;

-- Used inside RLS policy expressions (evaluated with the caller's privileges)
grant execute on function
  public.entity_is_public(text, uuid), public.media_is_public(uuid), public.category_attribute_ids(uuid),
  public.convert_quantity(uuid, numeric, uuid, uuid)
  to anon, authenticated;

grant execute on function
  public.is_service_context(), public.is_active_staff(), public.has_permission(text), public.current_role_rank(),
  public.current_role_key(), public.my_permissions(), public.is_assigned_technician(uuid),
  public.write_audit(text, text, text, jsonb), public.set_staff_active(uuid, boolean),
  public.publish_page(uuid, text), public.restore_page_revision(uuid, uuid, boolean), public.publish_theme(),
  public.record_stock_movement(uuid, numeric, text, uuid, text, text, uuid),
  public.reserve_stock(uuid, numeric, text, uuid, uuid), public.release_reservation(uuid),
  public.receive_purchase(uuid, uuid), public.issue_invoice(uuid, uuid),
  public.change_repair_status(uuid, text, text, boolean), public.approve_repair_quotation(uuid, text, text),
  public.consume_repair_part(uuid, uuid)
  to authenticated;

-- is_service_context is harmless and is referenced from policies/triggers evaluated as anon too
grant execute on function public.is_service_context() to anon;

-- Server-only entry points (service_role already has everything via the blanket grant above):
--   create_enquiry, create_repair_request, track_repair, consume_rate_limit, next_reference,
--   _apply_stock_movement, _release_reservation, refresh_* internals.

-- ---------------------------------------------------------------------------
-- 5. Storage
--    catalog-media : PUBLIC bucket (product/category/banner images, PDFs). Anyone can fetch a file by URL;
--                    only staff with media.manage can upload, replace, delete or list.
--    private-uploads: PRIVATE bucket (customer repair/spare-part photos). No anonymous access of any kind.
--                    Customer uploads are written by the server (service role) after validation.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('catalog-media', 'catalog-media', true, 15728640,
     array['image/jpeg','image/png','image/webp','image/avif','image/gif','application/pdf']),
  ('private-uploads', 'private-uploads', false, 8388608,
     array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create policy catalog_media_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'catalog-media' and (select public.has_permission('media.manage')));
create policy catalog_media_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'catalog-media' and (select public.has_permission('media.manage')));
create policy catalog_media_staff_update on storage.objects for update to authenticated
  using (bucket_id = 'catalog-media' and (select public.has_permission('media.manage')))
  with check (bucket_id = 'catalog-media' and (select public.has_permission('media.manage')));
create policy catalog_media_staff_delete on storage.objects for delete to authenticated
  using (bucket_id = 'catalog-media' and (select public.has_permission('media.manage')));

create policy private_uploads_staff_select on storage.objects for select to authenticated
  using (bucket_id = 'private-uploads' and (
    (select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage'))
    or (select public.has_permission('repairs.work_assigned')) or (select public.has_permission('enquiries.view'))));
create policy private_uploads_staff_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'private-uploads' and (
    (select public.has_permission('repairs.manage')) or (select public.has_permission('repairs.work_assigned'))));
