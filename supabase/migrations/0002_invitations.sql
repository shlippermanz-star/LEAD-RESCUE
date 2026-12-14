-- Team invitations: an owner/admin invites a teammate by email; they accept via a private link.
create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  email text not null check (length(email) between 3 and 200),
  role text not null default 'member' check (role in ('admin','member')),
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  invited_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);
create unique index if not exists invitations_open_email_idx on public.invitations(business_id, lower(email)) where accepted_at is null and revoked_at is null;
create index if not exists invitations_business_idx on public.invitations(business_id, created_at desc);

alter table public.invitations enable row level security;
drop policy if exists invitations_member_read on public.invitations;
create policy invitations_member_read on public.invitations for select to authenticated using (public.is_member(business_id));
-- Members can see invitations; creating/accepting/revoking happens server-side after explicit role checks.
grant select on public.invitations to authenticated;
