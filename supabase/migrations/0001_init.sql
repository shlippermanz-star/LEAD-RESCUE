-- LeadRescue initial schema
-- Runs unchanged on Supabase (production) and on the embedded local Postgres (PGlite).
-- Every tenant table carries business_id and is protected by Row Level Security.

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  slug text not null unique,
  name text not null,
  industry text not null default 'other',
  description text not null default '',
  services jsonb not null default '[]'::jsonb,
  service_areas jsonb not null default '[]'::jsonb,
  hours jsonb not null default '{}'::jsonb,
  phone text not null default '',
  email text not null default '',
  website text not null default '',
  pricing_notes text not null default '',
  policies text not null default '',
  booking_prefs jsonb not null default '{"slotMinutes":60,"leadTimeHours":4,"daysAhead":10,"emergencyService":false}'::jsonb,
  timezone text not null default 'America/Toronto',
  avg_job_value_cents integer not null default 45000,
  is_demo boolean not null default false,
  onboarded boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.memberships (
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role in ('owner','admin','member')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index if not exists memberships_user_idx on public.memberships(user_id);

create table if not exists public.agent_settings (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  personality text not null default 'Warm, knowledgeable and straight to the point. Sounds like a helpful office manager who knows the trade.',
  tone text not null default 'friendly' check (tone in ('friendly','professional','concise')),
  signature text not null default '',
  templates jsonb not null default '{}'::jsonb,
  followup_delays_hours jsonb not null default '[24,72,168]'::jsonb,
  max_followups integer not null default 3 check (max_followups between 0 and 10),
  custom_instructions text not null default '',
  approval_required jsonb not null default '["initial_reply","followup","reply","booking"]'::jsonb,
  auto_send_enabled boolean not null default false,
  auto_send_authorized_at timestamptz,
  auto_send_authorized_by uuid,
  agent_paused boolean not null default false,
  emergency_stop boolean not null default false,
  model text,
  updated_at timestamptz not null default now()
);

create table if not exists public.leads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  name text not null,
  email text not null default '',
  phone text not null default '',
  inquiry text not null default '',
  service_requested text not null default '',
  source text not null default 'website',
  status text not null default 'new' check (status in ('new','contacted','awaiting_response','qualified','appointment_booked','won','lost')),
  ai_summary text not null default '',
  priority_score integer not null default 50 check (priority_score between 0 and 100),
  urgency text not null default 'normal' check (urgency in ('low','normal','high','emergency')),
  intent text not null default '',
  estimated_value_cents integer not null default 0,
  won_value_cents integer,
  next_action text not null default '',
  next_action_at timestamptz,
  opted_out boolean not null default false,
  opted_out_at timestamptz,
  needs_human boolean not null default false,
  human_reason text not null default '',
  injection_flag boolean not null default false,
  followup_count integer not null default 0,
  first_response_at timestamptz,
  last_outbound_at timestamptz,
  last_inbound_at timestamptz,
  recovered boolean not null default false,
  lost_reason text not null default '',
  reply_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists leads_business_idx on public.leads(business_id, created_at desc);
create index if not exists leads_status_idx on public.leads(business_id, status);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  direction text not null check (direction in ('inbound','outbound')),
  channel text not null default 'email' check (channel in ('email','sms','note')),
  kind text not null default 'reply' check (kind in ('customer','initial','followup','reply','booking','confirmation','manual')),
  status text not null check (status in ('received','pending_approval','approved','sent','simulated','failed','rejected','blocked')),
  subject text not null default '',
  body text not null,
  ai_generated boolean not null default false,
  ai_mode text not null default '' ,
  guardrail_flags jsonb not null default '[]'::jsonb,
  meta jsonb not null default '{}'::jsonb,
  provider_message_id text,
  error text,
  approved_by uuid,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists messages_lead_idx on public.messages(lead_id, created_at);
create index if not exists messages_status_idx on public.messages(business_id, status);

create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'held' check (status in ('held','confirmed','cancelled','completed')),
  title text not null default '',
  notes text not null default '',
  created_by text not null default 'user' check (created_by in ('agent','user')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists appointments_business_idx on public.appointments(business_id, starts_at);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  run_at timestamptz not null default now(),
  status text not null default 'queued' check (status in ('queued','running','succeeded','failed','cancelled')),
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  last_error text,
  idempotency_key text not null unique,
  locked_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists jobs_due_idx on public.jobs(status, run_at);
create index if not exists jobs_business_idx on public.jobs(business_id, created_at desc);

create table if not exists public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  business_id uuid not null references public.businesses(id) on delete cascade,
  attempt integer not null,
  ok boolean not null,
  error text,
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.agent_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete cascade,
  type text not null,
  status text not null default 'info' check (status in ('info','success','warning','error','action_required')),
  title text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists agent_events_business_idx on public.agent_events(business_id, created_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references public.businesses(id) on delete cascade,
  actor_id uuid,
  actor_type text not null default 'user' check (actor_type in ('user','agent','system','customer')),
  action text not null,
  entity_type text not null default '',
  entity_id text not null default '',
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists audit_business_idx on public.audit_logs(business_id, created_at desc);

create table if not exists public.subscriptions (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  plan text not null default 'trial' check (plan in ('trial','starter','professional','business')),
  status text not null default 'trialing',
  stripe_customer_id text,
  stripe_subscription_id text,
  current_period_end timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  count integer not null
);

create table if not exists public.processed_webhooks (
  id text primary key,
  source text not null,
  created_at timestamptz not null default now()
);

-- ---------- Row Level Security ----------
create or replace function public.is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.business_id = b and m.user_id = auth.uid());
$$;

alter table public.businesses enable row level security;
alter table public.memberships enable row level security;
alter table public.agent_settings enable row level security;
alter table public.leads enable row level security;
alter table public.messages enable row level security;
alter table public.appointments enable row level security;
alter table public.jobs enable row level security;
alter table public.job_runs enable row level security;
alter table public.agent_events enable row level security;
alter table public.audit_logs enable row level security;
alter table public.subscriptions enable row level security;
alter table public.rate_limits enable row level security;       -- no policies: server only
alter table public.processed_webhooks enable row level security; -- no policies: server only

drop policy if exists businesses_select on public.businesses;
create policy businesses_select on public.businesses for select to authenticated using (public.is_member(id));
drop policy if exists businesses_update on public.businesses;
create policy businesses_update on public.businesses for update to authenticated using (public.is_member(id)) with check (public.is_member(id));

drop policy if exists memberships_select on public.memberships;
create policy memberships_select on public.memberships for select to authenticated using (user_id = auth.uid() or public.is_member(business_id));

do $$
declare t text;
begin
  foreach t in array array['agent_settings','leads','messages','appointments'] loop
    execute format('drop policy if exists %1$s_member_all on public.%1$s', t);
    execute format('create policy %1$s_member_all on public.%1$s for all to authenticated using (public.is_member(business_id)) with check (public.is_member(business_id))', t);
  end loop;
  foreach t in array array['jobs','job_runs','agent_events','subscriptions'] loop
    execute format('drop policy if exists %1$s_member_read on public.%1$s', t);
    execute format('create policy %1$s_member_read on public.%1$s for select to authenticated using (public.is_member(business_id))', t);
  end loop;
end $$;

drop policy if exists audit_member_read on public.audit_logs;
create policy audit_member_read on public.audit_logs for select to authenticated using (public.is_member(business_id));
drop policy if exists audit_member_insert on public.audit_logs;
create policy audit_member_insert on public.audit_logs for insert to authenticated with check (public.is_member(business_id) and actor_id = auth.uid());

grant usage on schema public to authenticated;
grant select, update on public.businesses to authenticated;
grant select on public.memberships to authenticated;
grant select, insert, update, delete on public.agent_settings, public.leads, public.messages, public.appointments to authenticated;
grant select on public.jobs, public.job_runs, public.agent_events, public.subscriptions to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant execute on function public.is_member(uuid) to authenticated;
