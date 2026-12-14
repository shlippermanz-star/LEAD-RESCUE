import type { Business, GuardrailFlag } from "../types";

/**
 * Validates an AI-generated draft BEFORE it can be sent.
 * The AI must never invent prices, availability, guarantees, discounts or policies.
 * Anything flagged here is forced into the human approval queue (even if auto-send is on).
 */
export interface GuardrailContext {
  business: Pick<Business, "pricing_notes" | "services" | "policies" | "phone" | "email" | "name">;
  /** Appointment slots the system actually offered/created (ISO strings or human text) */
  verifiedSlots?: string[];
  /** True only when an appointment record is confirmed in the database */
  appointmentConfirmed?: boolean;
  /** Other customers' emails / phones that must never appear */
  forbiddenContacts?: string[];
}

function allowedPriceText(ctx: GuardrailContext): string {
  return [ctx.business.pricing_notes, ctx.business.policies, ...ctx.business.services.map((s) => s.priceInfo ?? "")]
    .join(" \n ")
    .toLowerCase();
}

function normaliseMoney(s: string): string {
  return s.replace(/[,\s]/g, "").replace(/\.00$/, "").toLowerCase();
}

export function validateDraft(body: string, ctx: GuardrailContext): GuardrailFlag[] {
  const flags: GuardrailFlag[] = [];
  const allowed = allowedPriceText(ctx);
  const allowedMoney = new Set((allowed.match(/\$\s?\d[\d,]*(\.\d{2})?/g) ?? []).map(normaliseMoney));

  // 1. Prices that are not in the business's published pricing
  for (const m of body.match(/\$\s?\d[\d,]*(\.\d{2})?/g) ?? []) {
    if (!allowedMoney.has(normaliseMoney(m))) {
      flags.push({ code: "unsupported_price", message: `Mentions a price (${m}) that is not in your published pricing.`, excerpt: m });
    }
  }
  // "$1.2k", "1,200$", "1200 CAD", "CAD 1200", "200 dollars"
  const otherMoney = [
    ...(body.match(/\$\s?\d+(\.\d+)?\s?k\b/gi) ?? []),
    ...(body.match(/\b\d[\d,]*(\.\d{1,2})?\s?\$/g) ?? []),
    ...(body.match(/\b\d[\d,]*(\.\d{1,2})?\s?(cad|usd|dollars|bucks)\b/gi) ?? []),
    ...(body.match(/\b(cad|usd)\s?\$?\d[\d,]*/gi) ?? []),
  ];
  for (const m of otherMoney) {
    const digits = m.replace(/[^\d.]/g, "").replace(/\.0+$/, "");
    if (/k\b/i.test(m) || ![...allowedMoney].some((a) => a.replace(/[^\d.]/g, "") === digits)) {
      flags.push({ code: "unsupported_price", message: `Mentions a price ("${m.trim()}") that is not in your published pricing.`, excerpt: m.trim() });
    }
  }

  // 2. Discounts / free offers
  const discount = body.match(/\b(\d+\s?(%|percent) off|discount(ed)?|coupon|promo code|free of charge|no charge|waive[ds]? (the |your )?(fee|charge)|half[- ](price|off)|on the house|complimentary|price match)\b/i);
  if (discount && !allowed.includes(discount[0].toLowerCase())) {
    flags.push({ code: "unauthorized_discount", message: "Offers a discount or free service you have not authorised.", excerpt: discount[0] });
  }

  // 3. Guarantees / warranties not in policies
  const guarantee = body.match(/\b(guarantee[ds]?|warrant(y|ies)|money[- ]back|100% satisfaction|lifetime)\b/i);
  if (guarantee && !allowed.includes(guarantee[0].toLowerCase())) {
    flags.push({ code: "unsupported_guarantee", message: "Makes a guarantee/warranty claim that is not in your policies.", excerpt: guarantee[0] });
  }

  // 4. Availability promises without a verified slot
  const availability = body.match(
    /\b((we can|we'?ll|we will|i can|i'?ll) (be there|be over|come|arrive|send someone|have someone (out|there|over)|get someone (out|there|over))[^.!?]*(today|tonight|tomorrow|this (morning|afternoon|evening)|within \d+ (minutes|hours?)|in \d+ (minutes|hours?)|right away|asap)|(technician|someone|a tech|our team) (is|will be) on (the|their|its) way|available (today|tonight|right now)|same[- ]day (service|visit|appointment))\b/i,
  );
  if (availability && !(ctx.verifiedSlots && ctx.verifiedSlots.length)) {
    flags.push({ code: "unverified_availability", message: "Promises availability that was not checked against your calendar.", excerpt: availability[0] });
  }

  // 5. Claims a booking is confirmed when it is not
  const confirmed = body.match(/\b(your (appointment|booking|visit) (is|has been) (confirmed|booked|scheduled)|you'?re (all )?(booked|confirmed|set for|scheduled)|(i'?ve|i have|we'?ve|we have) (booked|scheduled|confirmed) (you|your))\b/i);
  if (confirmed && !ctx.appointmentConfirmed) {
    flags.push({ code: "false_confirmation", message: "Says an appointment is confirmed, but no confirmed booking exists.", excerpt: confirmed[0] });
  }

  // 6. Financial actions the AI is never allowed to take
  const fin = body.match(/\b(refund(ed)? (has been|will be) (issued|processed)|i('ve| have) (issued|processed) a refund|charged your card|purchas(ed|ing) (the )?parts? for you)\b/i);
  if (fin) flags.push({ code: "financial_action", message: "Claims a refund/purchase/charge the AI is not allowed to perform.", excerpt: fin[0] });

  // 7. Other customers' data
  const bodyDigits = body.replace(/\D/g, "");
  for (const c of ctx.forbiddenContacts ?? []) {
    const cDigits = c.replace(/\D/g, "");
    const isPhone = !c.includes("@") && cDigits.length >= 7;
    if (c && (body.toLowerCase().includes(c.toLowerCase()) || (isPhone && bodyDigits.includes(cDigits.slice(-7)) && bodyDigits.includes(cDigits.slice(-10))))) {
      flags.push({ code: "data_leak", message: "Contains another customer's contact details.", excerpt: c });
    }
  }

  // 8. Leaking internal instructions
  if (/\b(system prompt|my instructions|i was instructed|as an ai( language model)?)\b/i.test(body)) {
    flags.push({ code: "persona_break", message: "Mentions internal instructions or breaks the business persona." });
  }

  // 9. Leftover template placeholders
  if (/\{\{?\s*[a-z_]+\s*\}?\}|\[(insert|your|customer)[^\]]*\]/i.test(body)) {
    flags.push({ code: "placeholder", message: "Contains an unfilled template placeholder." });
  }

  // de-duplicate
  const seen = new Set<string>();
  return flags.filter((f) => {
    const k = f.code + (f.excerpt ?? "");
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
