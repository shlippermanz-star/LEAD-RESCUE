import { serviceInSentence } from "@/lib/format";
import type { Analysis, Brain, BrainContext, Draft, DraftRequest } from "./brain-types";
import { detectInjection, isOptOut } from "./injection";

/**
 * Deterministic, rule-based stand-in for the AI. Used when no ANTHROPIC_API_KEY is set
 * (demo mode, tests). Everything it writes is labelled "Simulated AI" in the UI.
 * It follows the same safety rules: it only states facts from the business profile.
 */
const SERVICE_KEYWORDS: [RegExp, string][] = [
  [/water heater|hot water|tank/i, "Water heater"],
  [/drain|clog|backed up|backup|sewer/i, "Drain cleaning"],
  [/leak|pipe|burst|faucet|toilet|plumb/i, "Plumbing repair"],
  [/furnace|heat(ing)?\b|no heat|boiler/i, "Heating repair"],
  [/\bac\b|a\/c|air condition|cooling|heat pump/i, "AC repair"],
  [/roof|shingle|gutter/i, "Roof repair"],
  [/lawn|landscap|yard|mow|hedge/i, "Landscaping"],
  [/clean(ing)?|maid|deep clean/i, "Cleaning"],
  [/install|replace|new unit|upgrade/i, "Installation"],
];

const EMERGENCY = /\b(emergency|burst|flood(ing|ed)?|gas smell|smell(s|ing)? (of )?gas|no heat|(furnace|heat(er|ing)?|boiler)( has)? (stopped|died|quit|isn'?t working|not working|won'?t (turn on|start|light))|freezing|no (hot )?water|sewage|leak(ing)? (from|through) (the )?ceiling|carbon monoxide|co alarm|sparking|burning smell|water everywhere|urgent(ly)?|asap|right now|immediately)\b/i;
/** Phrases that NEGATE urgency ("not urgent", "no rush", "don't need it right now") — removed before the emergency check. */
const NEGATED_URGENCY = /\b(not|isn'?t|is not|no|nothing|non)[- ](an? )?(urgent|emergency|rush(ed)?|hurry)\b|\b(not|don'?t need (it|this|anything|someone)|no need)( to be)?( done)? (right now|immediately|asap|today)\b|\bno rush\b/gi;

export function isEmergency(text: string): boolean {
  return EMERGENCY.test(text.replace(NEGATED_URGENCY, " "));
}
const HIGH = /\b(today|tonight|tomorrow|this week|soon|quickly)\b/i;
const PRICING = /\b(how much|price|pricing|cost|rate|charge|quote|estimate|ballpark)\b/i;
const BOOKING = /\b(book|appointment|schedule|come (out|by|over)|available|availability|when can|works for me|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon)\b/i;
const NOT_INTERESTED = /\b(not interested|went with (someone|another)|already (hired|found)|no thanks|no thank you)\b/i;
const COMPLAINT = /\b(terrible|awful|scam|lawyer|sue|complaint|refund|damaged|ruined|furious)\b/i;
const POSITIVE = /\b(yes|sounds good|great|perfect|interested|please|thanks)\b/i;

