import type { Hours } from "./types";

/** True if `tz` is an IANA timezone this server understands (e.g. "America/Toronto"). */
export function isValidTimeZone(tz: string): boolean {
  if (!tz || tz.length > 60) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** "08:30" -> 510 minutes after midnight; null if not a real 24h time. "24:00" is allowed as end of day. */
export function parseHHMM(v: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  if (min > 59 || h > 24 || (h === 24 && min !== 0)) return null;
  return h * 60 + min;
}

const DAY_NAMES: Record<string, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };

/** Returns a friendly error for the first invalid day, or null when all open days are valid. */
export function validateHours(hours: Hours): string | null {
  for (const [day, h] of Object.entries(hours)) {
    if (!h) continue;
    const name = Object.hasOwn(DAY_NAMES, day) ? DAY_NAMES[day] : day;
    const open = parseHHMM(h.open), close = parseHHMM(h.close);
    if (open === null || close === null) return `${name}: enter times like 08:00 and 17:00.`;
    if (open === 24 * 60) return `${name}: opening time must be before midnight.`;
    if (close <= open) return `${name}: closing time must be after opening time.`;
  }
  return null;
}
