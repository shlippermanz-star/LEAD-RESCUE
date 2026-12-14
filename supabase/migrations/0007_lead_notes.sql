-- Private team notes on a lead. Never sent to customers and never given to the AI.
create table if not exists public.lead_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists lead_notes_lead_idx on public.lead_notes(lead_id, created_at desc);

alter table public.lead_notes enable row level security;
drop policy if exists lead_notes_member_read on public.lead_notes;
create policy lead_notes_member_read on public.lead_notes for select to authenticated using (public.is_member(business_id));
-- Members add notes as themselves, only to leads of their own business.
drop policy if exists lead_notes_member_insert on public.lead_notes;
create policy lead_notes_member_insert on public.lead_notes for insert to authenticated
  with check (public.is_member(business_id) and author_id = auth.uid()
              and exists (select 1 from public.leads l where l.id = lead_id and l.business_id = lead_notes.business_id));
-- Authors can delete their own notes; owners/admins can delete any.
drop policy if exists lead_notes_delete on public.lead_notes;
create policy lead_notes_delete on public.lead_notes for delete to authenticated
  using (public.is_member(business_id) and (author_id = auth.uid() or public.is_admin(business_id)));
grant select, insert, delete on public.lead_notes to authenticated;
