-- Private calendar subscription feed (iCalendar) so owners can see LeadRescue appointments in
-- Google Calendar, Apple Calendar or Outlook. The token is a secret; regenerating it revokes old links.
alter table public.businesses add column if not exists calendar_token text not null default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''));
create unique index if not exists businesses_calendar_token_idx on public.businesses(calendar_token);
