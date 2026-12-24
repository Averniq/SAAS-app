-- Additive, read-only summary of the canonical ledger. The history RPC remains
-- independently capped; neither its ACLs nor any payment writer is changed.
begin;

create function public.get_authoritative_order_payment_summaries(
  p_restaurant_id uuid,
  p_order_ids uuid[]
)
returns jsonb
language plpgsql stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_restaurant_id is null then raise exception 'INVALID_RESTAURANT_ID'; end if;
  -- Staff Management replaces this shared helper with active-membership checks.
  -- IS NOT TRUE also denies NULL, with no platform-admin or owner-id bypass.
  if public.has_restaurant_role(p_restaurant_id, array['owner','manager','cashier']) is not true then
    raise exception 'FINANCIAL_READ_ACCESS_DENIED';
  end if;
  if p_order_ids is null or pg_catalog.cardinality(p_order_ids) not between 1 and 100
     or pg_catalog.array_ndims(p_order_ids) <> 1
     or exists(select 1 from pg_catalog.unnest(p_order_ids) as requested(id) where id is null)
     or (select count(distinct id) from pg_catalog.unnest(p_order_ids) as requested(id)) <> pg_catalog.cardinality(p_order_ids) then
    raise exception 'INVALID_ORDER_IDS';
  end if;
  if (select count(*) from public.orders o where o.restaurant_id = p_restaurant_id and o.id = any(p_order_ids))
     <> pg_catalog.cardinality(p_order_ids) then
    -- Do not reveal whether a rejected UUID exists in another tenant.
    raise exception 'ORDER_RESTAURANT_MISMATCH';
  end if;

  -- STABLE keeps validation and aggregation in the calling statement snapshot.
  -- No ledger rows leave the database and there is no operation-count cap.
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'restaurant_id',p_restaurant_id, 'order_id',s.id,
    'total_cents',s.total_cents, 'paid_cents',s.paid_cents,
    'remaining_cents',s.total_cents-s.paid_cents,
    'payment_status',case when s.total_cents>0 and s.paid_cents=s.total_cents then 'paid'
                          when s.paid_cents>0 then 'partial' else 'unpaid' end,
    'operation_count',s.operation_count
  ) order by s.id) into v_result
  from (
    select o.id, pg_catalog.round(o.total*100)::bigint as total_cents,
           coalesce(sum(po.amount_cents),0)::bigint as paid_cents,
           count(po.id) as operation_count
    from public.orders o
    left join public.payment_operations po
      on po.restaurant_id=o.restaurant_id and po.order_id=o.id
    where o.restaurant_id=p_restaurant_id and o.id=any(p_order_ids)
    group by o.id
  ) s;
  if exists(select 1 from pg_catalog.jsonb_array_elements(v_result) as summary(value)
            where (value->>'total_cents')::bigint<0
               or (value->>'paid_cents')::bigint<0
               or (value->>'remaining_cents')::bigint<0) then
    raise exception 'INVALID_PAYMENT_LEDGER';
  end if;
  return v_result;
end;
$$;

revoke all on function public.get_authoritative_order_payment_summaries(uuid,uuid[]) from public,anon,authenticated,service_role;
grant execute on function public.get_authoritative_order_payment_summaries(uuid,uuid[]) to authenticated;

commit;
notify pgrst,'reload schema';
