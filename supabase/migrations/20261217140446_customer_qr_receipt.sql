-- The table QR alone must never grant access to another guest's settlement.
create function public.get_public_qr_receipt(p_token text, p_order_id uuid, p_request_key uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  snapshot jsonb;
  amount bigint;
  paid bigint;
  settled_at timestamptz;
begin
  -- Reuse the canonical active venue, table, expiry and token checks.
  snapshot := public.get_public_qr_order_status(p_token,p_order_id);
  select round(o.total*100)::bigint, coalesce(sum(p.amount_cents),0)::bigint, max(p.recorded_at)
    into amount, paid, settled_at
    from public.public_qr_order_operations q
    join public.orders o on o.id=q.order_id and o.restaurant_id=q.restaurant_id and o.table_id=q.table_id
    join public.public_order_tokens t on t.id=q.token_id and t.token_hash=encode(extensions.digest(p_token,'sha256'),'hex')
    left join public.payment_operations p on p.restaurant_id=o.restaurant_id and p.order_id=o.id
    where q.order_id=p_order_id and q.idempotency_key=p_request_key
    group by o.id;
  if not found then raise exception 'PUBLIC_ORDER_NOT_FOUND'; end if;
  if amount < 0 or paid < 0 or paid > amount then raise exception 'INVALID_ORDER_BALANCE'; end if;
  return snapshot || jsonb_build_object(
    'total_cents',amount,'paid_cents',paid,
    'settled_at',case when paid=amount and amount>0 then settled_at end);
end $$;
revoke all on function public.get_public_qr_receipt(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.get_public_qr_receipt(text,uuid,uuid) to anon,authenticated;
