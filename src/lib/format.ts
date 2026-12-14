export function money(cents: number, opts: { compact?: boolean } = {}) {
  return new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: "CAD",
    maximumFractionDigits: 0,
    notation: opts.compact && cents >= 1_000_000 ? "compact" : "standard",
  }).format(cents / 100);
}

export function timeAgo(d: Date | string | null | undefined): string {
  if (!d) return "—";
  const ms = Date.now() - new Date(d).getTime();
  const abs = Math.abs(ms);
  const fut = ms < 0;
  const m = Math.round(abs / 60000);
  let s: string;
  if (m < 1) return fut ? "in a moment" : "just now";
  if (m < 60) s = `${m}m`;
  else if (m < 60 * 24) s = `${Math.round(m / 60)}h`;
  else if (m < 60 * 24 * 30) s = `${Math.round(m / 1440)}d`;
  else s = `${Math.round(m / 43200)}mo`;
  return fut ? `in ${s}` : `${s} ago`;
}

export function duration(minutes: number | null): string {
  if (minutes === null || Number.isNaN(minutes)) return "—";
  if (minutes < 1) return `${Math.round(minutes * 60)}s`;
  if (minutes < 60) return `${Math.round(minutes)}m`;
  if (minutes < 60 * 24) return `${(minutes / 60).toFixed(1)}h`;
  return `${(minutes / 1440).toFixed(1)}d`;
}

export function dateTime(d: Date | string, tz?: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: tz, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(d));
}

export const SOURCE_LABEL: Record<string, string> = {
  website: "Website form",
  google_ads: "Google Ads",
  facebook: "Facebook",
  referral: "Referral",
  homestars: "HomeStars",
  phone_form: "Call-back form",
  email: "Email",
  manual: "Added manually",
  demo: "Demo simulator",
};
export const sourceLabel = (s: string) => (Object.hasOwn(SOURCE_LABEL, s) ? SOURCE_LABEL[s] : s.replace(/_/g, " "));

/** Lower-case a service name for use mid-sentence, keeping acronyms like AC or HVAC. */
export function serviceInSentence(s: string): string {
  return s.split(/(\s+)/).map((w) => (/^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join("");
}
