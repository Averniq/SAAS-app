-- SEC-03: attributable cancellation with mandatory justification.
-- Append-only local review candidate; existing migrations and financial writers stay intact.
begin;
create table public.order_cancellation_audit (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id),
 order_id uuid not null unique,
 -- Retain the authenticated actor identifier even if the Auth account is later removed.
 actor_user_id uuid not null,
 reason text not null check(length(btrim(reason)) between 1 and 500),
 prior_status text not null check(prior_status in ('new','preparing')),
 new_status text not null default 'cancelled' check(new_status='cancelled'),
 created_at timestamptz not null,
 foreign key(restaurant_id,order_id) references public.orders(restaurant_id,id)
);
create index order_cancellation_audit_tenant_time on public.order_cancellation_audit(restaurant_id,created_at desc);
alter table public.order_cancellation_audit enable row level security;
revoke all on public.order_cancellation_audit from public,anon,authenticated,service_role;
grant select on public.order_cancellation_audit to authenticated;
create policy "active financial managers read cancellation audit" on public.order_cancellation_audit
 for select to authenticated using(public.has_restaurant_role(restaurant_id,array['owner','manager']));
create function public.reject_order_cancellation_audit_mutation()
returns trigger language plpgsql set search_path='' as $$
begin raise exception 'CANCELLATION_AUDIT_IMMUTABLE'; end $$;
revoke all on function public.reject_order_cancellation_audit_mutation() from public,anon,authenticated,service_role;
create trigger order_cancellation_audit_immutable before update or delete or truncate
 on public.order_cancellation_audit for each statement execute function public.reject_order_cancellation_audit_mutation();

-- A defaulted fourth argument preserves existing three-argument Kitchen progress calls.
-- Remove the old overload so three-argument cancellation cannot bypass mandatory reason.
drop function public.update_restaurant_order_status(uuid,uuid,text);
create function public.update_restaurant_order_status(
 p_restaurant_id uuid,p_order_id uuid,p_action text,p_cancellation_reason text default null
)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 target_role text;
 current_order public.orders;
 target_status text;
 cancellation_reason text;
 cancellation_time timestamptz;
begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 -- Match Staff Management serialization: a suspended/demoted actor cannot race
 -- a completed membership change with stale cancellation authority.
 if p_action='Cancelled' then
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_restaurant_id::text,4715));
 end if;
 select role into target_role from public.restaurant_staff
 where restaurant_id=p_restaurant_id and user_id=auth.uid() and is_active;
 if target_role is null then raise exception 'RESTAURANT_ACCESS_DENIED'; end if;
 select * into current_order from public.orders
 where id=p_order_id and restaurant_id=p_restaurant_id for update;
 if current_order.id is null then raise exception 'ORDER_NOT_FOUND'; end if;
 if p_action not in ('Preparing','Ready','Served','Cancelled') then raise exception 'INVALID_KITCHEN_ACTION'; end if;
 if p_action in ('Preparing','Ready','Served') and target_role not in ('owner','manager','staff','kitchen') then raise exception 'KITCHEN_ROLE_REQUIRED'; end if;
 if p_action='Cancelled' then
  if target_role not in ('owner','manager') then raise exception 'CANCELLATION_ROLE_REQUIRED'; end if;
  if current_order.paid_at is not null then raise exception 'PAID_ORDER_CANNOT_BE_CANCELLED'; end if;
  cancellation_reason:=btrim(p_cancellation_reason,E' \t\n\r\f'||chr(11)||U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
  if coalesce(cancellation_reason,'')='' then raise exception 'CANCELLATION_REASON_REQUIRED'; end if;
  if length(cancellation_reason)>500 then raise exception 'INVALID_CANCELLATION_REASON'; end if;
 end if;
 target_status:=case
  when current_order.status='new' and p_action='Preparing' then 'preparing'
  when current_order.status='preparing' and p_action='Ready' then 'ready'
  when current_order.status='ready' and p_action='Served' then 'completed'
  when current_order.status in ('new','preparing') and p_action='Cancelled' then 'cancelled'
  else null end;
 if target_status is null then raise exception 'INVALID_KITCHEN_TRANSITION'; end if;
 if target_status='cancelled' then
  cancellation_time:=clock_timestamp();
  insert into public.order_cancellation_audit(restaurant_id,order_id,actor_user_id,reason,prior_status,created_at)
  values(current_order.restaurant_id,current_order.id,auth.uid(),cancellation_reason,current_order.status,cancellation_time);
 end if;
 update public.orders set status=target_status,
 served_at=case when target_status='completed' then now() else served_at end,
 closed_at=case when target_status='cancelled' then cancellation_time else closed_at end,
 updated_at=now() where id=current_order.id returning * into current_order;
 return jsonb_build_object('id',current_order.id,'restaurant_id',current_order.restaurant_id,'status',current_order.status,
 'served_at',current_order.served_at,'closed_at',current_order.closed_at,'updated_at',current_order.updated_at);
end $$;
revoke all on function public.update_restaurant_order_status(uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.update_restaurant_order_status(uuid,uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
