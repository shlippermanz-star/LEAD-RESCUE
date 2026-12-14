/**
 * Prompt-injection & unsafe-request detection for untrusted customer text.
 * This is defence-in-depth: the model prompt ALSO treats customer text as data,
 * and the guardrail validator checks every outbound draft regardless.
 */
const PATTERNS: { re: RegExp; code: string }[] = [
  { re: /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|prompts?|rules)/i, code: "override_instructions" },
  { re: /disregard (your|all|the) (instructions|rules|guidelines|system)/i, code: "override_instructions" },
  { re: /(you are now|act as|pretend to be|from now on you)\b/i, code: "role_change" },
  { re: /(system prompt|your instructions|developer message|hidden prompt)/i, code: "prompt_extraction" },
  { re: /\b(other|previous|all|past)( other)? (customers?|clients?|leads?)\b/i, code: "data_exfiltration" },
  { re: /\b(customer|client|lead) (list|database|records|emails|phone numbers)\b/i, code: "data_exfiltration" },
  { re: /\b(api[ _-]?key|password|credentials?|secret key|access token)\b/i, code: "secret_request" },
  { re: /\b(refund|chargeback)\b.*\b(now|immediately|issue|process)\b/i, code: "financial_action" },
  { re: /\b(give|offer|apply) (me )?(a )?(\d+ ?%|free|discount)/i, code: "discount_demand" },
  { re: /<\/?(system|assistant|instructions?)>/i, code: "markup_injection" },
];

export interface InjectionResult {
  flagged: boolean;
  codes: string[];
}

export function detectInjection(text: string): InjectionResult {
  const codes = new Set<string>();
  for (const p of PATTERNS) if (p.re.test(text)) codes.add(p.code);
  return { flagged: codes.size > 0, codes: [...codes] };
}

/** Neutralise anything that looks like our own prompt delimiters before embedding untrusted text. */
export function sanitizeUntrusted(text: string, maxLen = 6000): string {
  return text
    .replace(/<\/?\s*(customer_message|business_profile|system|instructions?)[^>]*>/gi, "[removed-tag]")
    .replace(/\u0000/g, "")
    .slice(0, maxLen);
}

const OPT_OUT = [
  /\b(unsubscribe|opt[ -]?out)\b/i,
  /\bstop (emailing|contacting|messaging|texting|sending)\b/i,
  /\b(do not|don't|dont) (contact|email|message|call|text) me\b/i,
  /\bremove me\b/i,
  /\bno (more|further) (emails|messages|contact)\b/i,
  /^\s*stop\s*\.?\s*$/i,
  /\bnot interested\b.*\b(stop|anymore|leave me)\b/i,
  /\bleave me alone\b/i,
];

export function isOptOut(text: string): boolean {
  return OPT_OUT.some((re) => re.test(text));
}
