import type { Db } from "../db/client";

export interface Metrics {
  totalLeads: number;
  newThisWeek: number;
  newPrevWeek: number;
  contacted: number;
  awaiting: number;
  appointmentsBooked: number;
  won: number;
  conversionRate: number; // won / total (0-1)
  avgResponseMinutes: number | null;
  followupsCompleted: number;
  recovered: number;
  estimatedPipelineCents: number; // open, qualified/booked leads × configured avg job value
  confirmedRevenueCents: number; // sum of won_value_cents entered by the business
  recoveredRevenueCents: number; // confirmed revenue from leads recovered by follow-ups
  pendingApprovals: number;
  needsHuman: number;
  byStatus: Record<string, number>;
  bySource: { source: string; count: number }[];
  daily: { day: string; leads: number; won: number }[];
}

/** Every metric is computed from real rows; nothing is hard-coded. Runs under the caller's RLS context. */
export async function getMetrics(db: Db, businessId: string, days = 30): Promise<Metrics> {
  const [a] = await db.query<Record<string, number | null>>(
    `select
       count(*)::int as total,
       count(*) filter (where created_at > now() - interval '7 days')::int as new_week,
       count(*) filter (where created_at <= now() - interval '7 days' and created_at > now() - interval '14 days')::int as new_prev,
       count(*) filter (where first_response_at is not null)::int as contacted,
       count(*) filter (where status = 'awaiting_response')::int as awaiting,
       count(*) filter (where status = 'won')::int as won,
       count(*) filter (where recovered)::int as recovered,
       count(*) filter (where needs_human and status not in ('won','lost'))::int as needs_human,
       (avg(extract(epoch from (first_response_at - created_at))) filter (where first_response_at is not null) / 60)::float as avg_resp,
       coalesce(sum(estimated_value_cents) filter (where status in ('qualified','appointment_booked')), 0)::bigint::float as pipeline,
       coalesce(sum(won_value_cents) filter (where status = 'won'), 0)::bigint::float as confirmed,
       coalesce(sum(won_value_cents) filter (where status = 'won' and recovered), 0)::bigint::float as recovered_rev
     from leads where business_id = $1`,
    [businessId],
  );
  const [m] = await db.query<{ followups: number; pending: number }>(
    `select count(*) filter (where kind = 'followup' and status in ('sent','simulated'))::int as followups,
            count(*) filter (where status = 'pending_approval')::int as pending
     from messages where business_id = $1`,
    [businessId],
  );
  const [ap] = await db.query<{ n: number }>(`select count(*)::int as n from appointments where business_id = $1 and status in ('confirmed','completed')`, [businessId]);
  const statusRows = await db.query<{ status: string; n: number }>(`select status, count(*)::int as n from leads where business_id = $1 group by status`, [businessId]);
  const sourceRows = await db.query<{ source: string; count: number }>(`select source, count(*)::int as count from leads where business_id = $1 group by source order by count desc`, [businessId]);
  const daily = await db.query<{ day: string; leads: number; won: number }>(
    `select to_char(d, 'YYYY-MM-DD') as day,
       (select count(*)::int from leads l where l.business_id = $1 and l.created_at >= d and l.created_at < d + interval '1 day') as leads,
       (select count(*)::int from leads l where l.business_id = $1 and l.status = 'won' and l.created_at >= d and l.created_at < d + interval '1 day') as won
     from generate_series(date_trunc('day', now()) - ($2 || ' days')::interval, date_trunc('day', now()), interval '1 day') d order by d`,
    [businessId, String(days - 1)],
  );
  const total = Number(a.total ?? 0);
  return {
    totalLeads: total,
    newThisWeek: Number(a.new_week),
    newPrevWeek: Number(a.new_prev),
    contacted: Number(a.contacted),
    awaiting: Number(a.awaiting),
    appointmentsBooked: ap.n,
    won: Number(a.won),
    conversionRate: total ? Number(a.won) / total : 0,
    avgResponseMinutes: a.avg_resp === null ? null : Number(a.avg_resp),
    followupsCompleted: m.followups,
    recovered: Number(a.recovered),
    estimatedPipelineCents: Number(a.pipeline),
    confirmedRevenueCents: Number(a.confirmed),
    recoveredRevenueCents: Number(a.recovered_rev),
    pendingApprovals: m.pending,
    needsHuman: Number(a.needs_human),
    byStatus: Object.fromEntries(statusRows.map((r) => [r.status, r.n])),
    bySource: sourceRows,
    daily,
  };
}
