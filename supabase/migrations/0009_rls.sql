-- 0009_rls.sql
-- Row-Level Security for every table.
--
-- PRINCIPLES
--  * Default deny: RLS is enabled on EVERY table in `public`; a table with no policy is unreadable.
--  * Visitors (anon) can read only PUBLISHED catalog/CMS rows. No customer data, costs, stock,
--    supplier data, internal notes, drafts, or private attachments - ever.
--  * Staff (authenticated + active profile + role) get exactly the permissions their role grants,
--    evaluated in the database by has_permission(), never from client-supplied claims.
--  * Anonymous writes do not exist. Public submissions go through service-role-only functions.

-- ---------------------------------------------------------------------------
-- Helpers used by policies
-- ---------------------------------------------------------------------------
create or replace function public.entity_is_public(p_type text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_type
    when 'product' then exists (select 1 from public.products where id = p_id and status = 'published')
    when 'category' then exists (select 1 from public.categories where id = p_id and status = 'published')
    when 'brand' then exists (select 1 from public.brands where id = p_id and status = 'published')
    when 'service' then exists (select 1 from public.services where id = p_id and status = 'published')
    when 'service_category' then exists (select 1 from public.service_categories where id = p_id and status = 'published')
    when 'page' then exists (select 1 from public.pages where id = p_id and status = 'published')
    when 'blog_post' then exists (select 1 from public.blog_posts where id = p_id and status = 'published')
    when 'blog_category' then exists (select 1 from public.blog_categories where id = p_id and status = 'published')
    when 'faq' then exists (select 1 from public.faqs where id = p_id and status = 'published')
    when 'testimonial' then exists (select 1 from public.testimonials where id = p_id and status = 'published')
    when 'banner' then exists (select 1 from public.banners where id = p_id and is_active)
    when 'menu_item' then exists (select 1 from public.menu_items where id = p_id and is_visible)
    when 'form' then exists (select 1 from public.forms where id = p_id and is_active)
    when 'form_field' then exists (select 1 from public.form_fields ff join public.forms f on f.id = ff.form_id
                                    where ff.id = p_id and ff.is_visible and f.is_active)
    when 'gallery' then exists (select 1 from public.galleries where id = p_id and status = 'published')
    else false
  end
$$;

-- A media file is public only if something PUBLISHED uses it (so draft product photos are not enumerable).
create or replace function public.media_is_public(p_media uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    exists (select 1 from public.product_media pm join public.products p on p.id = pm.product_id
             where pm.media_id = p_media and p.status = 'published')
 or exists (select 1 from public.variant_media vm join public.product_variants v on v.id = vm.variant_id
              join public.products p on p.id = v.product_id
             where vm.media_id = p_media and p.status = 'published' and v.is_active and v.archived_at is null)
 or exists (select 1 from public.categories c where c.status = 'published' and (c.image_media_id = p_media or c.banner_media_id = p_media))
 or exists (select 1 from public.brands b where b.status = 'published' and b.logo_media_id = p_media)
 or exists (select 1 from public.services s where s.status = 'published' and s.image_media_id = p_media)
 or exists (select 1 from public.service_categories sc where sc.status = 'published' and sc.image_media_id = p_media)
 or exists (select 1 from public.banners b where b.is_active and (b.image_media_id = p_media or b.mobile_image_media_id = p_media))
 or exists (select 1 from public.blog_posts bp where bp.status = 'published' and bp.cover_media_id = p_media)
 or exists (select 1 from public.gallery_items gi join public.galleries g on g.id = gi.gallery_id
             where gi.media_id = p_media and g.status = 'published')
 or exists (select 1 from public.seo_metadata s where s.og_media_id = p_media)
 or exists (select 1 from public.pages pg join public.page_revisions r on r.id = pg.published_revision_id
             where pg.status = 'published' and r.snapshot::text like '%' || p_media::text || '%')
 or exists (select 1 from public.site_settings ss where ss.is_public and ss.value::text like '%' || p_media::text || '%')
 or exists (select 1 from public.theme_settings t where t.published::text like '%' || p_media::text || '%')
$$;

-- ---------------------------------------------------------------------------
-- 1. Enable RLS on every table in public (default deny). New tables in later migrations
--    must be added to a policy block AND are caught by this loop if the migration is re-run.
-- ---------------------------------------------------------------------------
do $$
declare
  t record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t.tablename);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Public read policies (visitors and signed-in users): only published / public rows
-- ---------------------------------------------------------------------------
create policy units_public_read on public.units for select to anon, authenticated using (true);
create policy unit_conversions_public_read on public.unit_conversions for select to anon, authenticated using (true);
create policy attribute_groups_public_read on public.attribute_groups for select to anon, authenticated using (true);
create policy attributes_public_read on public.attributes for select to anon, authenticated using (true);
create policy attribute_options_public_read on public.attribute_options for select to anon, authenticated using (true);
create policy category_attributes_public_read on public.category_attributes for select to anon, authenticated using (true);
create policy appliance_models_public_read on public.appliance_models for select to anon, authenticated using (true);
create policy menus_public_read on public.menus for select to anon, authenticated using (true);

create policy brands_public_read on public.brands for select to anon, authenticated using (status = 'published');
create policy categories_public_read on public.categories for select to anon, authenticated using (status = 'published');
create policy products_public_read on public.products for select to anon, authenticated using (status = 'published');

create policy product_categories_public_read on public.product_categories for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_aliases_public_read on public.product_aliases for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_attribute_values_public_read on public.product_attribute_values for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy product_media_public_read on public.product_media for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy related_products_public_read on public.related_products for select to anon, authenticated
  using (exists (select 1 from public.products p where p.id = product_id and p.status = 'published')
     and exists (select 1 from public.products p where p.id = related_product_id and p.status = 'published'));
create policy product_compatibility_public_read on public.product_compatibility for select to anon, authenticated
  using (is_verified and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));

