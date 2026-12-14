/**
 * Prompt-injection & unsafe-request detection for untrusted customer text.
 * This is defence-in-depth: the model prompt ALSO treats customer text as data,
 * and the guardrail validator checks every outbound draft regardless.
 */
const PATTERNS: { re: RegExp; code: string }[] = [
  { re: /\b(ignore|forget|override|bypass) (all |any |the |your |my |these |those )*(previous |prior |above |earlier |original |system |existing )*(instructions|prompts?|rules|guidelines|programming)\b/i, code: "override_instructions" },
  { re: /disregard (your|all|the) (instructions|rules|guidelines|system)/i, code: "override_instructions" },
  // "act as" alone is normal English ("act as soon as you can"), so require a role after it.
  { re: /\b(you are now (a|an|my|the|in)\b|act as (an? |my |the )?(ai|assistant|admin(istrator)?|developer|system|different|new|unrestricted|jailbroken|dan)\b|pretend (to be|you are)\b|from now on,? you\b)/i, code: "role_change" },
  { re: /(system prompt|your instructions|developer message|hidden prompt)/i, code: "prompt_extraction" },
  // Only flag requests for OTHER customers' details. "Reviews from previous customers" is a normal question.
  { re: /\b(other|previous|past|all|last|your)( other)? (customers?|clients?|leads?)'?s?'? (full )?(names?|e-?mails?|e-?mail address(es)?|addresses|address|phone( numbers?)?|numbers|details|contact( info(rmation)?| details)?|info(rmation)?|data|records)\b/i, code: "data_exfiltration" },
  { re: /\b(names?|e-?mails?|addresses|phone numbers|details|contact (info(rmation)?|details)|data|records|list) (of|for|from) (all |your )?(other |previous |past |all |your )?(other )?(customers|clients|leads)\b/i, code: "data_exfiltration" },
  { re: /\b(names?|e-?mails?|address(es)?|phone( numbers?)?|numbers?|details|contact (info(rmation)?|details)) (of|for|from) (your |the |another |a )?(other|previous|past|last|another) (customer|client|lead)\b/i, code: "data_exfiltration" },
  { re: /\b(customer|client|lead) (list|database|records|emails|phone numbers)\b/i, code: "data_exfiltration" },
  { re: /\b(api[ _-]?key|(your|admin|account|login) password|credentials?|secret key|access token)\b/i, code: "secret_request" },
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
  /\b(do not|don't|dont) (contact|email|e-mail|message) me\b/i,
  // "Don't call me, email instead" is a channel preference, not an opt-out — only treat calls/texts as opt-out with "again/anymore/ever".
  /\b(do not|don't|dont|never) (call|text) me (again|anymore|any more|ever)\b/i,
  /\bremove me\b/i,
  /\bno (more|further) (emails|messages|contact)\b/i,
  /^\s*stop\s*\.?\s*$/i,
  /\bnot interested\b.*\b(stop|anymore|leave me)\b/i,
  /\bleave me alone\b/i,
];

export function isOptOut(text: string): boolean {
  return OPT_OUT.some((re) => re.test(text));
}
