-- Per-lead lookups that would otherwise scan whole tables as a business grows:
-- cancelling a lead's queued jobs, the lead timeline, a lead's appointments,
-- duplicate-submission checks and housekeeping of old job runs.
create index if not exists jobs_lead_status_idx on public.jobs(lead_id, status) where lead_id is not null;
create index if not exists agent_events_lead_idx on public.agent_events(lead_id, created_at desc) where lead_id is not null;
create index if not exists appointments_lead_idx on public.appointments(lead_id) where lead_id is not null;
create index if not exists leads_business_email_idx on public.leads(business_id, email, created_at desc);
create index if not exists job_runs_job_idx on public.job_runs(job_id);
create index if not exists job_runs_created_idx on public.job_runs(created_at);