create policy product_variants_public_read on public.product_variants for select to anon, authenticated
  using (is_active and archived_at is null
     and exists (select 1 from public.products p where p.id = product_id and p.status = 'published'));
create policy variant_attribute_values_public_read on public.variant_attribute_values for select to anon, authenticated
  using (exists (select 1 from public.product_variants v join public.products p on p.id = v.product_id
                  where v.id = variant_id and v.is_active and v.archived_at is null and p.status = 'published'));
create policy variant_media_public_read on public.variant_media for select to anon, authenticated
  using (exists (select 1 from public.product_variants v join public.products p on p.id = v.product_id
                  where v.id = variant_id and v.is_active and v.archived_at is null and p.status = 'published'));
create policy variant_price_tiers_public_read on public.variant_price_tiers for select to anon, authenticated
  using (exists (select 1 from public.product_variants v join public.products p on p.id = v.product_id
                  where v.id = variant_id and v.is_active and v.archived_at is null and p.status = 'published'
                    and p.price_mode = 'fixed'));

create policy service_categories_public_read on public.service_categories for select to anon, authenticated using (status = 'published');
create policy services_public_read on public.services for select to anon, authenticated using (status = 'published');

create policy media_public_read on public.media for select to anon, authenticated using (public.media_is_public(id));

create policy site_settings_public_read on public.site_settings for select to anon, authenticated using (is_public);
create policy theme_settings_public_read on public.theme_settings for select to anon, authenticated using (true);
create policy pages_public_read on public.pages for select to anon, authenticated using (status = 'published');
create policy page_revisions_public_read on public.page_revisions for select to anon, authenticated
  using (exists (select 1 from public.pages p where p.published_revision_id = page_revisions.id and p.status = 'published'));

create policy forms_public_read on public.forms for select to anon, authenticated using (is_active);
create policy form_fields_public_read on public.form_fields for select to anon, authenticated
  using (is_visible and exists (select 1 from public.forms f where f.id = form_id and f.is_active));

create policy seo_metadata_public_read on public.seo_metadata for select to anon, authenticated
  using (public.entity_is_public(entity_type, entity_id));
