import { createHash } from "node:crypto";
import { asService, type Db } from "../db/client";
import { audit, getBusiness, getHistory, getLead, getSettings, logEvent, otherContactsIn } from "../data/repo";
import { cancelJobs, enqueue, runDueJobs, type JobHandler } from "../jobs/queue";
import { deliveryDecision, replyToAddress, sendViaResend } from "../email/provider";
import type { AgentSettings, Business, GuardrailFlag, Job, Lead, Message, MessageKind } from "../types";
import { getBrain } from "./brain";
import { createSimulatedBrain } from "./brain-simulated";
import type { Analysis, BrainContext, DraftPurpose } from "./brain-types";
import { validateDraft } from "./guardrails";
import { detectInjection } from "./injection";
import { emailFooter, unsubscribeUrl } from "../email/unsubscribe";
import { availableSlots, formatSlot, nextBusinessMoment, pickSuggestions } from "./scheduling";

/* ------------------------------------------------------------------ */
/* Lead intake                                                         */
/* ------------------------------------------------------------------ */

export interface NewLeadInput {
  businessId: string;
  name: string;
  email: string;
  phone?: string;
  inquiry: string;
  service?: string;
  source?: string;
  isDemo?: boolean;
  createdAt?: Date;
  /**
   * Public form submissions: if the same email sent the same message within this many minutes
   * (double-click, browser resubmit), return the existing lead instead of creating a duplicate.
   */
  dedupeMinutes?: number;
}

