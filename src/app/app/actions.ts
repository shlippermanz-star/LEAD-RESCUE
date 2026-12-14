"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { isValidTimeZone, validateHours } from "@/lib/hours";
import { cookies } from "next/headers";
import { WORKSPACE_COOKIE, listWorkspaces, requireUser, requireWorkspace } from "@/lib/auth";
import { cookieOptions } from "@/lib/auth/session";
import { asService, asUser } from "@/lib/db/client";
import { audit, logEvent } from "@/lib/data/repo";
import { approveMessage, confirmAppointment, deliverMessage, ingestLead, previewAgent, recordInboundReply, rejectMessage, tick } from "@/lib/agent/engine";
import { cancelJobs } from "@/lib/jobs/queue";
import { DEMO_REPLIES, DEMO_SCENARIOS } from "@/lib/demo/seed";
import { LEAD_STATUSES, type Hours } from "@/lib/types";
import { rateLimit } from "@/lib/rate-limit";
import { serviceInSentence } from "@/lib/format";
import { createInvitation, removeMember, revokeInvitation, roleIn } from "@/lib/team/invitations";
import { sendInvitationEmail } from "@/lib/team/invite-email";

export type ActionState = { ok?: boolean; error?: string; message?: string } | undefined;

const uuid = z.string().uuid();

/**
 * Confirms (through RLS, as the user) that a row belongs to the workspace the user is working in.
 * Someone on two teams must never act on team B's data while their screen shows team A
 * (their role, demo status and settings all come from the current workspace).
 */
async function owns(userId: string, table: "leads" | "messages" | "appointments" | "jobs" | "lead_notes", id: string, businessId: string) {
  const rows = await asUser(userId, (db) => db.query<{ business_id: string }>(`select business_id from ${table} where id = $1 and business_id = $2`, [id, businessId]));
  if (!rows[0]) throw new Error("Not found");
  return rows[0].business_id;
}

function refresh() {
  revalidatePath("/app", "layout");
}

async function guard(fn: () => Promise<string | void>): Promise<ActionState> {
  try {
    const message = await fn();
    refresh();
    return { ok: true, message: message || undefined };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: string }).digest).startsWith("NEXT_REDIRECT")) throw e;
    if (e instanceof z.ZodError) {
      const issue = e.issues[0];
      const field = issue?.path.join(".");
      return { ok: false, error: field ? `${field.replace(/_/g, " ")}: ${issue.message}` : issue?.message || "Please check the form." };
    }
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}

/** Owners and admins manage settings, auto-send, integrations and lifting an emergency stop. */
async function requireAdmin(userId: string, businessId: string, what: string) {
  const role = await roleIn(userId, businessId);
  if (role !== "owner" && role !== "admin") throw new Error(`Only the owner or an admin can ${what}.`);
}

/* ---------------- messages ---------------- */

export async function approveMessageAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("messageId"));
    await owns(user.id, "messages", id, business.id);
    const body = z.string().max(10000).optional().parse(form.get("body") ?? undefined);
    const subject = z.string().max(300).optional().parse(form.get("subject") ?? undefined);
    await approveMessage(id, user.id, { body, subject });
    await deliverMessage(id); // send immediately; the queued job is an idempotent safety net
    await tick({ businessId: business.id });
    return business.is_demo ? "Approved. Demo mode: the email was recorded but not actually sent." : "Approved and sent.";
  });
}

export async function rejectMessageAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("messageId"));
    await owns(user.id, "messages", id, business.id);
    await rejectMessage(id, user.id);
    return "Draft discarded.";
  });
}

export async function sendManualMessageAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const leadId = uuid.parse(form.get("leadId"));
    await owns(user.id, "leads", leadId, business.id);
    const body = z.string().trim().min(2).max(10000).parse(form.get("body"));
    const id = await asService(async (db) => {
      const lead = (await db.query<{ name: string; service_requested: string; opted_out: boolean }>(`select name, service_requested, opted_out from leads where id = $1`, [leadId]))[0];
      if (lead.opted_out) throw new Error("This customer opted out. Messages cannot be sent.");
      const m = (
        await db.query<{ id: string }>(
          `insert into messages(business_id, lead_id, direction, kind, status, subject, body, approved_by) values ($1,$2,'outbound','manual','approved',$3,$4,$5) returning id`,
          [business.id, leadId, lead.service_requested ? `Re: your ${serviceInSentence(lead.service_requested)} request` : "Re: your request", body, user.id],
        )
      )[0];
      await audit(db, { business_id: business.id, actor_id: user.id, actor_type: "user", action: "message.manual", entity_type: "message", entity_id: m.id });
      return m.id;
    });
    await deliverMessage(id);
    return business.is_demo ? "Recorded (demo: not actually sent)." : "Message sent.";
  });
}