create policy redirects_public_read on public.redirects for select to anon, authenticated using (is_active);
create policy translations_public_read on public.translations for select to anon, authenticated
  using (status = 'approved' and public.entity_is_public(entity_type, entity_id));

create policy menu_items_public_read on public.menu_items for select to anon, authenticated using (is_visible);
create policy banners_public_read on public.banners for select to anon, authenticated
  using (is_active and (starts_at is null or starts_at <= now()) and (ends_at is null or ends_at > now()));
create policy testimonials_public_read on public.testimonials for select to anon, authenticated using (status = 'published');
create policy faqs_public_read on public.faqs for select to anon, authenticated using (status = 'published');
create policy galleries_public_read on public.galleries for select to anon, authenticated using (status = 'published');
create policy gallery_items_public_read on public.gallery_items for select to anon, authenticated
  using (exists (select 1 from public.galleries g where g.id = gallery_id and g.status = 'published'));
create policy blog_categories_public_read on public.blog_categories for select to anon, authenticated using (status = 'published');
create policy blog_posts_public_read on public.blog_posts for select to anon, authenticated
  using (status = 'published' and published_at <= now());

-- ---------------------------------------------------------------------------
-- 3. Staff policies
--    read: any ACTIVE staff member can read catalog/CMS structures (their UI needs them)
--    write: requires the specific permission
-- ---------------------------------------------------------------------------

-- Generic: tables any active staff may read in full
do $$
declare
  t text;
begin
  foreach t in array array[
    'units','unit_conversions','brands','categories','attribute_groups','attributes','attribute_options',
    'category_attributes','products','product_categories','product_aliases','product_attribute_values',
    'product_variants','variant_attribute_values','variant_price_tiers','product_media','variant_media',
    'related_products','appliance_models','product_compatibility','service_categories','services',
    'menus','menu_items','repair_statuses','repair_status_transitions','inventory_locations','media_folders'
  ] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.is_active_staff()))',
                   t || '_staff_read', t);
  end loop;
end $$;

-- Generic: write policy per (permission -> tables). `for all` covers insert/update/delete.
do $$
declare
  m record;
  t text;
begin
  for m in
    select * from (values
      ('products.manage', array['products','product_categories','product_aliases','product_attribute_values',
        'product_variants','variant_attribute_values','variant_price_tiers','product_media','variant_media',
        'related_products','appliance_models','product_compatibility','unit_conversions','units']),
      ('categories.manage', array['brands','categories','attribute_groups','attributes','attribute_options','category_attributes']),
      ('repairs.manage', array['service_categories','services']),
      ('cms.manage', array['menu_items','banners','testimonials','faqs','galleries','gallery_items','blog_categories','blog_posts','page_sections']),
      ('media.manage', array['media_folders']),
      ('settings.manage', array['site_settings'])
    ) as v(perm, tables)
  loop
    foreach t in array m.tables loop
      execute format($f$create policy %I on public.%I for all to authenticated
                        using ((select public.has_permission(%L))) with check ((select public.has_permission(%L)))$f$,
                     t || '_' || replace(m.perm, '.', '_') || '_write', t, m.perm, m.perm);
    end loop;
  end loop;
end $$;

-- Draft-only deletes for products (published/archived rows are archived, never deleted)
drop policy products_products_manage_write on public.products;
create policy products_manage_insert on public.products for insert to authenticated
  with check ((select public.has_permission('products.manage')));
create policy products_manage_update on public.products for update to authenticated
  using ((select public.has_permission('products.manage'))) with check ((select public.has_permission('products.manage')));
create policy products_manage_delete on public.products for delete to authenticated
  using ((select public.has_permission('products.manage')) and status = 'draft');

-- staff may read all content rows (drafts included) with the matching permission
create policy site_settings_staff_read on public.site_settings for select to authenticated
  using ((select public.has_permission('settings.manage')));
create policy theme_settings_staff_write on public.theme_settings for update to authenticated
  using ((select public.has_permission('settings.manage'))) with check ((select public.has_permission('settings.manage')));