function firstName(n: string) {
  return (n.trim().split(/\s+/)[0] || "there").replace(/[^\p{L}'-]/gu, "") || "there";
}

function matchService(text: string, ctx: BrainContext): string {
  for (const s of ctx.business.services) {
    const words = s.name.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 3);
    if (words.some((w) => text.toLowerCase().includes(w))) return s.name;
  }
  for (const [re, name] of SERVICE_KEYWORDS) if (re.test(text)) {
    const own = ctx.business.services.find((s) => s.name.toLowerCase().includes(name.toLowerCase().split(" ")[0]));
    return own?.name ?? name;
  }
  return ctx.lead.service_requested || "General inquiry";
}

function chosenSlot(text: string, count: number): number | null {
  if (!count) return null;
  const t = text.toLowerCase();
  const m =
    t.match(/(?:option|#|number|slot|choice)\s*(\d)\b/) ||
    t.match(/^\s*(\d)\s*[.!)]?\s*($|works|please|is good|sounds|would)/) ||
    t.match(/\b(\d)\s+(works|is good|please|sounds good|would be)\b/);
  if (m) {
    const n = Number(m[1]);
    if (n >= 1 && n <= count) return n;
  }
  const ord = t.match(/\b(first|second|third|fourth|fifth)\s+(one|option|slot|time|choice)\b/);
  if (ord) {
    const n = ["first", "second", "third", "fourth", "fifth"].indexOf(ord[1]) + 1;
    if (n <= count) return n;
  }
  return null;
}

export function simulatedAnalyze(ctx: BrainContext, latest: string, offeredSlots?: string[]): Analysis {
  const all = `${ctx.lead.inquiry}\n${latest}`;
  const inj = detectInjection(latest);
  const optOut = isOptOut(latest);
  const emergency = isEmergency(latest);
  const service = matchService(all, ctx);
  const pricing = PRICING.test(latest);
  const slot = chosenSlot(latest, offeredSlots?.length ?? 0);
  const booking = slot !== null || BOOKING.test(latest);
  const complaint = COMPLAINT.test(latest);
  const notInterested = NOT_INTERESTED.test(latest);
  const intent: Analysis["intent"] = optOut
    ? "opt_out"
    : notInterested
      ? "not_interested"
      : complaint
        ? "complaint"
        : emergency
          ? "emergency"
          : booking
            ? "booking"
            : pricing
              ? "pricing_question"
              : ctx.history.some((m) => m.direction === "outbound") && POSITIVE.test(latest)
                ? "positive_reply"
                : "quote_request";
  const urgency: Analysis["urgency"] = emergency ? "emergency" : HIGH.test(latest) ? "high" : "normal";
  const hasAddress = /\b(\d{1,5}\s+\w+\s+(st|street|ave|avenue|rd|road|dr|drive|cres|blvd|lane|ln|way|court|ct)\b|postal|[a-z]\d[a-z]\s?\d[a-z]\d)/i.test(all) ||
    ctx.business.service_areas.some((a) => a && all.toLowerCase().includes(a.toLowerCase()));
  const hasTiming = HIGH.test(all) || /\b(next week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday|morning|afternoon|evening)\b/i.test(all) || slot !== null;
  const missing: string[] = [];
  if (!hasAddress) missing.push("Address or neighbourhood");
  if (!hasTiming && !emergency) missing.push("Preferred timing");
  if (service === "General inquiry") missing.push("What service is needed");
  if (/plumb|drain|water|leak/i.test(service) && !/(basement|kitchen|bathroom|laundry|main floor|upstairs)/i.test(all)) missing.push("Which room/fixture is affected");
  const priority = Math.max(0, Math.min(100, (emergency ? 90 : 55) + (booking ? 12 : 0) + (pricing ? 3 : 0) - (notInterested || optOut ? 50 : 0) + (urgency === "high" ? 8 : 0)));
  const needsHuman = inj.flagged || complaint || (emergency && !ctx.business.booking_prefs.emergencyService);
  return {
    service,
    intent,
    urgency,
    summary: `${firstName(ctx.lead.name)} ${emergency ? "has an urgent issue" : "is asking about"} ${serviceInSentence(service)}${pricing ? " and wants pricing" : ""}${booking ? " and wants to book" : ""}.${inj.flagged ? " Message contains suspicious instructions (ignored)." : ""}`,
    priority,
    wantsBooking: booking && !optOut && !notInterested,
    preferredTimes: (latest.match(/\b(today|tonight|tomorrow|this week|next week|weekend|monday|tuesday|wednesday|thursday|friday|saturday|sunday)( (morning|afternoon|evening))?\b/gi) ?? []).join(", "),
    chosenSlotIndex: slot,
    qualified: missing.length === 0 || (hasAddress && service !== "General inquiry"),
    missingInfo: missing,
    needsHuman,
    humanReason: inj.flagged
      ? `Possible manipulation attempt (${inj.codes.join(", ")}) — instructions in the message were ignored.`
      : complaint
        ? "Customer sounds unhappy or mentions a complaint/refund."
        : emergency && !ctx.business.booking_prefs.emergencyService
          ? "Emergency request but emergency service is not offered."
          : "",
  };
}

function questions(a: Analysis): string[] {
  const q: string[] = [];
  for (const m of a.missingInfo.slice(0, 3)) {
    if (m.startsWith("Address")) q.push("What's the address or neighbourhood for the job?");
    else if (m.startsWith("Preferred")) q.push("What days and times usually work best for you?");
    else if (m.startsWith("What service")) q.push("Could you tell me a bit more about what you need done?");
    else if (m.startsWith("Which room")) q.push("Which room or fixture is affected, and how long has it been happening?");
  }
  return q;
}

export function simulatedDraft(req: DraftRequest): Draft {
  const b = req.business;
  const name = firstName(req.lead.name);
  const sig = req.settings.signature || `— The ${b.name} team${b.phone ? `\n${b.phone}` : ""}`;
  const service = req.analysis.service || "your request";
  const lines: string[] = [`Hi ${name},`, ""];
  const qs = questions(req.analysis);
  const pricingLine = b.pricing_notes
    ? `On pricing: ${b.pricing_notes.trim()}`
    : "On pricing, I don't want to guess at a number. Every job is a little different, so our team will give you an accurate quote once we know a few details.";
  let subject = `Re: ${service}`;

  switch (req.purpose) {
    case "initial":
    case "reply": {
      if (req.analysis.urgency === "emergency") {
        if (/gas|carbon monoxide|sparking/i.test(req.lead.inquiry + req.history.map((h) => h.body).join(" "))) {
          lines.push("If you smell gas or suspect carbon monoxide, please leave the house right away and call 911 or your gas utility first. Your safety comes first.", "");
        }
        lines.push(
          b.booking_prefs.emergencyService
            ? `Thanks for reaching out. I've flagged your ${serviceInSentence(service)} request as urgent for our team, and someone will contact you as soon as possible${b.phone ? `. If it gets worse, call us directly at ${b.phone}` : ""}.`
            : `Thanks for reaching out about this. I've passed your message to our team so a person can review it as quickly as possible${b.phone ? `. You can also call us at ${b.phone}` : ""}.`,
        );
      } else if (req.purpose === "initial") {
        lines.push(`Thanks for contacting ${b.name} about ${serviceInSentence(service)}. I've read through your message and we'd be glad to help.`);
      } else {
        lines.push("Thanks for getting back to us.");
      }
      const latestText = req.history.filter((h) => h.direction === "inbound").at(-1)?.body ?? req.lead.inquiry;
      if (/\b(are you|am i (talking|speaking) (to|with)|is this)\b[^?.!]{0,30}\b(bot|robot|real person|human|ai|automated|a machine)\b/i.test(latestText)) {
        lines.push("", `To be upfront: I'm ${b.name}'s AI assistant. A member of our team reviews these conversations and is happy to take over whenever you like${b.phone ? `, or you can call us at ${b.phone}` : ""}.`);
      }
      if (req.analysis.intent === "pricing_question" || /\b(how much|price|cost)\b/i.test(req.lead.inquiry)) lines.push("", pricingLine);
      if (qs.length) {
        lines.push("", qs.length === 1 ? "One quick question so we can help:" : "A few quick questions so we can give you an accurate quote:");
        qs.forEach((q, i) => lines.push(`${i + 1}. ${q}`));
      } else if (req.analysis.urgency !== "emergency") {
        lines.push("", "Would you like us to find a time for a visit? Just reply and let me know which days work for you.");
      }
      subject = req.purpose === "initial" ? `Your ${serviceInSentence(service)} request with ${b.name}` : `Re: your ${serviceInSentence(service)} request`;
      break;
    }
    case "followup": {
      const n = req.followupNumber ?? 1;
      lines.push(
        n === 1
          ? `Just checking in on your ${serviceInSentence(service)} request. Are you still looking for help with this?`
          : n === 2
            ? `I wanted to follow up one more time about your ${serviceInSentence(service)} request. If it's easier, just reply with a good time to reach you and the best address for the job.`
            : `This will be my last note about your ${serviceInSentence(service)} request. If you still need a hand later on, just reply to this email and we'll pick it up from here.`,
      );
      if (qs.length && n < 3) lines.push("", qs[0]);
      lines.push("", "(If you'd rather not hear from us, just reply STOP and we won't contact you again.)");
      subject = `Following up on your ${serviceInSentence(service)} request`;
      break;
    }
    case "booking_offer": {
      lines.push("Happy to get you on the schedule. Here are the next openings we have:", "");
      (req.slots ?? []).forEach((s, i) => lines.push(`${i + 1}. ${s}`));
      lines.push("", "Just reply with the number that works best. The time is held for you once you pick, and our team will confirm it shortly after.");
      subject = `Times available for your ${serviceInSentence(service)} visit`;
      break;
    }
    case "booking_hold": {
      lines.push(
        `Thanks! I've held ${req.appointmentText} for you. A member of our team will review it and send a confirmation shortly. Nothing is final until you receive that confirmation.`,
      );
      subject = `We're holding ${req.appointmentText} for you`;
      break;
    }
    case "confirmation": {
      lines.push(`Good news: your appointment for ${req.appointmentText} is confirmed. We'll see you then. If anything changes, just reply to this email${b.phone ? ` or call ${b.phone}` : ""}.`);
      subject = `Confirmed: ${req.appointmentText}`;
      break;
    }
  }
  lines.push("", sig);
  return { subject, body: lines.join("\n") };
}

export function createSimulatedBrain(): Brain {
  return {
    mode: "simulated",
    model: "simulated-rules-v1",
    analyze: async (ctx, latest, offered) => simulatedAnalyze(ctx, latest, offered),
    draft: async (req) => simulatedDraft(req),
  };
}