/* ---------------- leads ---------------- */

const newLeadSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().email("Valid email required").max(200),
  phone: z.string().trim().max(40).optional().default(""),
  inquiry: z.string().trim().min(5, "Describe the inquiry").max(5000),
  service: z.string().trim().max(120).optional().default(""),
  source: z.string().trim().max(40).default("manual"),
});

export async function createLeadAction(_: ActionState, form: FormData): Promise<ActionState> {
  let leadId = "";
  const res = await guard(async () => {
    const { user, business } = await requireWorkspace();
    const data = newLeadSchema.parse(Object.fromEntries(form));
    const lead = await ingestLead({ businessId: business.id, ...data, isDemo: business.is_demo }, { type: "user", id: user.id });
    await tick({ businessId: business.id });
    leadId = lead.id;
  });
  if (res?.ok && leadId) redirect(`/app/leads/${leadId}`);
  return res;
}

export async function updateLeadStatusAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("leadId"));
    await owns(user.id, "leads", id, business.id);
    const status = z.enum(LEAD_STATUSES).parse(form.get("status"));
    const wonValue = form.get("wonValue") ? Math.round(z.coerce.number().min(0).max(10_000_000).parse(form.get("wonValue")) * 100) : null;
    const lostReason = z.string().max(200).optional().parse(form.get("lostReason") ?? undefined);
    await asUser(user.id, async (db) => {
      const r = await db.query<{ business_id: string }>(
        `update leads set status = $2, won_value_cents = case when $2 = 'won' then coalesce($3, won_value_cents) else won_value_cents end,
           lost_reason = case when $2 = 'lost' then coalesce($4, 'Marked lost manually') else lost_reason end,
           next_action = case when $2 in ('won','lost') then '' else next_action end,
           next_action_at = case when $2 in ('won','lost') then null else next_action_at end,
           needs_human = case when $2 in ('won','lost') then false else needs_human end, updated_at = now()
         where id = $1 returning business_id`,
        [id, status, wonValue, lostReason || null],
      );
      if (!r[0]) throw new Error("Not found");
      await audit(db, { business_id: r[0].business_id, actor_id: user.id, actor_type: "user", action: "lead.status_changed", entity_type: "lead", entity_id: id, meta: { status } });
    });
    if (["won", "lost", "appointment_booked"].includes(status)) await asService((db) => cancelJobs(db, id, ["send_followup"]));
    await asService(async (db) => {
      const l = (await db.query<{ business_id: string; name: string }>(`select business_id, name from leads where id = $1`, [id]))[0];
      await logEvent(db, { business_id: l.business_id, lead_id: id, type: `lead.${status}`, status: status === "won" ? "success" : "info", title: `${l.name} moved to ${status.replace("_", " ")} by a team member` });
    });
    return "Status updated.";
  });
}

const leadDetailsSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  email: z.string().trim().email("Valid email required").max(200),
  phone: z.string().trim().max(40).optional().default(""),
  service: z.string().trim().max(120).optional().default(""),
});

/** Fix a typo in a lead's contact details. Any team member can do this; every change is audited. */
export async function updateLeadDetailsAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("leadId"));
    await owns(user.id, "leads", id, business.id);
    const d = leadDetailsSchema.parse(Object.fromEntries(form));
    await asUser(user.id, async (db) => {
      const before = (await db.query<{ business_id: string; name: string; email: string; phone: string; service: string }>(
        `select business_id, name, email, phone, service_requested as service from leads where id = $1`, [id]))[0];
      if (!before) throw new Error("Not found");
      const changed = (["name", "email", "phone", "service"] as const).filter((k) => (before[k] ?? "") !== d[k]);
      if (!changed.length) return;
      await db.query(`update leads set name = $2, email = $3, phone = $4, service_requested = $5, updated_at = now() where id = $1`, [id, d.name, d.email, d.phone, d.service]);
      await audit(db, { business_id: before.business_id, actor_id: user.id, actor_type: "user", action: "lead.details_updated", entity_type: "lead", entity_id: id,
        meta: { changed, from: Object.fromEntries(changed.map((k) => [k, before[k]])) } });
    });
    return "Details saved.";
  });
}

