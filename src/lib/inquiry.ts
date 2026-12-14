import { z } from "zod";
import { asService } from "./db/client";
import { ingestLead, tick } from "./agent/engine";
import { rateLimit } from "./rate-limit";

export const inquirySchema = z.object({
  name: z.string().trim().min(1, "Please enter your name").max(120),
  email: z.string().trim().email("Please enter a valid email").max(200),
  phone: z.string().trim().max(40).optional().default(""),
  message: z.string().trim().min(5, "Please describe what you need").max(5000),
  service: z.string().trim().max(120).optional().default(""),
  website_url: z.string().max(0, "spam").optional().default(""), // honeypot: must stay empty
});

export type InquiryResult = { ok: true } | { ok: false; error: string; status: number };

/** Shared by the hosted form and the JSON API. Customer text is untrusted and handled as data. */
export async function submitPublicInquiry(slug: string, raw: unknown, ip: string, source = "website"): Promise<InquiryResult> {
  if (!(await rateLimit(`inquiry:${ip}`, 8, 3600))) return { ok: false, error: "Too many submissions. Please call us instead.", status: 429 };
  // Honeypot: bots fill the hidden field. Pretend success so they learn nothing, but store nothing.
  if (raw && typeof raw === "object" && String((raw as Record<string, unknown>).website_url ?? "").length > 0) return { ok: true };
  const parsed = inquirySchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message, status: 400 };
  const biz = await asService(async (db) => (await db.query<{ id: string; is_demo: boolean }>(`select id, is_demo from businesses where slug = $1`, [slug.slice(0, 60)]))[0]);
  if (!biz) return { ok: false, error: "Business not found", status: 404 };
  if (!(await rateLimit(`inquiry-biz:${biz.id}`, 200, 3600))) return { ok: false, error: "This business is receiving unusual volume. Please try again later.", status: 429 };
  const d = parsed.data;
  await ingestLead({ businessId: biz.id, name: d.name, email: d.email, phone: d.phone, inquiry: d.message, service: d.service, source, isDemo: biz.is_demo, dedupeMinutes: 30 }, { type: "customer" });
  // Respond immediately in the background-friendly way: the job queue does the work; we nudge it once.
  tick({ businessId: biz.id, limit: 5 }).catch(() => undefined);
  return { ok: true };
}
