import { currentBusinessId, getCurrentUser } from "@/lib/auth";
import { asUser } from "@/lib/db/client";
import { toCsv } from "@/lib/csv";
import { STATUS_LABEL, type LeadStatus } from "@/lib/types";
import { rateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/** CSV export of the signed-in user's leads. Runs as the user, so RLS limits it to their business. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!(await rateLimit(`export:${user.id}`, 20, 3600))) return new Response("Too many exports, try again later", { status: 429 });
  const businessId = await currentBusinessId(user.id);
  if (!businessId) return new Response("No workspace", { status: 404 });
  const rows = await asUser(user.id, (db) =>
    db.query<Record<string, unknown> & { status: LeadStatus }>(
      `select created_at, name, email, phone, service_requested, status, urgency, priority_score, source, estimated_value_cents, won_value_cents, followup_count, recovered, opted_out, ai_summary, next_action, inquiry
       from leads where business_id = $1 order by created_at desc limit 10000`,
      [businessId],
    ),
  );
  const csv = toCsv(
    ["Received", "Name", "Email", "Phone", "Service", "Status", "Urgency", "Priority", "Source", "Estimated value", "Won value", "Follow-ups sent", "Recovered", "Opted out", "AI summary", "Next action", "Inquiry"],
    rows.map((r) => [
      r.created_at, r.name, r.email, r.phone, r.service_requested, STATUS_LABEL[r.status], r.urgency, r.priority_score, r.source,
      r.estimated_value_cents ? Number(r.estimated_value_cents) / 100 : "", r.won_value_cents ? Number(r.won_value_cents) / 100 : "",
      r.followup_count, r.recovered ? "yes" : "no", r.opted_out ? "yes" : "no", r.ai_summary, r.next_action, r.inquiry,
    ]),
  );
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leadrescue-leads-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