/** Private team note: never sent to the customer and never shown to the AI. */
export async function addLeadNoteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("leadId"));
    const body = z.string().trim().min(1, "Write a note first").max(2000, "Notes can be up to 2,000 characters").parse(form.get("body") ?? "");
    if (!(await rateLimit(`note:${user.id}`, 120, 3600))) throw new Error("Too many notes in a short time. Try again soon.");
    const businessId = await owns(user.id, "leads", id, business.id);
    await asUser(user.id, (db) => db.query(`insert into lead_notes (business_id, lead_id, author_id, body) values ($1, $2, $3, $4)`, [businessId, id, user.id, body]));
    return "Note added.";
  });
}

export async function deleteLeadNoteAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("noteId"));
    await owns(user.id, "lead_notes", id, business.id);
    const r = await asUser(user.id, (db) => db.query(`delete from lead_notes where id = $1 returning id`, [id]));
    if (!r[0]) throw new Error("You can only delete your own notes (owners and admins can delete any).");
    return "Note deleted.";
  });
}

export async function resolveHumanAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("leadId"));
    await owns(user.id, "leads", id, business.id);
    await asUser(user.id, (db) => db.query(`update leads set needs_human = false, human_reason = '' where id = $1`, [id]));
    return "Marked as handled.";
  });
}

export async function deleteLeadAction(form: FormData) {
  const { user, business } = await requireWorkspace();
  await requireAdmin(user.id, business.id, "delete leads");
  const id = uuid.parse(form.get("leadId"));
  await owns(user.id, "leads", id, business.id);
  await asUser(user.id, async (db) => {
    const r = await db.query<{ business_id: string }>(`delete from leads where id = $1 returning business_id`, [id]);
    if (r[0]) await audit(db, { business_id: r[0].business_id, actor_id: user.id, actor_type: "user", action: "lead.deleted", entity_type: "lead", entity_id: id });
  });
  refresh();
  redirect("/app/leads");
}

/* ---------------- appointments ---------------- */

export async function confirmAppointmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("appointmentId"));
    await owns(user.id, "appointments", id, business.id);
    await confirmAppointment(id, user.id);
    await tick({ businessId: business.id });
    return "Appointment confirmed. A confirmation email was drafted for your approval.";
  });
}

export async function updateAppointmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("appointmentId"));
    await owns(user.id, "appointments", id, business.id);
    const status = z.enum(["cancelled", "completed"]).parse(form.get("status"));
    // Allowed transitions: held/confirmed -> cancelled; confirmed -> completed.
    const from = status === "completed" ? ["confirmed"] : ["held", "confirmed"];
    const changed = await asUser(user.id, async (db) => {
      const r = await db.query<{ business_id: string; lead_id: string | null }>(
        `update appointments set status = $2 where id = $1 and status = any($3::text[]) returning business_id, lead_id`,
        [id, status, from],
      );
      if (!r[0]) {
        const cur = await db.query<{ status: string }>(`select status from appointments where id = $1`, [id]);
        if (!cur[0]) throw new Error("Not found");
        throw new Error(status === "completed" ? "Only confirmed appointments can be marked done." : `This appointment is already ${cur[0].status}.`);
      }
      const { business_id, lead_id } = r[0];
      if (status === "cancelled" && lead_id) {
        // Booked lead whose only appointment was cancelled goes back to "qualified" so it isn't forgotten.
        await db.query(
          `update leads set status = 'qualified', next_action = 'Appointment cancelled — offer new times', next_action_at = now(), updated_at = now()
            where id = $1 and status = 'appointment_booked'
              and not exists (select 1 from appointments where lead_id = $1 and status = 'confirmed')`,
          [lead_id],
        );
      }
      await audit(db, { business_id, actor_id: user.id, actor_type: "user", action: `appointment.${status}`, entity_type: "appointment", entity_id: id });
      return r[0];
    });
    // The activity feed is written by the service role (users can only read it).
    if (status === "cancelled") {
      await asService((db) => logEvent(db, { business_id: changed.business_id, lead_id: changed.lead_id, type: "appointment.cancelled", status: "info", title: "Appointment cancelled by the business" }));
    }
    return status === "cancelled" ? "Appointment cancelled." : "Appointment marked done.";
  });
}

