-- Same-actor read-only recovery after a committed acceptance response is lost.
-- Existing tenant lock, email, expiry, inviter authority and active membership checks remain.
begin;
create or replace function public.accept_restaurant_invite(p_token uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.restaurant_invites; member public.restaurant_staff; account_email text; tenant uuid; restaurant public.restaurants;
begin
 if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
 -- Identify tenant first; do not lock invite ahead of the shared tenant lock.
 select restaurant_id into tenant from public.restaurant_invites where token=p_token;
 if tenant is null then raise exception 'INVITE_NOT_FOUND'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(tenant::text,4715));
 select * into v from public.restaurant_invites where token=p_token for update;
 if v.id is null or v.status not in ('pending','accepted') then raise exception 'INVITE_NOT_FOUND'; end if;
 -- Accepted tokens are recovery receipts only for the original actor.
 if v.status='accepted' and v.accepted_by is distinct from auth.uid() then raise exception 'INVITE_NOT_FOUND'; end if;
 if v.role is null or v.role not in ('manager','staff','kitchen','cashier') then raise exception 'INVALID_STAFF_ROLE'; end if;
 if v.expires_at<=clock_timestamp() then raise exception 'INVITE_EXPIRED'; end if;
 -- A suspended/demoted inviter cannot leave outstanding authority behind.
 if not exists(select 1 from public.platform_admins where user_id=v.invited_by) and not exists(select 1 from public.restaurant_staff where restaurant_id=tenant and user_id=v.invited_by and is_active and (role='owner' or (role='manager' and v.role<>'owner'))) then raise exception 'INVITE_AUTHORITY_REVOKED'; end if;
 select lower(email) into account_email from auth.users where id=auth.uid() and email_confirmed_at is not null;
 if account_email is null or lower(v.email)<>account_email then raise exception 'INVITE_EMAIL_MISMATCH'; end if;
 select * into member from public.restaurant_staff where restaurant_id=tenant and user_id=auth.uid() for update;
 if member.id is not null and not member.is_active then raise exception 'STAFF_ACCESS_DISABLED'; end if;
 -- A receipt must never recreate a removed membership.
 if v.status='accepted' and member.id is null then raise exception 'INVITE_NOT_FOUND'; end if;
 if member.id is null then
  insert into public.restaurant_staff(restaurant_id,user_id,role,display_name) values(tenant,auth.uid(),v.role,v.display_name) returning * into member;
 end if;
 -- Existing memberships are never overwritten or reactivated, even by legacy owner invites.
 if v.status='pending' then
 update public.restaurant_invites set status='accepted',accepted_by=auth.uid(),accepted_at=clock_timestamp() where id=v.id;
 insert into public.staff_management_audit(restaurant_id,actor_user_id,membership_id,invite_id,action,after_state)
 values(tenant,auth.uid(),member.id,v.id,'invitation_accepted',jsonb_build_object('role',member.role,'is_active',member.is_active));
 end if;
 select * into restaurant from public.restaurants where id=tenant;
 return jsonb_build_object('restaurant_id',tenant,'restaurant_slug',restaurant.slug,'restaurant_name',restaurant.name,'role',member.role);
end $$;
revoke all on function public.accept_restaurant_invite(uuid) from public, anon;
grant execute on function public.accept_restaurant_invite(uuid) to authenticated;
commit;
