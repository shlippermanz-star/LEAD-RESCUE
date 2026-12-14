import { z } from "zod";
import type { AgentSettings, Business, Lead, Message } from "../types";

export const INTENTS = [
  "quote_request",
  "emergency",
  "pricing_question",
  "booking",
  "general_question",
  "positive_reply",
  "not_interested",
  "opt_out",
  "complaint",
  "spam",
  "other",
] as const;

export const AnalysisSchema = z.object({
  service: z.string().describe("The service the customer needs, using the business's own service names when one fits"),
  intent: z.enum(INTENTS),
  urgency: z.enum(["low", "normal", "high", "emergency"]),
  summary: z.string().describe("One or two sentence summary for the business owner"),
  priority: z.number().int().min(0).max(100),
  wantsBooking: z.boolean().describe("Customer explicitly wants to schedule a visit/appointment"),
  preferredTimes: z.string().describe("Any dates/times the customer mentioned, verbatim, or empty"),
  chosenSlotIndex: z
    .number()
    .int()
    .nullable()
    .describe("If the customer picked one of the numbered slots previously offered, its 1-based number, else null"),
  qualified: z.boolean().describe("We know the service, location/address area and rough timing"),
  missingInfo: z.array(z.string()).describe("Short list of the key facts still needed to quote or book"),
  needsHuman: z.boolean(),
  humanReason: z.string(),
});
export type Analysis = z.infer<typeof AnalysisSchema>;

export const DraftSchema = z.object({
  subject: z.string(),
  body: z.string(),
});
export type Draft = z.infer<typeof DraftSchema>;

export type DraftPurpose = "initial" | "followup" | "reply" | "booking_offer" | "booking_hold" | "confirmation";

export interface BrainContext {
  business: Business;
  settings: AgentSettings;
  lead: Lead;
  history: Pick<Message, "direction" | "body" | "created_at" | "kind" | "status">[];
}

export interface DraftRequest extends BrainContext {
  analysis: Analysis;
  purpose: DraftPurpose;
  /** Human-readable, numbered slots that were computed from the real calendar */
  slots?: string[];
  /** When purpose = booking_hold or confirmation: the exact slot text */
  appointmentText?: string;
  followupNumber?: number;
  /** Feedback from the guardrail validator on a previous attempt */
  revisionNotes?: string[];
}

export interface Brain {
  mode: "anthropic" | "simulated";
  model: string;
  analyze(ctx: BrainContext, latestCustomerText: string, offeredSlots?: string[]): Promise<Analysis>;
  draft(req: DraftRequest): Promise<Draft>;
}