export async function createAppointmentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const data = z
      .object({ title: z.string().trim().min(1).max(200), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), time: z.string().regex(/^\d{2}:\d{2}$/), minutes: z.coerce.number().int().min(15).max(600) })
      .parse(Object.fromEntries(form));
    const { zonedTimeToUtc } = await import("@/lib/agent/scheduling");
    const [y, m, d] = data.date.split("-").map(Number);
    const [hh, mm] = data.time.split(":").map(Number);
    const check = new Date(Date.UTC(y, m - 1, d));
    if (check.getUTCFullYear() !== y || check.getUTCMonth() !== m - 1 || check.getUTCDate() !== d) throw new Error("That date doesn't exist. Please pick a real date.");
    if (hh > 23 || mm > 59) throw new Error("Please enter a time like 09:30.");
    const start = zonedTimeToUtc(y, m, d, hh, mm, business.timezone);
    const end = new Date(start.getTime() + data.minutes * 60000);
    await asUser(user.id, (db) => db.query(`insert into appointments(business_id, starts_at, ends_at, status, title, created_by) values ($1,$2,$3,'confirmed',$4,'user')`, [business.id, start, end, data.title]));
    return "Appointment added.";
  });
}

/* ---------------- agent controls ---------------- */

export async function setAgentStateAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const op = z.enum(["pause", "resume", "stop", "unstop"]).parse(form.get("op"));
    // Anyone on the team can pause or hit emergency stop; only the owner/admin can lift a stop.
    if (op === "unstop") await requireAdmin(user.id, business.id, "lift an emergency stop");
    const sql = {
      pause: `update agent_settings set agent_paused = true, updated_at = now() where business_id = $1`,
      resume: `update agent_settings set agent_paused = false, updated_at = now() where business_id = $1`,
      stop: `update agent_settings set emergency_stop = true, agent_paused = true, updated_at = now() where business_id = $1`,
      unstop: `update agent_settings set emergency_stop = false, updated_at = now() where business_id = $1`,
    }[op];
    await asUser(user.id, async (db) => {
      await db.query(sql, [business.id]);
      await audit(db, { business_id: business.id, actor_id: user.id, actor_type: "user", action: `agent.${op}`, entity_type: "agent", entity_id: business.id });
    });
    const titles = { pause: "Agent paused by a team member", resume: "Agent resumed", stop: "EMERGENCY STOP — all automated outbound actions halted", unstop: "Emergency stop lifted (agent remains paused until resumed)" };
    await asService((db) => logEvent(db, { business_id: business.id, type: `agent.${op}`, status: op === "stop" ? "error" : "info", title: titles[op] }));
    return titles[op];
  });
}

export async function runAgentNowAction(): Promise<ActionState> {
  return guard(async () => {
    const { business } = await requireWorkspace();
    if (!(await rateLimit(`tick:${business.id}`, 20, 60))) throw new Error("Slow down a little.");
    const r = await tick({ businessId: business.id });
    return `Agent ran ${r.claimed} task${r.claimed === 1 ? "" : "s"} (${r.succeeded} succeeded${r.failed ? `, ${r.failed} failed` : ""}${r.retried ? `, ${r.retried} will retry` : ""}).`;
  });
}

export async function retryJobAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    const id = uuid.parse(form.get("jobId"));
    await owns(user.id, "jobs", id, business.id);
    await asService((db) => db.query(`update jobs set status = 'queued', attempts = 0, run_at = now(), finished_at = null where id = $1 and status = 'failed'`, [id]));
    await tick({ businessId: business.id });
    return "Retry queued.";
  });
}

/* ---------------- interactive demo ---------------- */