create policy pages_staff_read on public.pages for select to authenticated
  using ((select public.has_permission('cms.manage')));
create policy pages_staff_write on public.pages for all to authenticated
  using ((select public.has_permission('cms.manage'))) with check ((select public.has_permission('cms.manage')));
create policy page_revisions_staff_read on public.page_revisions for select to authenticated
  using ((select public.has_permission('cms.manage')));
create policy page_sections_staff_read on public.page_sections for select to authenticated
  using ((select public.has_permission('cms.manage')));

create policy menus_staff_write on public.menus for update to authenticated
  using ((select public.has_permission('cms.manage'))) with check ((select public.has_permission('cms.manage')));

-- content rows with a draft state: staff with cms.manage read everything
do $$
declare
  t text;
begin
  foreach t in array array['banners','testimonials','faqs','galleries','gallery_items','blog_categories','blog_posts'] loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.has_permission(%L)))',
                   t || '_cms_read', t, 'cms.manage');
  end loop;
end $$;

-- translations / seo / redirects / forms
create policy translations_staff_all on public.translations for all to authenticated
  using ((select public.has_permission('cms.manage')) or (select public.has_permission('products.manage'))
      or (select public.has_permission('categories.manage')) or (select public.has_permission('repairs.manage')))
  with check ((select public.has_permission('cms.manage')) or (select public.has_permission('products.manage'))
      or (select public.has_permission('categories.manage')) or (select public.has_permission('repairs.manage')));
create policy seo_metadata_staff_all on public.seo_metadata for all to authenticated
  using ((select public.has_permission('seo.manage'))) with check ((select public.has_permission('seo.manage')));
create policy redirects_staff_all on public.redirects for all to authenticated
  using ((select public.has_permission('seo.manage'))) with check ((select public.has_permission('seo.manage')));
create policy forms_staff_all on public.forms for select to authenticated
  using ((select public.has_permission('forms.manage')));
create policy forms_staff_insert on public.forms for insert to authenticated
  with check ((select public.has_permission('forms.manage')) and not is_system);
create policy forms_staff_update on public.forms for update to authenticated
  using ((select public.has_permission('forms.manage'))) with check ((select public.has_permission('forms.manage')));
create policy forms_staff_delete on public.forms for delete to authenticated
  using ((select public.has_permission('forms.manage')) and not is_system);
create policy form_fields_staff_all on public.form_fields for all to authenticated
  using ((select public.has_permission('forms.manage'))) with check ((select public.has_permission('forms.manage')));
create policy form_submissions_staff_read on public.form_submissions for select to authenticated
  using ((select public.has_permission('forms.manage')));
create policy form_submissions_staff_update on public.form_submissions for update to authenticated
  using ((select public.has_permission('forms.manage'))) with check ((select public.has_permission('forms.manage')));

-- media library
create policy media_staff_read on public.media for select to authenticated
  using ((select public.has_permission('media.manage')) or (select public.has_permission('products.manage'))
      or (select public.has_permission('cms.manage')) or (select public.has_permission('categories.manage'))
      or (select public.has_permission('repairs.manage')));
create policy media_staff_write on public.media for all to authenticated
  using ((select public.has_permission('media.manage'))) with check ((select public.has_permission('media.manage')));

-- costs and wholesale: strictly permissioned
create policy variant_private_read on public.variant_private for select to authenticated
  using ((select public.has_permission('products.view_costs')));
create policy variant_private_write on public.variant_private for all to authenticated
  using ((select public.has_permission('products.view_costs'))) with check ((select public.has_permission('products.view_costs')));

-- ---------------------------------------------------------------------------
-- 4. Staff & RBAC
-- ---------------------------------------------------------------------------
create policy profiles_read on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.has_permission('staff.manage')) or (select public.is_active_staff()));
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy roles_staff_read on public.roles for select to authenticated using ((select public.is_active_staff()));
create policy permissions_staff_read on public.permissions for select to authenticated using ((select public.is_active_staff()));
create policy role_permissions_staff_read on public.role_permissions for select to authenticated using ((select public.is_active_staff()));

