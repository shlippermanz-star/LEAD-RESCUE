export const LEAD_STATUSES = [
  "new",
  "contacted",
  "awaiting_response",
  "qualified",
  "appointment_booked",
  "won",
  "lost",
] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const STATUS_LABEL: Record<LeadStatus, string> = {
  new: "New",
  contacted: "Contacted",
  awaiting_response: "Awaiting response",
  qualified: "Qualified",
  appointment_booked: "Appointment booked",
  won: "Won",
  lost: "Lost",
};

export type Urgency = "low" | "normal" | "high" | "emergency";

export interface Service {
  name: string;
  description?: string;
  priceInfo?: string; // ONLY pricing the business has explicitly published
}

export type DayKey = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type Hours = Partial<Record<DayKey, { open: string; close: string } | null>>;

export interface BookingPrefs {
  slotMinutes: number;
  leadTimeHours: number;
  daysAhead: number;
  emergencyService: boolean;
}

export interface Business {
  id: string;
  owner_id: string;
  slug: string;
  name: string;
  industry: string;
  description: string;
  services: Service[];
  service_areas: string[];
  hours: Hours;
  phone: string;
  email: string;
  website: string;
  pricing_notes: string;
  policies: string;
  booking_prefs: BookingPrefs;
  timezone: string;
  avg_job_value_cents: number;
  calendar_token: string;
  /** CASL sender identification (shown in every email footer) */
  mailing_address: string;
  is_demo: boolean;
  onboarded: boolean;
  created_at: Date;
}

export interface AgentSettings {
  business_id: string;
  personality: string;
  tone: "friendly" | "professional" | "concise";
  signature: string;
  templates: { initial?: string; followup?: string };
  followup_delays_hours: number[];
  max_followups: number;
  custom_instructions: string;
  approval_required: string[];
  auto_send_enabled: boolean;
  auto_send_authorized_at: Date | null;
  auto_send_authorized_by: string | null;
  agent_paused: boolean;
  emergency_stop: boolean;
  model: string | null;
  updated_at: Date;
}

/** Private team note on a lead. Never sent to customers or shown to the AI. */
export interface LeadNote {
  id: string;
  business_id: string;
  lead_id: string;
  author_id: string | null;
  body: string;
  created_at: Date;
}

export interface Lead {
  id: string;
  business_id: string;
  name: string;
  email: string;
  phone: string;
  inquiry: string;
  service_requested: string;
  source: string;
  status: LeadStatus;
  ai_summary: string;
  priority_score: number;
  urgency: Urgency;
  intent: string;
  estimated_value_cents: number;
  won_value_cents: number | null;
  next_action: string;
  next_action_at: Date | null;
  opted_out: boolean;
  opted_out_at: Date | null;
  needs_human: boolean;
  human_reason: string;
  injection_flag: boolean;
  followup_count: number;
  first_response_at: Date | null;
  last_outbound_at: Date | null;
  last_inbound_at: Date | null;
  recovered: boolean;
  lost_reason: string;
  reply_token: string;
  is_demo: boolean;
  created_at: Date;
  updated_at: Date;
}

export type MessageStatus =
  | "received"
  | "pending_approval"
  | "approved"
  | "sent"
  | "simulated"
  | "failed"
  | "rejected"
  | "blocked";

export type MessageKind = "customer" | "initial" | "followup" | "reply" | "booking" | "confirmation" | "manual";

export interface GuardrailFlag {
  code: string;
  message: string;
  excerpt?: string;
}

export interface Message {
  id: string;
  business_id: string;
  lead_id: string;
  direction: "inbound" | "outbound";
  channel: "email" | "sms" | "note";
  kind: MessageKind;
  status: MessageStatus;
  subject: string;
  body: string;
  ai_generated: boolean;
  ai_mode: string;
  guardrail_flags: GuardrailFlag[];
  meta: { slots?: string[]; slotTimes?: string[]; appointmentId?: string; aiError?: string; send_failed?: string; sending_at?: string };
  provider_message_id: string | null;
  error: string | null;
  approved_by: string | null;
  sent_at: Date | null;
  created_at: Date;
}

export interface Appointment {
  id: string;
  business_id: string;
  lead_id: string | null;
  starts_at: Date;
  ends_at: Date;
  status: "held" | "confirmed" | "cancelled" | "completed";
  title: string;
  notes: string;
  created_by: "agent" | "user";
  created_at: Date;
}

export interface Job {
  id: string;
  business_id: string;
  lead_id: string | null;
  type: JobType;
  payload: Record<string, unknown>;
  run_at: Date;
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  attempts: number;
  max_attempts: number;
  last_error: string | null;
  idempotency_key: string;
  locked_at: Date | null;
  finished_at: Date | null;
  created_at: Date;
}

export type JobType = "process_new_lead" | "process_reply" | "send_followup" | "send_message";

export interface AgentEvent {
  id: string;
  business_id: string;
  lead_id: string | null;
  type: string;
  status: "info" | "success" | "warning" | "error" | "action_required";
  title: string;
  detail: Record<string, unknown>;
  created_at: Date;
}