export async function demoInquiryAction(_: ActionState, form: FormData): Promise<ActionState> {
  let leadId = "";
  const res = await guard(async () => {
    const { user, business } = await requireWorkspace();
    if (!business.is_demo) throw new Error("The simulator is only available in demo workspaces.");
    if (!(await rateLimit(`demo:${business.id}`, 30, 300))) throw new Error("Demo rate limit reached; wait a few minutes.");
    const custom = String(form.get("inquiry") ?? "").trim();
    const sc = DEMO_SCENARIOS.find((s) => s.id === form.get("scenario"));
    const name = sc?.name ?? (String(form.get("name") ?? "").trim() || "Demo Customer");
    const inquiry = custom || sc?.inquiry;
    if (!inquiry) throw new Error("Pick a scenario or type an inquiry.");
    const lead = await ingestLead(
      { businessId: business.id, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}.${Date.now() % 100000}@demo.leadrescue.invalid`, inquiry: inquiry.slice(0, 2000), source: "demo", isDemo: true },
      { type: "user", id: user.id },
    );
    await tick({ businessId: business.id });
    leadId = lead.id;
  });
  if (res?.ok && leadId) redirect(`/app/leads/${leadId}?demo=1`);
  return res;
}

export async function demoReplyAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    if (!business.is_demo) throw new Error("Simulated replies are only available in demo workspaces.");
    const leadId = uuid.parse(form.get("leadId"));
    await owns(user.id, "leads", leadId, business.id);
    const preset = DEMO_REPLIES.find((r) => r.id === form.get("preset"));
    const body = (String(form.get("body") ?? "").trim() || preset?.body || "").slice(0, 2000);
    if (!body) throw new Error("Type a reply or pick a preset.");
    await recordInboundReply({ leadId, body, subject: "Re: your request (simulated customer reply)" });
    await tick({ businessId: business.id });
    return "Simulated customer reply received and processed by the agent.";
  });
}

export async function demoFastForwardAction(): Promise<ActionState> {
  return guard(async () => {
    const { business } = await requireWorkspace();
    if (!business.is_demo) throw new Error("Time travel is only available in demo workspaces.");
    const n = await asService(async (db) => {
      const r = await db.query(`update jobs set run_at = now() where business_id = $1 and status = 'queued' and type = 'send_followup' returning id`, [business.id]);
      await logEvent(db, { business_id: business.id, type: "demo.fast_forward", status: "info", title: `Demo: fast-forwarded ${r.length} scheduled follow-up(s) to now` });
      return r.length;
    });
    const t = await tick({ businessId: business.id });
    return `Fast-forwarded ${n} follow-up${n === 1 ? "" : "s"}; agent processed ${t.claimed} task(s).`;
  });
}

/* ---------------- settings ---------------- */

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export async function saveBusinessAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    await requireAdmin(user.id, business.id, "change the business profile");
    const f = Object.fromEntries(form);
    const s = z
      .object({
        name: z.string().trim().min(1).max(120),
        industry: z.string().trim().max(40),
        description: z.string().max(2000),
        services: z.string().max(5000),
        service_areas: z.string().max(1000),
        phone: z.string().max(40),
        email: z.string().max(200),
        website: z.string().max(200),
        pricing_notes: z.string().max(2000),
        policies: z.string().max(3000),
        timezone: z.string().max(60),
        mailing_address: z.string().trim().max(300).default(""),
        avg_job_value: z.coerce.number().min(0).max(1_000_000),
        slotMinutes: z.coerce.number().int().min(15).max(480),
        leadTimeHours: z.coerce.number().int().min(0).max(168),
        daysAhead: z.coerce.number().int().min(1).max(60),
      })
      .parse(f);
    const hours: Hours = {};
    for (const d of DAYS) hours[d] = f[`${d}_open`] && f[`${d}_close`] && f[`${d}_on`] ? { open: String(f[`${d}_open`]), close: String(f[`${d}_close`]) } : null;
    const services = s.services
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .map((l) => {
        const [name, ...rest] = l.split("|").map((x) => x.trim());
        return { name, description: rest[0] || undefined, priceInfo: rest[1] || undefined };
      });
    if (!isValidTimeZone(s.timezone)) throw new Error("Unknown timezone. Use a name like America/Toronto.");
    const hoursError = validateHours(hours);
    if (hoursError) throw new Error(hoursError);
    await asUser(user.id, async (db) => {
      await db.query(
        `update businesses set name=$2, industry=$3, description=$4, services=$5, service_areas=$6, phone=$7, email=$8, website=$9, pricing_notes=$10, policies=$11, timezone=$12,
           avg_job_value_cents=$13, hours=$14, booking_prefs = booking_prefs || $15::jsonb, mailing_address=$16 where id = $1`,
        [
          business.id, s.name, s.industry, s.description, JSON.stringify(services),
          JSON.stringify(s.service_areas.split(",").map((x) => x.trim()).filter(Boolean)),
          s.phone, s.email, s.website, s.pricing_notes, s.policies, s.timezone, Math.round(s.avg_job_value * 100), JSON.stringify(hours),
          JSON.stringify({ slotMinutes: s.slotMinutes, leadTimeHours: s.leadTimeHours, daysAhead: s.daysAhead, emergencyService: f.emergencyService === "on" }),
          s.mailing_address,
        ],
      );
      await audit(db, { business_id: business.id, actor_id: user.id, actor_type: "user", action: "business.updated", entity_type: "business", entity_id: business.id });
    });
    return "Business profile saved.";
  });
}

export async function saveAgentAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business, settings } = await requireWorkspace();
    await requireAdmin(user.id, business.id, "change agent settings");
    const f = Object.fromEntries(form);
    const s = z
      .object({
        personality: z.string().max(1500),
        tone: z.enum(["friendly", "professional", "concise"]),
        signature: z.string().max(500),
        custom_instructions: z.string().max(3000),
        template_initial: z.string().max(3000),
        template_followup: z.string().max(3000),
        delays: z.string().regex(/^\s*\d+(\s*,\s*\d+)*\s*$/, "Follow-up timing must be hours separated by commas, e.g. 24, 72, 168"),
        max_followups: z.coerce.number().int().min(0).max(10),
        model: z.string().max(80),
      })
      .parse(f);
    const approvals = ["initial_reply", "followup", "reply", "booking"].filter((k) => f[`approve_${k}`] === "on");
    const wantsAuto = f.auto_send === "on";
    if (wantsAuto && !settings.auto_send_enabled && f.authorize !== "on") throw new Error("To enable automatic sending you must tick the authorisation box.");
    const delays = s.delays.split(",").map((x) => Math.max(1, Math.min(24 * 60, Number(x.trim()))));
    await asUser(user.id, async (db) => {
      await db.query(
        `update agent_settings set personality=$2, tone=$3, signature=$4, custom_instructions=$5, templates=$6, followup_delays_hours=$7, max_followups=$8,
           approval_required=$9, model=$10, auto_send_enabled=$11,
           auto_send_authorized_at = case when $11 and not auto_send_enabled then now() when not $11 then null else auto_send_authorized_at end,
           auto_send_authorized_by = case when $11 and not auto_send_enabled then $12::uuid when not $11 then null else auto_send_authorized_by end,
           updated_at = now() where business_id = $1`,
        [
          business.id, s.personality, s.tone, s.signature, s.custom_instructions,
          JSON.stringify({ initial: s.template_initial || undefined, followup: s.template_followup || undefined }),
          JSON.stringify(delays), s.max_followups, JSON.stringify(approvals), s.model || null, wantsAuto, user.id,
        ],
      );
      await audit(db, { business_id: business.id, actor_id: user.id, actor_type: "user", action: wantsAuto && !settings.auto_send_enabled ? "agent.autosend_authorized" : "agent.settings_updated", entity_type: "agent", entity_id: business.id });
    });
    return "Agent settings saved.";
  });
}

/* ---------------- team ---------------- */

export async function inviteTeammateAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    if (business.is_demo) throw new Error("Invitations are disabled in the demo workspace.");
    if (!(await rateLimit(`invite:${user.id}`, 20, 3600))) throw new Error("Too many invitations. Try again later.");
    const { email, token, role } = await createInvitation(user.id, business.id, { email: form.get("email"), role: form.get("role") });
    const sent = await sendInvitationEmail({ to: email, token, businessName: business.name, role, isDemo: business.is_demo });
    if (sent.sent) return `Invitation emailed to ${email}. You can also copy the link below.`;
    if (sent.reason === "send_failed") return `Invitation created for ${email}, but the email could not be sent. Copy the link below and send it to them.`;
    return `Invitation created for ${email}. Email sending isn't set up, so copy the link below and send it to them.`;
  });
}

export async function revokeInvitationAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    await revokeInvitation(user.id, business.id, uuid.parse(form.get("invitationId")));
    return "Invitation cancelled.";
  });
}