export async function ingestLead(input: NewLeadInput, actor: { type: "user" | "customer" | "system"; id?: string | null } = { type: "customer" }): Promise<Lead> {
  return asService(async (db) => {
    const business = await getBusiness(db, input.businessId);
    if (!business) throw new Error("Business not found");
    if (input.dedupeMinutes) {
      const email = input.email.trim().toLowerCase().slice(0, 200);
      // Serialise concurrent submissions from the same address so two simultaneous posts can't both insert.
      await db.query(`select pg_advisory_xact_lock(hashtext($1))`, [`lead:${business.id}:${email}`]);
      const dup = await db.query<Lead>(
        `select * from leads where business_id = $1 and email = $2 and inquiry = $3
           and created_at > now() - make_interval(mins => $4::int) order by created_at desc limit 1`,
        [business.id, email, input.inquiry.trim().slice(0, 5000), Math.min(Math.max(1, Math.round(input.dedupeMinutes)), 1440)],
      );
      if (dup[0]) return dup[0];
    }
    const inj = detectInjection(input.inquiry);
    const lead = (
      await db.query<Lead>(
        `insert into leads(business_id, name, email, phone, inquiry, service_requested, source, is_demo, injection_flag, estimated_value_cents, created_at, updated_at)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, coalesce($11, now()), coalesce($11, now())) returning *`,
        [
          business.id,
          input.name.trim().slice(0, 120),
          input.email.trim().toLowerCase().slice(0, 200),
          (input.phone ?? "").trim().slice(0, 40),
          input.inquiry.trim().slice(0, 5000),
          (input.service ?? "").trim().slice(0, 120),
          (input.source ?? "website").slice(0, 40),
          Boolean(input.isDemo || business.is_demo),
          inj.flagged,
          business.avg_job_value_cents,
          input.createdAt ?? null,
        ],
      )
    )[0];
    await db.query(
      `insert into messages(business_id, lead_id, direction, kind, status, subject, body, created_at) values ($1,$2,'inbound','customer','received',$3,$4, coalesce($5, now()))`,
      [business.id, lead.id, `New inquiry from ${lead.name}`, lead.inquiry, input.createdAt ?? null],
    );
    await logEvent(db, { business_id: business.id, lead_id: lead.id, type: "lead.detected", status: "info", title: `New lead detected: ${lead.name}`, detail: { source: lead.source } });
    if (inj.flagged) {
      await logEvent(db, { business_id: business.id, lead_id: lead.id, type: "security.injection", status: "warning", title: "Suspicious instructions found in inquiry — ignored by the agent", detail: { codes: inj.codes } });
    }
    await audit(db, { business_id: business.id, actor_id: actor.id ?? null, actor_type: actor.type, action: "lead.created", entity_type: "lead", entity_id: lead.id, meta: { source: lead.source } });
    await enqueue(db, { businessId: business.id, leadId: lead.id, type: "process_new_lead", key: `process_new_lead:${lead.id}` });
    return lead;
  });
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const APPROVAL_KEY: Record<MessageKind, string> = {
  initial: "initial_reply",
  followup: "followup",
  reply: "reply",
  booking: "booking",
  confirmation: "booking",
  manual: "manual",
  customer: "",
};

export function requiresApproval(settings: AgentSettings, kind: MessageKind, flags: GuardrailFlag[], lead: Pick<Lead, "needs_human" | "injection_flag">): { required: boolean; why: string } {
  if (flags.length) return { required: true, why: "Compliance check flagged this draft" };
  if (lead.needs_human) return { required: true, why: "Lead needs human attention" };
  if (lead.injection_flag) return { required: true, why: "Inquiry contained suspicious instructions" };
  if (!settings.auto_send_enabled || !settings.auto_send_authorized_at) return { required: true, why: "Approval-first mode (auto-send not authorised)" };
  if (settings.approval_required.includes(APPROVAL_KEY[kind])) return { required: true, why: `Your settings require approval for ${APPROVAL_KEY[kind].replace("_", " ")}s` };
  return { required: false, why: "" };
}

async function loadCtx(db: Db, leadId: string) {
  const lead = await getLead(db, leadId);
  if (!lead) throw new Error(`lead ${leadId} not found`);
  const business = (await getBusiness(db, lead.business_id))!;
  const settings = await getSettings(db, lead.business_id);
  const history = await getHistory(db, lead.id);
  const appts = await db.query<{ starts_at: Date; ends_at: Date }>(
    `select starts_at, ends_at from appointments where business_id = $1 and status in ('held','confirmed') and ends_at > now()`,
    [lead.business_id],
  );
  return { lead, business, settings, history, appts };
}

type Ctx = Awaited<ReturnType<typeof loadCtx>>;

function brainCtx(c: Ctx): BrainContext {
  return { business: c.business, settings: c.settings, lead: c.lead, history: c.history };
}

async function analyzeSafely(c: Ctx, text: string, offered?: string[]): Promise<{ analysis: Analysis; mode: string; error?: string }> {
  const brain = getBrain({ isDemo: c.business.is_demo, model: c.settings.model });
  try {
    return { analysis: await brain.analyze(brainCtx(c), text, offered), mode: brain.mode };
  } catch (e) {
    const sim = createSimulatedBrain();
    return { analysis: await sim.analyze(brainCtx(c), text, offered), mode: "simulated-fallback", error: (e as Error).message };
  }
}

/** Draft → validate → one revision attempt → keep flags (which force human approval). */
async function draftWithGuardrails(
  c: Ctx,
  analysis: Analysis,
  purpose: DraftPurpose,
  extra: { slots?: string[]; appointmentText?: string; followupNumber?: number; appointmentConfirmed?: boolean } = {},
) {
  const brain = getBrain({ isDemo: c.business.is_demo, model: c.settings.model });
  // Guardrails, including a lookup of any contact details in the draft against ALL other leads.
  const check = async (body: string) => {
    const forbiddenContacts = await asService((db) => otherContactsIn(db, c.business.id, c.lead, body));
    return validateDraft(body, { business: c.business, verifiedSlots: extra.slots, appointmentConfirmed: extra.appointmentConfirmed, forbiddenContacts });
  };
  let mode: string = brain.mode;
  let aiError: string | undefined;
  const req = { ...brainCtx(c), analysis, purpose, ...extra };
  let draft;
  try {
    draft = await brain.draft(req);
  } catch (e) {
    aiError = (e as Error).message;
    mode = "simulated-fallback";
    draft = await createSimulatedBrain().draft(req);
  }
  let flags = await check(draft.body);
  if (flags.length && mode === "anthropic") {
    try {
      const revised = await brain.draft({ ...req, revisionNotes: flags.map((f) => f.message) });
      const revisedFlags = await check(revised.body);
      if (revisedFlags.length < flags.length) {
        draft = revised;
        flags = revisedFlags;
      }
    } catch {
      /* keep first draft; flags force approval */
    }
  }
  return { draft, flags, mode, aiError };
}

async function queueOutbound(
  c: Ctx,
  kind: MessageKind,
  d: Awaited<ReturnType<typeof draftWithGuardrails>>,
  meta: Record<string, unknown> = {},
): Promise<Message> {
  return asService(async (db) => {
    const lead = (await getLead(db, c.lead.id))!;
    const settings = await getSettings(db, c.lead.business_id);
    const approval = requiresApproval(settings, kind, d.flags, lead);
    const msg = (
      await db.query<Message>(
        `insert into messages(business_id, lead_id, direction, kind, status, subject, body, ai_generated, ai_mode, guardrail_flags, meta)
         values ($1,$2,'outbound',$3,$4,$5,$6,true,$7,$8,$9) returning *`,
        [
          lead.business_id,
          lead.id,
          kind,
          approval.required ? "pending_approval" : "approved",
          d.draft.subject.slice(0, 300),
          d.draft.body.slice(0, 10000),
          d.mode,
          JSON.stringify(d.flags),
          JSON.stringify({ ...meta, ...(d.aiError ? { aiError: d.aiError.slice(0, 300) } : {}) }),
        ],
      )
    )[0];
    await logEvent(db, {
      business_id: lead.business_id,
      lead_id: lead.id,
      type: "message.generated",
      status: "success",
      title: `${kind === "followup" ? "Follow-up" : "Response"} drafted for ${lead.name}`,
      detail: { messageId: msg.id, aiMode: d.mode, flags: d.flags.length },
    });
    if (d.flags.length) {
      await logEvent(db, {
        business_id: lead.business_id,
        lead_id: lead.id,
        type: "guardrail.flagged",
        status: "warning",
        title: `Draft held: ${d.flags.map((f) => f.code.replace(/_/g, " ")).join(", ")}`,
        detail: { messageId: msg.id, flags: d.flags },
      });
    }
    if (approval.required) {
      await logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "message.awaiting_approval", status: "action_required", title: `Message awaiting your approval (${lead.name})`, detail: { messageId: msg.id, why: approval.why } });
      await db.query(`update leads set next_action = 'Review & approve drafted message', next_action_at = now(), updated_at = now() where id = $1`, [lead.id]);
    } else {
      await enqueue(db, { businessId: lead.business_id, leadId: lead.id, type: "send_message", key: `send_message:${msg.id}`, payload: { messageId: msg.id } });
    }
    return msg;
  });
}

