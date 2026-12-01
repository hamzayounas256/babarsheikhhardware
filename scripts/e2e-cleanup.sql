-- Removes ALL end-to-end test data (everything marked "E2E" / *.test / test phone numbers).
-- Run in the Supabase SQL editor (owner context). Runs in ONE transaction: the immutability triggers on the
-- ledgers are disabled only for the duration of this cleanup and re-enabled before commit.
begin;

alter table public.inventory_transactions disable trigger inventory_transactions_immutable;
alter table public.payments disable trigger payments_immutable;
alter table public.repair_status_history disable trigger repair_status_history_immutable;
alter table public.audit_logs disable trigger audit_logs_immutable;
alter table public.page_revisions disable trigger page_revisions_immutable;

create temp table e2e_products on commit drop as
  select id from public.products where name like 'E2E %' or slug like 'e2e-%';
create temp table e2e_variants on commit drop as
  select id from public.product_variants where product_id in (select id from e2e_products) or sku like 'E2E-%';
create temp table e2e_customers on commit drop as
  select id from public.customers where name like 'E2E %' or phone_normalized like '923000000%' or email like '%@babarsheikhhardware.test';
create temp table e2e_requests on commit drop as
  select id from public.repair_requests where name like 'E2E %' or customer_id in (select id from e2e_customers);
create temp table e2e_jobs on commit drop as
  select id from public.repair_jobs where request_id in (select id from e2e_requests);

-- sales & repairs
delete from public.payments where invoice_id in (select id from public.invoices where customer_id in (select id from e2e_customers) or repair_job_id in (select id from e2e_jobs) or notes like 'E2E%');
delete from public.invoices where customer_id in (select id from e2e_customers) or repair_job_id in (select id from e2e_jobs) or notes like 'E2E%';
delete from public.quotations where customer_id in (select id from e2e_customers) or enquiry_id in (select id from public.enquiries where customer_id in (select id from e2e_customers));
delete from public.repair_job_parts where job_id in (select id from e2e_jobs);
delete from public.repair_jobs where id in (select id from e2e_jobs);
delete from public.repair_requests where id in (select id from e2e_requests);
delete from public.enquiries where customer_id in (select id from e2e_customers) or name like 'E2E %';
delete from public.customers where id in (select id from e2e_customers);

-- inventory
delete from public.stock_reservations where variant_id in (select id from e2e_variants);
delete from public.inventory_transactions where variant_id in (select id from e2e_variants);
delete from public.inventory_balances where variant_id in (select id from e2e_variants);
delete from public.purchases where notes like 'E2E%' or supplier_id in (select id from public.suppliers where name like 'E2E %');
delete from public.suppliers where name like 'E2E %';

-- catalog
delete from public.products where id in (select id from e2e_products);
delete from public.categories where name like 'E2E %' and parent_id is not null;
delete from public.categories where name like 'E2E %';
delete from public.attributes where name like 'E2E %';
delete from public.brands where name like 'E2E %';
delete from public.services where name like 'E2E %';
delete from public.redirects where from_path like '%e2e-%' or to_path like '%e2e-%';

-- cms
delete from public.pages where title like 'E2E %';
delete from public.form_submissions where form_id in (select id from public.forms where key like 'e2e-%');
delete from public.forms where key like 'e2e-%';
delete from public.media where original_name like 'e2e-%';

-- audit entries written by the test accounts
delete from public.audit_logs where actor_id in (select id from auth.users where email like '%@babarsheikhhardware.test');

alter table public.inventory_transactions enable trigger inventory_transactions_immutable;
alter table public.payments enable trigger payments_immutable;
alter table public.repair_status_history enable trigger repair_status_history_immutable;
alter table public.audit_logs enable trigger audit_logs_immutable;
alter table public.page_revisions enable trigger page_revisions_immutable;

-- If no real records exist yet, restart document numbering at 000001.
delete from public.number_sequences s
 where (s.prefix = 'ENQ' and not exists (select 1 from public.enquiries))
    or (s.prefix = 'QUO' and not exists (select 1 from public.quotations))
    or (s.prefix = 'INV' and not exists (select 1 from public.invoices where number is not null))
    or (s.prefix = 'RPR' and not exists (select 1 from public.repair_requests))
    or (s.prefix = 'PUR' and not exists (select 1 from public.purchases));
delete from public.rate_limits;

commit;

select json_build_object(
  'products', (select count(*) from public.products), 'categories', (select count(*) from public.categories),
  'enquiries', (select count(*) from public.enquiries), 'repairs', (select count(*) from public.repair_requests),
  'customers', (select count(*) from public.customers), 'ledger', (select count(*) from public.inventory_transactions),
  'triggers_enabled', (select bool_and(tgenabled = 'O') from pg_trigger where tgname like '%immutable')
) as after_cleanup;