export async function removeTeammateAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    await removeMember(user.id, business.id, uuid.parse(form.get("userId")));
    return "Teammate removed.";
  });
}

export async function regenerateCalendarFeedAction(): Promise<ActionState> {
  return guard(async () => {
    const { user, business } = await requireWorkspace();
    await requireAdmin(user.id, business.id, "regenerate the calendar link");
    await asUser(user.id, async (db) => {
      await db.query(`update businesses set calendar_token = replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '') where id = $1`, [business.id]);
      await audit(db, { business_id: business.id, actor_id: user.id, actor_type: "user", action: "calendar.feed_regenerated", entity_type: "business", entity_id: business.id });
    });
    return "New calendar link created. The old link no longer works.";
  });
}

/* ---------------- agent preview ---------------- */

export type PreviewState =
  | { ok: true; inquiry: string; name: string; subject: string; body: string; summary: string; service: string; urgency: string; priority: number; flags: { code: string; message: string }[]; mode: string; injection: boolean; approval: string }
  | { ok: false; error: string }
  | undefined;

export async function previewAgentAction(_: PreviewState, form: FormData): Promise<PreviewState> {
  try {
    const { user, business } = await requireWorkspace();
    if (!(await rateLimit(`preview:${user.id}`, 30, 3600))) return { ok: false, error: "Too many previews this hour. Try again later." };
    const inquiry = z.string().trim().min(5, "Write a sample customer message (at least a few words).").max(2000).parse(form.get("inquiry"));
    const name = z.string().trim().max(80).parse(form.get("name") || "Sample Customer");
    const p = await previewAgent(business.id, { name, inquiry });
    return {
      ok: true, inquiry, name, subject: p.draft.subject, body: p.draft.body, summary: p.analysis.summary, service: p.analysis.service, urgency: p.analysis.urgency,
      priority: p.analysis.priority, flags: p.flags.map((f) => ({ code: f.code, message: f.message })), mode: p.mode, injection: p.injection.flagged,
      approval: p.approval.required ? p.approval.why : "Would be sent automatically (auto-send is authorised)",
    };
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    return { ok: false, error: e instanceof z.ZodError ? e.issues[0].message : e instanceof Error ? e.message : "Preview failed" };
  }
}

