-- Team permissions: only owners/admins may change the business profile (defence in depth:
-- the app checks roles too). Members can still read it and work leads.
create or replace function public.is_admin(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.business_id = b and m.user_id = auth.uid() and m.role in ('owner','admin'));
$$;
grant execute on function public.is_admin(uuid) to authenticated;

drop policy if exists businesses_update on public.businesses;
create policy businesses_update on public.businesses for update to authenticated using (public.is_admin(id)) with check (public.is_admin(id));
