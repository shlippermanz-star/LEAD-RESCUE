import { NextResponse } from "next/server";
import { z } from "zod";
import { asService } from "@/lib/db/client";
import { recordInboundReply, tick } from "@/lib/agent/engine";
import { tokenFromAddress } from "@/lib/email/provider";
import { logEvent } from "@/lib/data/repo";
import { readBodyLimited, safeEqual } from "@/lib/security";
import { stripQuotedReply } from "@/lib/email/reply";

/**
 * Inbound email webhook (customer replies).
 * Expects a normalised JSON payload: { from, to, subject, text, messageId }.
 * Most inbound providers (Postmark, SendGrid Inbound Parse, Mailgun routes, Cloudflare Email Workers)
 * can forward to this shape with a tiny adapter. Authenticated with the x-inbound-secret header.
 */
const schema = z.object({
  from: z.string().max(400),
  to: z.union([z.string(), z.array(z.string())]),
  subject: z.string().max(500).optional().default(""),
  text: z.string().max(50_000),
  messageId: z.string().max(400),
});

export async function POST(req: Request) {
  if (!process.env.INBOUND_EMAIL_SECRET) return NextResponse.json({ error: "Inbound email not configured" }, { status: 503 });
  if (!safeEqual(req.headers.get("x-inbound-secret"), process.env.INBOUND_EMAIL_SECRET)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const raw = await readBodyLimited(req, 512_000);
  if (raw === null) return NextResponse.json({ error: "Payload too large" }, { status: 413 });
  let json: unknown = null;
  try { json = JSON.parse(raw); } catch { /* invalid JSON → 400 below */ }
  const parsed = schema.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  const p = parsed.data;
  const toList = Array.isArray(p.to) ? p.to : [p.to];
  const token = toList.map(tokenFromAddress).find(Boolean);
  if (!token) return NextResponse.json({ ok: true, ignored: "no reply token" });

  const result = await asService(async (db) => {
    const fresh = await db.query(`insert into processed_webhooks(id, source) values ($1, 'inbound_email') on conflict do nothing returning id`, [`email:${p.messageId}`]);
    if (!fresh.length) return { duplicate: true as const };
    const lead = (await db.query<{ id: string; email: string; business_id: string }>(`select id, email, business_id from leads where reply_token = $1`, [token]))[0];
    if (!lead) return { missing: true as const };
    const fromAddr = (p.from.match(/<([^>]+)>/)?.[1] ?? p.from).trim().toLowerCase();
    if (fromAddr !== lead.email.toLowerCase()) {
      await logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "security.sender_mismatch", status: "warning", title: "Ignored an email reply from an unexpected sender", detail: { from: fromAddr.slice(0, 200) } });
      return { mismatch: true as const };
    }
    return { lead };
  });
  if ("duplicate" in result) return NextResponse.json({ ok: true, duplicate: true });
  if (!("lead" in result) || !result.lead) return NextResponse.json({ ok: true, ignored: true });
  try {
    await recordInboundReply({ leadId: result.lead.id, body: stripQuotedReply(p.text), subject: p.subject, providerMessageId: p.messageId });
  } catch (err) {
    // Release the dedup marker so the provider's retry is processed instead of silently dropped.
    await asService((db) => db.query(`delete from processed_webhooks where id = $1`, [`email:${p.messageId}`])).catch(() => undefined);
    console.error("[inbound-email] failed to record reply", err);
    return NextResponse.json({ error: "Temporary failure" }, { status: 500 });
  }
  tick({ businessId: result.lead.business_id, limit: 5 }).catch(() => undefined);
  return NextResponse.json({ ok: true });
}
