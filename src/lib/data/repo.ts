import type { Db } from "../db/client";
import type { AgentEvent, AgentSettings, Business, Lead, Message } from "../types";

export async function getBusiness(db: Db, id: string): Promise<Business | null> {
  return (await db.query<Business>(`select * from businesses where id = $1`, [id]))[0] ?? null;
}

export async function getSettings(db: Db, businessId: string): Promise<AgentSettings> {
  const rows = await db.query<AgentSettings>(`select * from agent_settings where business_id = $1`, [businessId]);
  if (rows[0]) return rows[0];
  return (await db.query<AgentSettings>(`insert into agent_settings(business_id) values ($1) on conflict (business_id) do update set business_id = excluded.business_id returning *`, [businessId]))[0];
}

export async function getLead(db: Db, id: string): Promise<Lead | null> {
  return (await db.query<Lead>(`select * from leads where id = $1`, [id]))[0] ?? null;
}

export async function getHistory(db: Db, leadId: string): Promise<Message[]> {
  return db.query<Message>(`select * from messages where lead_id = $1 order by created_at asc`, [leadId]);
}

export async function logEvent(
  db: Db,
  e: Pick<AgentEvent, "business_id" | "type" | "title"> & Partial<Pick<AgentEvent, "lead_id" | "status" | "detail">>,
) {
  await db.query(
    `insert into agent_events(business_id, lead_id, type, status, title, detail) values ($1,$2,$3,$4,$5,$6)`,
    [e.business_id, e.lead_id ?? null, e.type, e.status ?? "info", e.title, JSON.stringify(e.detail ?? {})],
  );
}

export async function audit(
  db: Db,
  a: { business_id: string | null; actor_id?: string | null; actor_type: "user" | "agent" | "system" | "customer"; action: string; entity_type?: string; entity_id?: string; meta?: Record<string, unknown> },
) {
  await db.query(
    `insert into audit_logs(business_id, actor_id, actor_type, action, entity_type, entity_id, meta) values ($1,$2,$3,$4,$5,$6,$7)`,
    [a.business_id, a.actor_id ?? null, a.actor_type, a.action, a.entity_type ?? "", a.entity_id ?? "", JSON.stringify(a.meta ?? {})],
  );
}

/**
 * Contact details written in `text` that belong to ANY other lead of the business (not just recent ones).
 * Used by the guardrails to stop a draft leaking another customer's email or phone number.
 * The lead's own email/phone are never reported (a customer can have several inquiries).
 */
export async function otherContactsIn(db: Db, businessId: string, lead: { id: string; email: string; phone: string }, text: string): Promise<string[]> {
  const emails = [...new Set((text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []).map((e) => e.toLowerCase()))].slice(0, 20);
  const phones = [...new Set((text.match(/\+?\d[\d\s().-]{5,}\d/g) ?? []).map((p) => p.replace(/\D/g, "")).filter((d) => d.length >= 7).map((d) => d.slice(-10)))].slice(0, 20);
  if (!emails.length && !phones.length) return [];
  const rows = await db.query<{ email: string; phone: string }>(
    `select email, phone from leads
      where business_id = $1 and id::text <> $2
        and (lower(email) = any($3::text[])
             or (length(regexp_replace(phone, '\\D', '', 'g')) >= 7 and right(regexp_replace(phone, '\\D', '', 'g'), 10) = any($4::text[])))
      limit 50`,
    [businessId, lead.id, emails, phones],
  );
  const ownEmail = lead.email.trim().toLowerCase();
  const ownPhone = lead.phone.replace(/\D/g, "").slice(-10);
  const out = new Set<string>();
  for (const r of rows) {
    if (r.email && r.email.toLowerCase() !== ownEmail && emails.includes(r.email.toLowerCase())) out.add(r.email);
    const d = (r.phone ?? "").replace(/\D/g, "");
    if (d.length >= 7 && d.slice(-10) !== ownPhone && phones.includes(d.slice(-10))) out.add(r.phone);
  }
  return [...out];
}