function computeSlots(c: Ctx, n = 3) {
  const slots = availableSlots({ hours: c.business.hours, prefs: c.business.booking_prefs, timeZone: c.business.timezone, busy: c.appts, limit: 40 });
  return pickSuggestions(slots, c.business.timezone, n);
}

async function escalate(db: Db, lead: Lead, reason: string) {
  await db.query(`update leads set needs_human = true, human_reason = $2, updated_at = now() where id = $1`, [lead.id, reason.slice(0, 500)]);
  await logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "human.required", status: "action_required", title: `Human attention needed: ${lead.name}`, detail: { reason } });
}

/* ------------------------------------------------------------------ */
/* Job: process a brand-new lead                                       */
/* ------------------------------------------------------------------ */

export async function processNewLead(job: Job) {
  const c = await asService((db) => loadCtx(db, job.lead_id!));
  // Idempotency: if we already drafted the first reply (e.g. a retry), do nothing.
  if (c.history.some((m) => m.direction === "outbound" && m.kind !== "manual")) return;
  if (c.lead.opted_out) return;

  const { analysis, mode, error } = await analyzeSafely(c, c.lead.inquiry);
  const isSpam = analysis.intent === "spam";
  const injection = detectInjection(c.lead.inquiry);
  const needsHuman = analysis.needsHuman || injection.flagged;
  await asService(async (db) => {
    await db.query(
      `update leads set ai_summary = $2, priority_score = $3, urgency = $4, intent = $5,
         service_requested = case when service_requested = '' then $6 else service_requested end,
         estimated_value_cents = $7, injection_flag = injection_flag or $8,
         status = case when $9 then 'lost' else status end, lost_reason = case when $9 then 'Spam' else lost_reason end,
         updated_at = now() where id = $1`,
      [
        c.lead.id,
        analysis.summary.slice(0, 1000),
        analysis.priority,
        analysis.urgency,
        analysis.intent,
        analysis.service.slice(0, 120),
        Math.round(c.business.avg_job_value_cents * (analysis.urgency === "emergency" ? 1.3 : 1)),
        injection.flagged,
        isSpam,
      ],
    );
    await logEvent(db, {
      business_id: c.lead.business_id,
      lead_id: c.lead.id,
      type: "lead.analyzed",
      status: "success",
      title: `Inquiry analysed: ${analysis.service} · ${analysis.urgency} urgency · priority ${analysis.priority}`,
      detail: { intent: analysis.intent, aiMode: mode, ...(error ? { aiError: error.slice(0, 300) } : {}) },
    });
    if (needsHuman) await escalate(db, c.lead, analysis.humanReason || "Suspicious content in inquiry");
    if (analysis.urgency === "emergency") await notifyBusiness(db, c.business, c.lead, `Emergency request from ${c.lead.name}: ${analysis.summary}`);
  });
  if (isSpam) return;
  const fresh = await asService((db) => loadCtx(db, job.lead_id!));

  if (analysis.wantsBooking && analysis.urgency !== "emergency") {
    const slots = computeSlots(fresh);
    if (slots.length) {
      const texts = slots.map((s) => formatSlot(s, fresh.business.timezone));
      const d = await draftWithGuardrails(fresh, analysis, "booking_offer", { slots: texts });
      await queueOutbound(fresh, "initial", d, { slots: texts, slotTimes: slots.map((s) => s.start.toISOString()) });
      return;
    }
  }
  const d = await draftWithGuardrails(fresh, analysis, "initial");
  await queueOutbound(fresh, "initial", d);
}

/* ------------------------------------------------------------------ */
/* Inbound customer replies                                            */
/* ------------------------------------------------------------------ */