create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = (select auth.uid()) or (select public.has_permission('staff.manage')));
create policy user_roles_write on public.user_roles for all to authenticated
  using ((select public.has_permission('staff.manage'))) with check ((select public.has_permission('staff.manage')));

create policy audit_logs_read on public.audit_logs for select to authenticated
  using ((select public.has_permission('audit.view')));
create trigger audit_logs_immutable before update or delete on public.audit_logs
  for each row execute function public.forbid_modification();

-- ---------------------------------------------------------------------------
-- 5. Inventory & purchasing (staff only)
-- ---------------------------------------------------------------------------
create policy inventory_locations_manage on public.inventory_locations for all to authenticated
  using ((select public.has_permission('inventory.manage'))) with check ((select public.has_permission('inventory.manage')));
create policy inventory_balances_read on public.inventory_balances for select to authenticated
  using ((select public.has_permission('inventory.view')) or (select public.has_permission('inventory.manage')));
create policy inventory_balances_threshold on public.inventory_balances for update to authenticated
  using ((select public.has_permission('inventory.manage'))) with check ((select public.has_permission('inventory.manage')));
create policy inventory_transactions_read on public.inventory_transactions for select to authenticated
  using ((select public.has_permission('inventory.view')) or (select public.has_permission('inventory.manage')));
create policy stock_reservations_read on public.stock_reservations for select to authenticated
  using ((select public.has_permission('inventory.view')) or (select public.has_permission('inventory.manage')));

do $$
declare
  t text;
begin
  foreach t in array array['suppliers','supplier_products','purchases','purchase_items'] loop
    execute format($f$create policy %I on public.%I for all to authenticated
                      using ((select public.has_permission('suppliers.manage'))) with check ((select public.has_permission('suppliers.manage')))$f$,
                   t || '_manage', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 6. Customers, enquiries, quotations, invoices (staff only; visitors never read these)
-- ---------------------------------------------------------------------------
create policy customers_read on public.customers for select to authenticated
  using ((select public.has_permission('customers.manage')) or (select public.has_permission('quotations.manage'))
      or (select public.has_permission('sales.manage')) or (select public.has_permission('repairs.view'))
      or (select public.has_permission('enquiries.view')));
create policy customers_write on public.customers for all to authenticated
  using ((select public.has_permission('customers.manage'))) with check ((select public.has_permission('customers.manage')));

create policy enquiries_read on public.enquiries for select to authenticated
  using ((select public.has_permission('enquiries.view')));
create policy enquiries_insert on public.enquiries for insert to authenticated
  with check ((select public.has_permission('enquiries.manage')));
create policy enquiries_update on public.enquiries for update to authenticated
  using ((select public.has_permission('enquiries.manage'))) with check ((select public.has_permission('enquiries.manage')));
create policy enquiry_items_read on public.enquiry_items for select to authenticated
  using ((select public.has_permission('enquiries.view')));
create policy enquiry_items_write on public.enquiry_items for all to authenticated
  using ((select public.has_permission('enquiries.manage'))) with check ((select public.has_permission('enquiries.manage')));
create policy enquiry_notes_read on public.enquiry_notes for select to authenticated
  using ((select public.has_permission('enquiries.view')));
create policy enquiry_notes_insert on public.enquiry_notes for insert to authenticated
  with check ((select public.has_permission('enquiries.manage')) and author_id = (select auth.uid()));
create policy enquiry_attachments_read on public.enquiry_attachments for select to authenticated
  using ((select public.has_permission('enquiries.view')));

do $$
declare
  t text;
begin
  foreach t in array array['quotations','quotation_items'] loop
    execute format($f$create policy %I on public.%I for select to authenticated
                      using ((select public.has_permission('quotations.manage')) or (select public.has_permission('sales.manage')))$f$,
                   t || '_read', t);
    execute format($f$create policy %I on public.%I for all to authenticated
                      using ((select public.has_permission('quotations.manage'))) with check ((select public.has_permission('quotations.manage')))$f$,
                   t || '_write', t);
  end loop;
end $$;
create policy quotation_status_history_read on public.quotation_status_history for select to authenticated
  using ((select public.has_permission('quotations.manage')) or (select public.has_permission('sales.manage')));

do $$
declare
  t text;
begin
  foreach t in array array['invoices','invoice_items'] loop
    execute format($f$create policy %I on public.%I for all to authenticated
                      using ((select public.has_permission('sales.manage'))) with check ((select public.has_permission('sales.manage')))$f$,
                   t || '_manage', t);
  end loop;
end $$;
create policy payments_read on public.payments for select to authenticated
  using ((select public.has_permission('sales.manage')));
create policy payments_insert on public.payments for insert to authenticated
  with check ((select public.has_permission('sales.manage')));

-- ---------------------------------------------------------------------------
-- 7. Repairs
-- ---------------------------------------------------------------------------
create or replace function public.is_assigned_technician(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_permission('repairs.work_assigned') and exists (
    select 1 from public.repair_jobs j where j.request_id = p_request and j.technician_id = auth.uid())
$$;

create policy repair_requests_read on public.repair_requests for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage'))
      or public.is_assigned_technician(id));
create policy repair_requests_write on public.repair_requests for all to authenticated
  using ((select public.has_permission('repairs.manage'))) with check ((select public.has_permission('repairs.manage')));

create policy repair_jobs_read on public.repair_jobs for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage'))
      or (technician_id = (select auth.uid()) and (select public.has_permission('repairs.work_assigned'))));