/* ---------------- account ---------------- */

export async function changePasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  return guard(async () => {
    const { user } = await requireWorkspace();
    if (user.demo) throw new Error("Demo sandboxes don't have a password.");
    const current = String(form.get("current") ?? "");
    const password = String(form.get("password") ?? "");
    if (password !== String(form.get("confirm") ?? "")) throw new Error("The two new passwords don't match.");
    if (password.length < 10 || password.length > 200) throw new Error("New password must be at least 10 characters.");
    if (password === current) throw new Error("Choose a password you haven't used here before.");
    if (!(await rateLimit(`pw-change:${user.id}`, 5, 900))) throw new Error("Too many attempts. Wait 15 minutes and try again.");
    const { changePassword } = await import("@/lib/auth");
    await changePassword(user, current, password);
    return "Password changed. Other devices have been signed out.";
  });
}

export async function deleteWorkspaceAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { user, business } = await requireWorkspace();
  if (!(await rateLimit(`ws-delete:${user.id}`, 5, 3600))) return { ok: false, error: "Too many attempts. Try again later." };
  try {
    const { deleteWorkspace } = await import("@/lib/data/delete-workspace");
    await deleteWorkspace(user.id, business.id, String(form.get("confirmName") ?? ""));
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
  redirect(user.demo ? "/auth/demo-expired" : "/onboarding");
}

/* ---------------- workspaces ---------------- */

/** Switch between teams the user belongs to. The choice is re-checked against memberships on every request. */
export async function switchWorkspaceAction(form: FormData) {
  const user = await requireUser();
  const id = uuid.parse(form.get("businessId"));
  if (!(await listWorkspaces(user.id)).some((w) => w.id === id)) throw new Error("Not found");
  (await cookies()).set(WORKSPACE_COOKIE, id, cookieOptions);
  refresh();
  redirect("/app");
}