export async function recordInboundReply(input: { leadId: string; body: string; subject?: string; providerMessageId?: string }): Promise<Message> {
  return asService(async (db) => {
    const lead = await getLead(db, input.leadId);
    if (!lead) throw new Error("lead not found");
    const msg = (
      await db.query<Message>(
        `insert into messages(business_id, lead_id, direction, kind, status, subject, body, provider_message_id)
         values ($1,$2,'inbound','customer','received',$3,$4,$5) returning *`,
        [lead.business_id, lead.id, (input.subject ?? "Customer reply").slice(0, 300), input.body.slice(0, 10000), input.providerMessageId ?? null],
      )
    )[0];
    const recovered = lead.followup_count > 0 && !lead.last_inbound_at;
    await db.query(
      `update leads set last_inbound_at = now(), recovered = recovered or $2, needs_human = needs_human,
         injection_flag = injection_flag or $3, updated_at = now() where id = $1`,
      [lead.id, recovered, detectInjection(input.body).flagged],
    );
    // Customer replied → pending automated follow-ups are no longer appropriate.
    const cancelled = await cancelJobs(db, lead.id, ["send_followup"]);
    await db.query(
      `update messages set status = 'rejected', error = 'Superseded: customer replied' where lead_id = $1 and status = 'pending_approval' and kind = 'followup'`,
      [lead.id],
    );
    await logEvent(db, {
      business_id: lead.business_id,
      lead_id: lead.id,
      type: "customer.replied",
      status: "info",
      title: `${lead.name} replied${recovered ? " (recovered after follow-up)" : ""}`,
      detail: { messageId: msg.id, cancelledFollowups: cancelled },
    });
    await enqueue(db, { businessId: lead.business_id, leadId: lead.id, type: "process_reply", key: `process_reply:${msg.id}`, payload: { messageId: msg.id } });
    return msg;
  });
}

/**
 * Stop ALL contact with a lead, immediately and permanently (CASL: honour without delay).
 * Idempotent: calling it twice is harmless. `via` records how the customer asked.
 */
export async function optOutLead(leadId: string, via: "reply" | "unsubscribe_link" | "team"): Promise<boolean> {
  return asService(async (db) => {
    const lead = (
      await db.query<Lead>(
        `update leads set opted_out = true, opted_out_at = now(), status = 'lost', lost_reason = 'Opted out', next_action = '', next_action_at = null, updated_at = now()
          where id = $1 and not opted_out returning *`,
        [leadId],
      )
    )[0];
    if (!lead) return false;
    await cancelJobs(db, lead.id, ["send_followup", "send_message", "process_new_lead", "process_reply"]);
    await db.query(`update messages set status = 'rejected', error = 'Customer opted out' where lead_id = $1 and status in ('pending_approval','approved')`, [lead.id]);
    const how = via === "unsubscribe_link" ? " (unsubscribe link)" : "";
    await logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "lead.opted_out", status: "warning", title: `${lead.name} asked not to be contacted${how} — all automation stopped` });
    await audit(db, { business_id: lead.business_id, actor_type: via === "team" ? "user" : "customer", action: "lead.opted_out", entity_type: "lead", entity_id: lead.id, meta: { via } });
    return true;
  });
}

