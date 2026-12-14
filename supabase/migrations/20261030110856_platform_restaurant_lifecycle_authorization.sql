-- SEC-01: platform lifecycle is a database boundary, including direct Data API PATCH.
-- Append-only local review candidate. No existing migration is rewritten.
begin;

create table public.restaurant_lifecycle_audit (
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id),
 actor_user_id uuid references auth.users(id),
 actor_kind text not null check (actor_kind in ('platform_admin','restaurant_onboarding','database_operator')),
 reason text not null check (length(btrim(reason)) between 1 and 1000),
 before_state jsonb not null,
 after_state jsonb not null,
 created_at timestamptz not null default clock_timestamp()
);
create index restaurant_lifecycle_audit_tenant_time on public.restaurant_lifecycle_audit(restaurant_id,created_at desc);
alter table public.restaurant_lifecycle_audit enable row level security;
revoke all on public.restaurant_lifecycle_audit from public,anon,authenticated,service_role;
grant select on public.restaurant_lifecycle_audit to authenticated;
create policy "platform admins read restaurant lifecycle audit" on public.restaurant_lifecycle_audit
 for select to authenticated using ((select public.is_platform_admin()));

create or replace function public.guard_restaurant_platform_lifecycle()
returns trigger language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 kind text;
 reason text;
begin
 if new.status is not distinct from old.status and new.is_active is not distinct from old.is_active then
  return new;
 end if;
 if actor is not null and public.is_platform_admin() then
  kind := 'platform_admin';
  reason := coalesce(nullif(pg_catalog.current_setting('aveniq.lifecycle_reason',true),''),'Direct platform lifecycle update');
 elsif actor is not null
   and old.status='onboarding' and new.status='active'
   and old.is_active and new.is_active
   and public.has_restaurant_role(old.id,array['owner','manager']) then
  -- Preserve the existing onboarding completion API. An owner cannot put an
  -- active/suspended/inactive tenant back into onboarding to use this path.
  kind := 'restaurant_onboarding';
  reason := 'Restaurant onboarding completed';
 elsif actor is null and session_user in ('postgres','supabase_admin')
   and pg_catalog.current_setting('role',true) not in ('authenticated','anon','service_role') then
  -- SQL maintenance is outside the Data API. Never trust current_user here:
  -- this trigger runs as its owner. SET ROLE authenticated is still denied.
  kind := 'database_operator';
  reason := 'Privileged database maintenance';
 else
  raise exception using errcode='42501',message='PLATFORM_RESTAURANT_LIFECYCLE_REQUIRED';
 end if;
 insert into public.restaurant_lifecycle_audit(restaurant_id,actor_user_id,actor_kind,reason,before_state,after_state)
 values(old.id,actor,kind,reason,
  pg_catalog.jsonb_build_object('status',old.status,'is_active',old.is_active,'is_open',old.is_open),
  pg_catalog.jsonb_build_object('status',new.status,'is_active',new.is_active,'is_open',new.is_open));
 return new;
end $$;
revoke all on function public.guard_restaurant_platform_lifecycle() from public,anon,authenticated,service_role;
create trigger restaurant_platform_lifecycle_guard
 before update on public.restaurants for each row
 execute function public.guard_restaurant_platform_lifecycle();

-- RLS continues to enforce tenant-scoped management. The trigger above adds the
-- column/state boundary that RLS alone cannot express, including for PATCH.
-- This invoker RPC needs the caller's existing restaurant UPDATE policy and
-- requires an explicit reason for the supported administrative workflow.
create or replace function public.set_platform_restaurant_lifecycle(p_restaurant_id uuid,p_status text,p_reason text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 target public.restaurants;
 normalized_reason text:=btrim(p_reason,E' \t\n\r\f'||chr(11)||U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF');
begin
 if auth.uid() is null or not public.is_platform_admin() then
  raise exception using errcode='42501',message='PLATFORM_ADMIN_REQUIRED';
 end if;
 if p_status is null or p_status not in ('active','suspended','inactive') then
  raise exception 'INVALID_RESTAURANT_LIFECYCLE_STATUS';
 end if;
 if normalized_reason is null or length(normalized_reason) not between 1 and 1000 then
  raise exception 'RESTAURANT_LIFECYCLE_REASON_REQUIRED';
 end if;
 perform pg_catalog.set_config('aveniq.lifecycle_reason',normalized_reason,true);
 update public.restaurants
 set status=p_status,is_active=(p_status='active'),
  is_open=case when p_status='active' then is_open else false end,
  updated_at=clock_timestamp()
 where id=p_restaurant_id returning * into target;
 if target.id is null then raise exception 'RESTAURANT_NOT_FOUND'; end if;
 return to_jsonb(target);
end $$;
revoke all on function public.set_platform_restaurant_lifecycle(uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.set_platform_restaurant_lifecycle(uuid,text,text) to authenticated;
notify pgrst,'reload schema';
commit;
