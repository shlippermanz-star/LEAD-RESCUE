import { asService } from "@/lib/db/client";
import { buildIcs } from "@/lib/ics";
import { rateLimit } from "@/lib/rate-limit";
import { requestIp } from "@/lib/security";

export const dynamic = "force-dynamic";

/** Private iCalendar feed: /api/calendar/<secret>.ics. Customer contact details are deliberately left out. */
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!/^[a-f0-9]{64}$/.test(token)) return new Response("Not found", { status: 404 });
  if (!(await rateLimit(`ics:${requestIp(req)}`, 120, 3600))) return new Response("Too many requests", { status: 429 });
  const data = await asService(async (db) => {
    const b = (await db.query<{ id: string; name: string }>(`select id, name from businesses where calendar_token = $1`, [token]))[0];
    if (!b) return null;
    const appts = await db.query<{ id: string; starts_at: Date; ends_at: Date; status: string; title: string; created_at: Date }>(
      `select id, starts_at, ends_at, status, title, created_at from appointments where business_id = $1 and starts_at > now() - interval '60 days' order by starts_at limit 1000`,
      [b.id],
    );
    return { b, appts };
  });
  if (!data) return new Response("Not found", { status: 404 });
  const ics = buildIcs(`${data.b.name} (LeadRescue)`, data.appts.map((a) => ({
    uid: a.id,
    start: new Date(a.starts_at),
    end: new Date(a.ends_at),
    title: a.status === "held" ? `HOLD (not confirmed): ${a.title}` : a.title,
    description: a.status === "held" ? "Held by the LeadRescue agent. Confirm it in LeadRescue before treating it as booked." : "Booked in LeadRescue.",
    status: a.status === "cancelled" ? "CANCELLED" : a.status === "held" ? "TENTATIVE" : "CONFIRMED",
    updated: new Date(a.created_at),
  })));
  return new Response(ics, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" } });
}