export async function processReply(job: Job) {
  const messageId = String(job.payload.messageId);
  const c = await asService((db) => loadCtx(db, job.lead_id!));
  const inbound = c.history.find((m) => m.id === messageId);
  if (!inbound) throw new Error("inbound message missing");
  // Idempotency: an outbound created after this inbound means we already handled it.
  if (c.history.some((m) => m.direction === "outbound" && m.created_at > inbound.created_at && m.kind !== "manual")) return;
  // Someone who unsubscribed wrote back: the agent never replies on its own. A person decides.
  if (c.lead.opted_out) {
    await asService((db) => escalate(db, c.lead, "This customer unsubscribed earlier and has written back. The agent will not reply automatically; read their message and respond yourself if appropriate."));
    return;
  }

  const lastOffer = [...c.history].reverse().find((m) => m.direction === "outbound" && m.meta?.slotTimes?.length);
  const offered = lastOffer?.meta?.slots;
  const { analysis, mode } = await analyzeSafely(c, inbound.body, offered);

  // 1. Opt-out — always honoured, deterministic (never left to the model alone).
  if (analysis.intent === "opt_out") {
    await optOutLead(c.lead.id, "reply");
    return;
  }
  if (analysis.intent === "not_interested") {
    await asService(async (db) => {
      await db.query(`update leads set status = 'lost', lost_reason = 'Not interested', next_action = '', next_action_at = null, updated_at = now() where id = $1`, [c.lead.id]);
      await cancelJobs(db, c.lead.id, ["send_followup"]);
      await logEvent(db, { business_id: c.lead.business_id, lead_id: c.lead.id, type: "lead.lost", status: "info", title: `${c.lead.name} is no longer interested — follow-ups stopped` });
    });
    return;
  }

  await asService(async (db) => {
    const qualified = analysis.qualified && ["new", "contacted", "awaiting_response"].includes(c.lead.status);
    await db.query(
      `update leads set ai_summary = $2, priority_score = greatest(priority_score, $3), urgency = $4, intent = $5,
         status = case when $6 then 'qualified' else status end, updated_at = now() where id = $1`,
      [c.lead.id, analysis.summary.slice(0, 1000), analysis.priority, analysis.urgency, analysis.intent, qualified],
    );
    await logEvent(db, { business_id: c.lead.business_id, lead_id: c.lead.id, type: "reply.analyzed", status: "success", title: `Reply analysed: ${analysis.intent.replace(/_/g, " ")}`, detail: { aiMode: mode } });
    if (qualified) await logEvent(db, { business_id: c.lead.business_id, lead_id: c.lead.id, type: "lead.qualified", status: "success", title: `${c.lead.name} qualified` });
    if (analysis.needsHuman) await escalate(db, c.lead, analysis.humanReason || "Agent unsure how to respond");
  });

  // 2. Customer picked one of the offered slots → hold it (NOT confirmed).
  if (analysis.chosenSlotIndex && lastOffer?.meta?.slotTimes?.[analysis.chosenSlotIndex - 1]) {
    const start = new Date(lastOffer.meta.slotTimes[analysis.chosenSlotIndex - 1]);
    const end = new Date(start.getTime() + (c.business.booking_prefs.slotMinutes || 60) * 60_000);
    // An offer can be answered days later: never hold a time that has already started or passed.
    const expired = start.getTime() <= Date.now();
    if (expired) {
      await asService((db) => logEvent(db, { business_id: c.business.id, lead_id: c.lead.id, type: "booking.slot_expired", status: "info", title: `${c.lead.name} picked a time that has already passed — offering new times` }));
    }
    const held = expired ? null : await asService(async (db) => {
      // Serialise slot holds per business so two customers can never grab the same time concurrently.
      await db.query(`select pg_advisory_xact_lock(hashtext($1))`, [`appt:${c.business.id}`]);
      const clash = await db.query(`select 1 from appointments where business_id = $1 and status in ('held','confirmed') and starts_at < $3 and ends_at > $2`, [c.business.id, start, end]);
      if (clash.length) return null;
      const appt = (
        await db.query<{ id: string }>(
          `insert into appointments(business_id, lead_id, starts_at, ends_at, status, title, created_by) values ($1,$2,$3,$4,'held',$5,'agent') returning id`,
          [c.business.id, c.lead.id, start, end, `${analysis.service || c.lead.service_requested} — ${c.lead.name}`],
        )
      )[0];
      await db.query(`update leads set status = 'qualified', next_action = 'Confirm held appointment', next_action_at = now(), updated_at = now() where id = $1`, [c.lead.id]);
      await logEvent(db, { business_id: c.business.id, lead_id: c.lead.id, type: "appointment.requested", status: "action_required", title: `Appointment requested: ${formatSlot(start, c.business.timezone)} — confirm it`, detail: { appointmentId: appt.id } });
      await notifyBusiness(db, c.business, c.lead, `${c.lead.name} picked ${formatSlot(start, c.business.timezone)}. Please confirm in LeadRescue.`);
      return appt;
    });
    const fresh = await asService((db) => loadCtx(db, c.lead.id));
    if (held) {
      const d = await draftWithGuardrails(fresh, analysis, "booking_hold", { appointmentText: formatSlot(start, c.business.timezone), slots: [formatSlot(start, c.business.timezone)] });
      await queueOutbound(fresh, "booking", d, { appointmentId: held.id });
      return;
    }
    // slot was taken in the meantime (or has passed) → offer fresh options
    analysis.wantsBooking = true;
  }

  const fresh = await asService((db) => loadCtx(db, c.lead.id));
  // 3. Wants to book → offer real slots from the calendar.
  if (analysis.wantsBooking && analysis.urgency !== "emergency") {
    const slots = computeSlots(fresh);
    if (slots.length) {
      const texts = slots.map((s) => formatSlot(s, fresh.business.timezone));
      const d = await draftWithGuardrails(fresh, analysis, "booking_offer", { slots: texts });
      await queueOutbound(fresh, "booking", d, { slots: texts, slotTimes: slots.map((s) => s.start.toISOString()) });
      await asService((db) => logEvent(db, { business_id: c.business.id, lead_id: c.lead.id, type: "booking.offered", status: "info", title: `Offered ${texts.length} appointment times to ${c.lead.name}` }));
      return;
    }
    await asService((db) => escalate(db, fresh.lead, "Customer wants to book but no open slots in the configured booking window."));
  }
  // 4. General reply.
  const d = await draftWithGuardrails(fresh, analysis, "reply");
  await queueOutbound(fresh, "reply", d);
}

/* ------------------------------------------------------------------ */
/* Follow-ups                                                          */
/* ------------------------------------------------------------------ */

export async function sendFollowup(job: Job) {
  const c = await asService((db) => loadCtx(db, job.lead_id!));
  const lead = c.lead;
  const skip = async (why: string) =>
    asService((db) => logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "followup.skipped", status: "info", title: `Follow-up skipped for ${lead.name}: ${why}` }));
  if (lead.opted_out) return skip("customer opted out");
  if (["appointment_booked", "won", "lost"].includes(lead.status)) return skip(`lead is ${lead.status.replace("_", " ")}`);
  if (lead.last_inbound_at && lead.last_inbound_at > job.created_at) return skip("customer already replied");
  if (c.history.some((m) => m.status === "pending_approval")) return skip("a message is already waiting for approval");
  if (lead.followup_count >= c.settings.max_followups) {
    await asService(async (db) => {
      await db.query(`update leads set status = 'lost', lost_reason = $2, next_action = '', next_action_at = null, updated_at = now() where id = $1`, [lead.id, `No response after ${lead.followup_count} follow-ups`]);
      await logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "followup.limit_reached", status: "info", title: `Follow-up limit reached for ${lead.name} — marked as lost (cold)` });
    });
    return;
  }
  const analysis: Analysis = {
    service: lead.service_requested,
    intent: "other",
    urgency: lead.urgency,
    summary: lead.ai_summary,
    priority: lead.priority_score,
    wantsBooking: false,
    preferredTimes: "",
    chosenSlotIndex: null,
    qualified: lead.status === "qualified",
    missingInfo: [],
    needsHuman: false,
    humanReason: "",
  };
  const d = await draftWithGuardrails(c, analysis, "followup", { followupNumber: lead.followup_count + 1 });
  await queueOutbound(c, "followup", d);
}