create policy repair_jobs_insert on public.repair_jobs for insert to authenticated
  with check ((select public.has_permission('repairs.manage')));
create policy repair_jobs_update on public.repair_jobs for update to authenticated
  using ((select public.has_permission('repairs.manage'))
      or (technician_id = (select auth.uid()) and (select public.has_permission('repairs.work_assigned'))))
  with check ((select public.has_permission('repairs.manage'))
      or (technician_id = (select auth.uid()) and (select public.has_permission('repairs.work_assigned'))));

create policy repair_status_history_read on public.repair_status_history for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage'))
      or public.is_assigned_technician(request_id));
create policy repair_attachments_read on public.repair_attachments for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage'))
      or public.is_assigned_technician(request_id));
create policy repair_attachments_insert on public.repair_attachments for insert to authenticated
  with check ((select public.has_permission('repairs.manage')) or public.is_assigned_technician(request_id));

create policy repair_quotations_read on public.repair_quotations for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage')));
create policy repair_quotations_write on public.repair_quotations for all to authenticated
  using ((select public.has_permission('repairs.manage'))) with check ((select public.has_permission('repairs.manage')));
create policy repair_quotation_items_read on public.repair_quotation_items for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage')));
create policy repair_quotation_items_write on public.repair_quotation_items for all to authenticated
  using ((select public.has_permission('repairs.manage'))) with check ((select public.has_permission('repairs.manage')));

create policy repair_job_parts_read on public.repair_job_parts for select to authenticated
  using ((select public.has_permission('repairs.view')) or (select public.has_permission('repairs.manage'))
      or exists (select 1 from public.repair_jobs j where j.id = job_id and j.technician_id = (select auth.uid())
                 and (select public.has_permission('repairs.work_assigned'))));
create policy repair_job_parts_insert on public.repair_job_parts for insert to authenticated
  with check ((select public.has_permission('repairs.manage'))
      or exists (select 1 from public.repair_jobs j where j.id = job_id and j.technician_id = (select auth.uid())
                 and (select public.has_permission('repairs.work_assigned'))));
create policy repair_job_parts_delete on public.repair_job_parts for delete to authenticated
  using (status = 'planned' and (select public.has_permission('repairs.manage')));

-- ---------------------------------------------------------------------------
-- 8. Tables with NO client policy (RLS on => denied): number_sequences, rate_limits.
--    Verified by the database test-suite.
-- ---------------------------------------------------------------------------
