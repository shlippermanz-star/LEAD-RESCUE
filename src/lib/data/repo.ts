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

/** Emails/phones of OTHER leads in the business — used by guardrails to detect leaks. */
export async function otherContacts(db: Db, businessId: string, leadId: string): Promise<string[]> {
  const rows = await db.query<{ email: string; phone: string }>(
    `select email, phone from leads where business_id = $1 and id <> $2 order by created_at desc limit 500`,
    [businessId, leadId],
  );
  return rows.flatMap((r) => [r.email, r.phone]).filter((x) => x && x.length > 5);
}