/* ------------------------------------------------------------------ */
/* Delivery — the single chokepoint for every outbound message         */
/* ------------------------------------------------------------------ */

export async function deliverMessage(messageId: string): Promise<Message> {
  const ctx = await asService(async (db) => {
    const msg = (await db.query<Message>(`select * from messages where id = $1`, [messageId]))[0];
    if (!msg) throw new Error("message not found");
    const lead = (await getLead(db, msg.lead_id))!;
    const business = (await getBusiness(db, msg.business_id))!;
    const settings = await getSettings(db, msg.business_id);
    return { msg, lead, business, settings };
  });
  const { msg, lead, business, settings } = ctx;
  if (msg.status !== "approved") return msg; // idempotent: already sent / rejected / blocked

  const block = settings.emergency_stop ? "Emergency stop is active" : lead.opted_out ? "Customer opted out" : null;
  if (block) {
    return asService(async (db) => {
      const m = (await db.query<Message>(`update messages set status = 'blocked', error = $2 where id = $1 returning *`, [msg.id, block]))[0];
      await logEvent(db, { business_id: msg.business_id, lead_id: lead.id, type: "message.blocked", status: "warning", title: `Outbound message blocked: ${block}` });
      return m;
    });
  }

  // Claim the message so two workers (or a double-click) can never send it twice.
  const claimed = await asService((db) =>
    db.query(
      `update messages set meta = meta || jsonb_build_object('sending_at', now()) where id = $1 and status = 'approved'
         and (meta->>'sending_at' is null or (meta->>'sending_at')::timestamptz < now() - interval '5 minutes') returning id`,
      [msg.id],
    ),
  );
  if (!claimed.length) return msg;

  const decision = deliveryDecision(business, lead);
  let providerId: string | null = null;
  if (decision.live) {
    try {
      const unsub = unsubscribeUrl(lead.id);
      const r = await sendViaResend({
        to: lead.email,
        fromName: business.name,
        replyTo: replyToAddress(lead),
        subject: msg.subject,
        // Sender identification + unsubscribe (CASL) are added here, never left to the AI.
        text: `${msg.body.trimEnd()}\n\n${emailFooter(business, unsub)}`,
        unsubscribeUrl: unsub,
        idempotencyKey: `lr-msg-${msg.id}`,
      });
      providerId = r.providerMessageId;
    } catch (err) {
      await asService((db) => db.query(`update messages set meta = meta - 'sending_at' where id = $1`, [msg.id])).catch(() => undefined);
      throw err;
    }
  }

  return asService(async (db) => {
    const m = (
      await db.query<Message>(
        `update messages set status = $2, sent_at = now(), provider_message_id = $3, error = $4, meta = meta - 'send_failed' - 'sending_at' where id = $1 and status = 'approved' returning *`,
        [msg.id, decision.live ? "sent" : "simulated", providerId, decision.live ? null : decision.reason],
      )
    )[0];
    if (!m) return msg;
    const isFollowup = msg.kind === "followup";
    const fresh = (await getLead(db, lead.id))!;
    let status = fresh.status;
    if (status === "new") status = "contacted";
    else if (status === "contacted" && msg.kind !== "initial") status = "awaiting_response";
    if (msg.kind === "followup" && status === "contacted") status = "awaiting_response";
    const expectsReply = ["initial", "followup", "reply", "booking"].includes(msg.kind) && !["appointment_booked", "won", "lost"].includes(status) && !msg.meta?.appointmentId;
    const followups = fresh.followup_count + (isFollowup ? 1 : 0);
    const delays = (settings.followup_delays_hours?.length ? settings.followup_delays_hours : [24, 72, 168]).map(Number);
    const delayH = delays[Math.min(followups, delays.length - 1)];
    // Follow-ups go out during business hours (business-local time), never in the middle of the night.
    const nextAt = expectsReply && settings.max_followups > 0 ? nextBusinessMoment(new Date(Date.now() + delayH * 3_600_000), business.hours, business.timezone) : null;
    await db.query(
      `update leads set status = $2, followup_count = $3, last_outbound_at = now(),
         first_response_at = coalesce(first_response_at, now()),
         next_action = $4, next_action_at = $5, updated_at = now() where id = $1`,
      [
        lead.id,
        status,
        followups,
        nextAt ? (followups >= settings.max_followups ? "Close out if no reply" : `Follow-up #${followups + 1} if no reply`) : msg.meta?.appointmentId ? "Confirm held appointment" : "",
        nextAt,
      ],
    );
    if (nextAt) {
      await cancelJobs(db, lead.id, ["send_followup"]);
      await enqueue(db, { businessId: lead.business_id, leadId: lead.id, type: "send_followup", key: `send_followup:${lead.id}:after:${msg.id}`, runAt: nextAt });
      await logEvent(db, { business_id: lead.business_id, lead_id: lead.id, type: "followup.scheduled", status: "info", title: `Follow-up scheduled for ${lead.name}`, detail: { runAt: nextAt.toISOString() } });
    }
    await logEvent(db, {
      business_id: lead.business_id,
      lead_id: lead.id,
      type: decision.live ? "message.sent" : "message.simulated",
      status: "success",
      title: decision.live ? `Email sent to ${lead.name}` : `Email to ${lead.name} recorded (simulated — not actually sent)`,
      detail: { messageId: msg.id, reason: decision.reason },
    });
    await audit(db, { business_id: lead.business_id, actor_type: "agent", action: decision.live ? "message.sent" : "message.simulated", entity_type: "message", entity_id: msg.id });
    return m;
  });
}

