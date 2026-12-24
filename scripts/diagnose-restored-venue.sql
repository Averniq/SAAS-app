-- Offline incident triage on an explicitly authorized restored database.
-- psql -X -qAt -v venue_id=<approved-uuid> -f scripts/diagnose-restored-venue.sql
\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
set local search_path = pg_catalog;
set local statement_timeout = '15s';
set local lock_timeout = '2s';
-- The restore operator must have full visibility of the selected venue.
-- Fail on a policy-filtered read instead of returning a misleading zero.
set local row_security = off;

with venue as (
  select id, is_open, is_active, status from public.restaurants where id = :'venue_id'::uuid
), recent_orders as (
  select o.id, o.total, o.paid_at from public.orders o join venue v on v.id = o.restaurant_id
  where o.created_at >= transaction_timestamp() - interval '24 hours'
), balances as (
  select o.id, o.total, o.paid_at, count(p.id) as payments, sum(p.amount_cents) as cents
  from recent_orders o left join public.payment_operations p
    on p.restaurant_id = :'venue_id'::uuid and p.order_id = o.id
  group by o.id, o.total, o.paid_at
)
select jsonb_build_object(
  'venue_found', exists (select 1 from venue),
  'lifecycle', (select status from venue),
  'ordering_open', (select is_open and is_active and status = 'active' from venue),
  'active_staff', (select count(*) from public.restaurant_staff s join venue v on v.id = s.restaurant_id where s.is_active),
  'active_tables', (select count(*) from public.tables t join venue v on v.id = t.restaurant_id where t.is_active),
  'active_tables_without_current_qr', (
    select count(*) from public.tables t join venue v on v.id = t.restaurant_id
    where t.is_active and not exists (
      select 1 from public.public_order_tokens q where q.restaurant_id = t.restaurant_id
      and q.table_id = t.id and q.revoked_at is null and (q.expires_at is null or q.expires_at > transaction_timestamp()))),
  'kitchen_new_or_preparing', (select count(*) from public.orders o join venue v on v.id = o.restaurant_id where o.status in ('new','preparing')),
  'orders_created_last_24h', (select count(*) from recent_orders),
  'recent_ledger_mismatches', (select count(*) from balances where payments > 0 and
      (cents > round(total * 100) or (paid_at is not null) <> (total > 0 and cents = round(total * 100)))),
  'recent_paid_without_ledger_to_review', (select count(*) from balances where payments = 0 and paid_at is not null)
);

select to_regclass('public.kitchen_print_jobs') is not null as printing_present \gset
\if :printing_present
select jsonb_build_object('printing_inspected', true,
  'queued', count(*) filter (where state in ('queued','retry_wait')),
  'failed', count(*) filter (where state = 'failed'),
  'uncertain', count(*) filter (where state = 'uncertain'),
  'expired_leases', count(*) filter (where state in ('leased','dispatching') and lease_expires_at < transaction_timestamp()))
from public.kitchen_print_jobs where restaurant_id = :'venue_id'::uuid;
\else
select jsonb_build_object('printing_inspected', false);
\endif
rollback;
