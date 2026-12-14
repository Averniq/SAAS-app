-- Run on a disposable restored PostgreSQL database with psql -X -qAt
-- -v ON_ERROR_STOP=1. Output is JSON Lines of aggregate counts only.
begin isolation level repeatable read read only;
set local search_path = pg_catalog;
set local statement_timeout = '30s';
set local lock_timeout = '2s';
-- Fail instead of reporting a filtered, apparently clean result under RLS.
set local row_security = off;

with ledger as (
  select restaurant_id, order_id, sum(amount_cents) as paid_cents
  from public.payment_operations group by restaurant_id, order_id
), qr_lines as (
  select q.order_id, count(i.id) as lines, coalesce(sum(i.unit_price * i.quantity), 0) as amount
  from public.public_qr_order_operations q
  left join public.order_items i on (i.restaurant_id, i.order_id) = (q.restaurant_id, q.order_id)
  group by q.order_id
), order_checks as (
  select count(*) as orders_inspected,
    count(*) filter (where t.id is null) as invalid_order_table_venues,
    count(*) filter (where l.order_id is not null and l.paid_cents > round(o.total * 100)) as overpaid_orders,
    count(*) filter (where l.order_id is not null and
      (o.paid_at is not null) <> (o.total > 0 and l.paid_cents = round(o.total * 100))) as ledger_paid_marker_mismatches,
    count(*) filter (where l.order_id is null and o.paid_at is not null) as legacy_paid_markers_to_review,
    count(*) filter (where l.order_id is not null and o.status = 'cancelled') as cancelled_orders_with_ledger,
    count(*) filter (where q.order_id is not null and
      (q.lines = 0 or q.amount <> o.total or o.subtotal + o.tax <> o.total)) as canonical_qr_total_mismatches
  from public.orders o
  left join public.tables t on (t.restaurant_id,t.id) = (o.restaurant_id,o.table_id)
  left join ledger l on (l.restaurant_id,l.order_id) = (o.restaurant_id,o.id)
  left join qr_lines q on q.order_id = o.id
), payment_checks as (
  select count(*) as payments_inspected,
    count(*) filter (where o.id is null) as invalid_payment_order_venues,
    count(*) filter (where p.amount_cents <= 0 or
      p.result_snapshot->'amount_cents' is distinct from to_jsonb(p.amount_cents) or
      p.result_snapshot->'payment_id' is distinct from to_jsonb(p.id)) as invalid_payment_snapshots
  from public.payment_operations p
  left join public.orders o on (o.restaurant_id,o.id) = (p.restaurant_id,p.order_id)
), qr_operation_checks as (
  select count(*) filter (where o.id is null or o.table_id is distinct from q.table_id
    or q.result_snapshot->'id' is distinct from to_jsonb(q.order_id)) as invalid_qr_order_links
  from public.public_qr_order_operations q
  left join public.orders o on (o.restaurant_id,o.id) = (q.restaurant_id,q.order_id)
), item_checks as (
  select count(*) filter (where o.id is null or (i.menu_item_id is not null and m.id is null)) as invalid_line_venues,
    count(*) filter (where i.menu_item_id is null) as unlinked_menu_snapshots_to_review
  from public.order_items i
  left join public.orders o on (o.restaurant_id,o.id) = (i.restaurant_id,i.order_id)
  left join public.menu_items m on (m.restaurant_id,m.id) = (i.restaurant_id,i.menu_item_id)
), cancellation_checks as (
  select count(*) filter (where o.id is null or o.status <> 'cancelled' or
    a.prior_status not in ('new','preparing') or a.new_status <> 'cancelled') as invalid_cancellation_audits
  from public.order_cancellation_audit a
  left join public.orders o on (o.restaurant_id,o.id) = (a.restaurant_id,a.order_id)
), references_to_review as (
  select count(*) as duplicate_reference_groups_to_review
  from (
    select 1 from public.payment_operations
    where btrim(payment_reference) <> ''
    group by restaurant_id, payment_method, btrim(payment_reference) having count(*) > 1
  ) grouped
)
select to_jsonb(o) || to_jsonb(p) || to_jsonb(q) || to_jsonb(i) || to_jsonb(c) || to_jsonb(r) || jsonb_build_object(
  'canonical_violations', o.invalid_order_table_venues + o.overpaid_orders + o.ledger_paid_marker_mismatches +
    o.canonical_qr_total_mismatches + p.invalid_payment_order_venues + p.invalid_payment_snapshots +
    q.invalid_qr_order_links + i.invalid_line_venues + c.invalid_cancellation_audits
)
from order_checks o cross join payment_checks p cross join qr_operation_checks q cross join item_checks i
cross join cancellation_checks c cross join references_to_review r;

select to_regclass('public.kitchen_print_jobs') is not null
   and to_regclass('public.kitchen_print_attempts') is not null as printing_present \gset
\if :printing_present
select jsonb_build_object(
  'printing_inspected', true,
  'expired_print_leases', (select count(*) from public.kitchen_print_jobs
    where state in ('leased','dispatching') and lease_expires_at < transaction_timestamp()),
  'print_jobs_awaiting_attention', (select count(*) from public.kitchen_print_jobs where state in ('uncertain','failed')),
  'print_backlog_older_than_15_minutes', (select count(*) from public.kitchen_print_jobs
    where state in ('queued','retry_wait') and created_at < transaction_timestamp() - interval '15 minutes'),
  'duplicate_print_outcomes', (select count(*) from (
    select 1 from public.kitchen_print_attempts where detail ? 'outcome'
    group by restaurant_id, job_id, attempt_id having count(*) > 1
  ) grouped)
);
\else
select jsonb_build_object('printing_inspected', false);
\endif
rollback;