async function notifyBusiness(db: Db, business: Business, lead: Lead, text: string) {
  await logEvent(db, { business_id: business.id, lead_id: lead.id, type: "business.notified", status: "info", title: `Business notified: ${text.slice(0, 140)}` });
  // Real notification email only when live email is configured and this is not demo data.
  const decision = deliveryDecision(business, { is_demo: lead.is_demo, email: business.email });
  if (decision.live && business.email) {
    try {
      await sendViaResend({ to: business.email, fromName: "LeadRescue", replyTo: process.env.EMAIL_FROM!, subject: `[LeadRescue] ${lead.name}`, text: process.env.APP_URL ? `${text}\n\nOpen the lead: ${process.env.APP_URL.replace(/\/$/, "")}/app/leads/${lead.id}` : text, idempotencyKey: `lr-notify-${lead.id}-${createHash("sha256").update(text).digest("hex").slice(0, 32)}` });
    } catch (e) {
      await logEvent(db, { business_id: business.id, lead_id: lead.id, type: "notify.failed", status: "error", title: "Could not email business notification", detail: { error: (e as Error).message } });
    }
  }
}

/* ------------------------------------------------------------------ */
/* Human actions                                                       */
/* ------------------------------------------------------------------ */

export async function approveMessage(messageId: string, userId: string, edits?: { subject?: string; body?: string }) {
  return asService(async (db) => {
    const msg = (await db.query<Message>(`select * from messages where id = $1`, [messageId]))[0];
    if (!msg || msg.status !== "pending_approval") throw new Error("Message is not awaiting approval");
    const settings = await getSettings(db, msg.business_id);
    if (settings.emergency_stop) throw new Error("Emergency stop is active — outbound messages are disabled.");
    const subject = edits?.subject?.trim() || msg.subject;
    const body = edits?.body?.trim() || msg.body;
    await db.query(`update messages set status = 'approved', subject = $2, body = $3, approved_by = $4 where id = $1`, [messageId, subject.slice(0, 300), body.slice(0, 10000), userId]);
    await db.query(`update leads set next_action = '', next_action_at = null, updated_at = now() where id = $1 and next_action = 'Review & approve drafted message'`, [msg.lead_id]);
    await enqueue(db, { businessId: msg.business_id, leadId: msg.lead_id, type: "send_message", key: `send_message:${msg.id}`, payload: { messageId: msg.id } });
    await logEvent(db, { business_id: msg.business_id, lead_id: msg.lead_id, type: "message.approved", status: "success", title: edits?.body && edits.body.trim() !== msg.body ? "Message edited and approved" : "Message approved" });
    await audit(db, { business_id: msg.business_id, actor_id: userId, actor_type: "user", action: "message.approved", entity_type: "message", entity_id: msg.id, meta: { edited: Boolean(edits?.body && edits.body.trim() !== msg.body) } });
  });
}

export async function rejectMessage(messageId: string, userId: string) {
  return asService(async (db) => {
    const msg = (await db.query<Message>(`update messages set status = 'rejected' where id = $1 and status = 'pending_approval' returning *`, [messageId]))[0];
    if (!msg) throw new Error("Message is not awaiting approval");
    await logEvent(db, { business_id: msg.business_id, lead_id: msg.lead_id, type: "message.rejected", status: "info", title: "Draft discarded by a team member" });
    await audit(db, { business_id: msg.business_id, actor_id: userId, actor_type: "user", action: "message.rejected", entity_type: "message", entity_id: msg.id });
  });
}

