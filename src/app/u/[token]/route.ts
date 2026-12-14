import { asService } from "@/lib/db/client";
import { optOutLead } from "@/lib/agent/engine";
import { verifyUnsubscribeToken } from "@/lib/email/unsubscribe";
import { rateLimit } from "@/lib/rate-limit";
import { requestIp } from "@/lib/security";

/**
 * Public unsubscribe endpoint linked from every customer email.
 * GET shows a confirm button (link scanners pre-fetch URLs, so GET must not change anything).
 * POST unsubscribes: from that button, or from mail apps' one-click unsubscribe (RFC 8058).
 */
type Ctx = { params: Promise<{ token: string }> };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function page(title: string, body: string, status = 200) {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#0b0d12;color:#e8eaf0;font:15px/1.6 system-ui,-apple-system,Segoe UI,sans-serif}
main{max-width:420px;margin:24px;padding:32px;border:1px solid #232733;border-radius:14px;background:#11141b}
h1{font-size:20px;margin:0 0 8px}p{color:#a3a9b8;margin:0 0 20px}button{font:inherit;cursor:pointer;border:0;border-radius:8px;padding:10px 18px;background:#e8eaf0;color:#0b0d12;font-weight:600}</style></head>
<body><main><h1>${esc(title)}</h1>${body}</main></body></html>`;
  return new Response(html, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer" } });
}

async function businessName(leadId: string): Promise<string | null> {
  const r = await asService((db) => db.query<{ name: string }>(`select b.name from leads l join businesses b on b.id = l.business_id where l.id = $1`, [leadId]));
  return r[0]?.name ?? null;
}

const invalid = () => page("Link not valid", "<p>This unsubscribe link isn't valid. To stop emails, simply reply STOP to any message.</p>", 404);

export async function GET(req: Request, { params }: Ctx) {
  if (!(await rateLimit(`unsub:${requestIp(req)}`, 60, 3600))) return page("Too many requests", "<p>Please try again later, or reply STOP to any email.</p>", 429);
  const leadId = verifyUnsubscribeToken((await params).token);
  const name = leadId && (await businessName(leadId));
  if (!leadId || !name) return invalid();
  return page(
    "Unsubscribe",
    `<p>Stop all emails from <strong>${esc(name)}</strong> about your request?</p><form method="post"><button type="submit">Unsubscribe</button></form>`,
  );
}

export async function POST(req: Request, { params }: Ctx) {
  if (!(await rateLimit(`unsub:${requestIp(req)}`, 60, 3600))) return page("Too many requests", "<p>Please try again later, or reply STOP to any email.</p>", 429);
  const leadId = verifyUnsubscribeToken((await params).token);
  const name = leadId && (await businessName(leadId));
  if (!leadId || !name) return invalid();
  await optOutLead(leadId, "unsubscribe_link"); // idempotent
  return page("You're unsubscribed", `<p>${esc(name)} won't email you about this request again. If that was a mistake, contact them directly.</p>`);
}