export async function confirmAppointment(appointmentId: string, userId: string) {
  const appt = await asService(async (db) => {
    const a = (await db.query<{ id: string; lead_id: string | null; business_id: string; starts_at: Date }>(`update appointments set status = 'confirmed' where id = $1 and status = 'held' and starts_at > now() returning *`, [appointmentId]))[0];
    if (!a) {
      const cur = (await db.query<{ status: string; starts_at: Date }>(`select status, starts_at from appointments where id = $1`, [appointmentId]))[0];
      if (cur?.status === "held") throw new Error("This time has already passed. Cancel the hold and offer the customer new times.");
      throw new Error("Appointment is not in a held state");
    }
    if (a.lead_id) {
      await db.query(`update leads set status = 'appointment_booked', next_action = 'Complete job & mark won', next_action_at = $2, updated_at = now() where id = $1`, [a.lead_id, a.starts_at]);
      await cancelJobs(db, a.lead_id, ["send_followup"]);
    }
    await logEvent(db, { business_id: a.business_id, lead_id: a.lead_id, type: "appointment.confirmed", status: "success", title: "Appointment confirmed by the business" });
    await audit(db, { business_id: a.business_id, actor_id: userId, actor_type: "user", action: "appointment.confirmed", entity_type: "appointment", entity_id: a.id });
    return a;
  });
  if (appt.lead_id) {
    const c = await asService((db) => loadCtx(db, appt.lead_id!));
    if (!c.lead.opted_out) {
      const text = formatSlot(new Date(appt.starts_at), c.business.timezone);
      const analysis: Analysis = { service: c.lead.service_requested, intent: "booking", urgency: c.lead.urgency, summary: c.lead.ai_summary, priority: c.lead.priority_score, wantsBooking: true, preferredTimes: "", chosenSlotIndex: null, qualified: true, missingInfo: [], needsHuman: false, humanReason: "" };
      const d = await draftWithGuardrails(c, analysis, "confirmation", { appointmentText: text, slots: [text], appointmentConfirmed: true });
      await queueOutbound(c, "confirmation", d, { appointmentId: appt.id });
    }
  }
}

/* ------------------------------------------------------------------ */
/* Job wiring                                                          */
/* ------------------------------------------------------------------ */

export const jobHandlers: Record<string, JobHandler> = {
  process_new_lead: processNewLead,
  process_reply: processReply,
  send_followup: sendFollowup,
  send_message: async (job) => {
    try {
      await deliverMessage(String(job.payload.messageId));
    } catch (err) {
      // Last attempt failed: flag the message so the owner sees "Sending failed" instead of "sending" forever.
      if (job.attempts >= job.max_attempts) {
        const reason = (err instanceof Error ? err.message : String(err)).slice(0, 300);
        await asService((db) => db.query(`update messages set meta = meta || jsonb_build_object('send_failed', $2::text) where id = $1 and status = 'approved'`, [String(job.payload.messageId), reason])).catch(() => undefined);
      }
      throw err;
    }
  },
};

export async function tick(opts: { businessId?: string; limit?: number } = {}) {
  let total = { claimed: 0, succeeded: 0, failed: 0, retried: 0, recovered: 0 };
  // Run a few passes so chained jobs (analyse → send) complete in one tick.
  for (let i = 0; i < 4; i++) {
    const r = await runDueJobs(jobHandlers, opts);
    total = { claimed: total.claimed + r.claimed, succeeded: total.succeeded + r.succeeded, failed: total.failed + r.failed, retried: total.retried + r.retried, recovered: total.recovered + r.recovered };
    if (r.claimed === 0) break;
  }
  return total;
}

/* ------------------------------------------------------------------ */
/* Preview ("try the agent") — nothing is stored or sent              */
/* ------------------------------------------------------------------ */

/**
 * Runs the real analysis + drafting + guardrails on a sample inquiry so an owner can see how the agent
 * would respond with their current settings. Writes nothing and sends nothing.
 */
export async function previewAgent(businessId: string, sample: { name: string; inquiry: string }) {
  const { business, settings } = await asService(async (db) => ({
    business: (await getBusiness(db, businessId))!,
    settings: await getSettings(db, businessId),
  }));
  const now = new Date();
  const lead: Lead = {
    id: "00000000-0000-0000-0000-000000000000", business_id: businessId, name: sample.name, email: "preview@example.invalid", phone: "",
    inquiry: sample.inquiry, service_requested: "", source: "preview", status: "new", ai_summary: "", priority_score: 50, urgency: "normal", intent: "",
    estimated_value_cents: 0, won_value_cents: null, next_action: "", next_action_at: null, opted_out: false, opted_out_at: null, needs_human: false,
    human_reason: "", injection_flag: false, followup_count: 0, first_response_at: null, last_outbound_at: null, last_inbound_at: null, recovered: false,
    lost_reason: "", reply_token: "", is_demo: business.is_demo, created_at: now, updated_at: now,
  };
  const injection = detectInjection(sample.inquiry);
  const c: Ctx = { lead, business, settings, history: [], appts: [] };
  const a = await analyzeSafely(c, sample.inquiry);
  const d = await draftWithGuardrails({ ...c, lead: { ...lead, service_requested: a.analysis.service, urgency: a.analysis.urgency, needs_human: a.analysis.needsHuman, injection_flag: injection.flagged } }, a.analysis, "initial");
  const approval = requiresApproval(settings, "initial", d.flags, { needs_human: a.analysis.needsHuman, injection_flag: injection.flagged });
  return { analysis: a.analysis, draft: d.draft, flags: d.flags, mode: d.mode, injection, approval };
}
