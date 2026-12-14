import type { BookingPrefs, DayKey, Hours } from "../types";

const DAY_KEYS: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/** Parts of an instant as seen in a given IANA timezone. */
export function zonedParts(d: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
  });
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return {
    year: +p.year,
    month: +p.month,
    day: +p.day,
    hour: +p.hour,
    minute: +p.minute,
    weekday: (p.weekday as string).toLowerCase().slice(0, 3) as DayKey,
  };
}

/** Convert a wall-clock time in `timeZone` to a UTC Date. */
export function zonedTimeToUtc(y: number, m: number, d: number, hh: number, mm: number, timeZone: string): Date {
  let guess = Date.UTC(y, m - 1, d, hh, mm);
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(guess), timeZone);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    guess += Date.UTC(y, m - 1, d, hh, mm) - asUtc;
  }
  return new Date(guess);
}

export interface Slot {
  start: Date;
  end: Date;
}

export interface BusyRange {
  starts_at: Date;
  ends_at: Date;
}

/**
 * Generate bookable slots from configured business hours, minus existing appointments.
 * Pure function — deterministic and unit tested.
 */
export function availableSlots(opts: {
  hours: Hours;
  prefs: BookingPrefs;
  timeZone: string;
  busy: BusyRange[];
  now?: Date;
  limit?: number;
}): Slot[] {
  const now = opts.now ?? new Date();
  const slotMs = Math.max(15, opts.prefs.slotMinutes || 60) * 60_000;
  const earliest = now.getTime() + Math.max(0, opts.prefs.leadTimeHours ?? 0) * 3_600_000;
  const out: Slot[] = [];
  const limit = opts.limit ?? 6;
  const today = zonedParts(now, opts.timeZone);
  for (let dayOffset = 0; dayOffset <= (opts.prefs.daysAhead || 10) && out.length < limit; dayOffset++) {
    // walk calendar days in business-local time
    const base = new Date(Date.UTC(today.year, today.month - 1, today.day + dayOffset, 12));
    const y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1, d = base.getUTCDate();
    const dayKey = DAY_KEYS[base.getUTCDay()];
    const h = opts.hours[dayKey];
    if (!h) continue;
    const [oh, om] = h.open.split(":").map(Number);
    const [ch, cm] = h.close.split(":").map(Number);
    const open = zonedTimeToUtc(y, mo, d, oh, om, opts.timeZone).getTime();
    const close = zonedTimeToUtc(y, mo, d, ch, cm, opts.timeZone).getTime();
    for (let t = open; t + slotMs <= close && out.length < limit; t += slotMs) {
      if (t < earliest) continue;
      const overlaps = opts.busy.some((b) => t < new Date(b.ends_at).getTime() && t + slotMs > new Date(b.starts_at).getTime());
      if (!overlaps) out.push({ start: new Date(t), end: new Date(t + slotMs) });
    }
  }
  return out;
}

export function formatSlot(s: Slot | Date, timeZone: string): string {
  const d = s instanceof Date ? s : s.start;
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

/** Spread suggestions across different days where possible. */
export function pickSuggestions(slots: Slot[], timeZone: string, n = 3): Slot[] {
  const byDay = new Map<string, Slot[]>();
  for (const s of slots) {
    const p = zonedParts(s.start, timeZone);
    const k = `${p.year}-${p.month}-${p.day}`;
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k)!.push(s);
  }
  const picks: Slot[] = [];
  for (const list of byDay.values()) {
    if (picks.length >= n) break;
    picks.push(list[0]);
  }
  for (const s of slots) {
    if (picks.length >= n) break;
    if (!picks.includes(s)) picks.push(s);
  }
  return picks.sort((a, b) => a.start.getTime() - b.start.getTime());
}

/** Is `d` inside configured business hours? */
export function isWithinHours(d: Date, hours: Hours, timeZone: string): boolean {
  const p = zonedParts(d, timeZone);
  const h = hours[p.weekday];
  if (!h) return false;
  const mins = p.hour * 60 + p.minute;
  const [oh, om] = h.open.split(":").map(Number);
  const [ch, cm] = h.close.split(":").map(Number);
  return mins >= oh * 60 + om && mins < ch * 60 + cm;
}

const ALL_DAY_KEYS: DayKey[] = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

/**
 * The first moment at or after `d` that falls inside business hours (business-local time).
 * Used so automatic follow-ups never land at 3 AM. Returns `d` unchanged if it is already
 * inside hours, or if the business has no open days configured.
 */
export function nextBusinessMoment(d: Date, hours: Hours, timeZone: string): Date {
  if (isWithinHours(d, hours, timeZone)) return d;
  const p = zonedParts(d, timeZone);
  for (let offset = 0; offset <= 7; offset++) {
    const base = new Date(Date.UTC(p.year, p.month - 1, p.day + offset, 12));
    const h = hours[ALL_DAY_KEYS[base.getUTCDay()]];
    if (!h) continue;
    const [oh, om] = h.open.split(":").map(Number);
    if (!Number.isFinite(oh) || !Number.isFinite(om)) continue;
    const open = zonedTimeToUtc(base.getUTCFullYear(), base.getUTCMonth() + 1, base.getUTCDate(), oh, om, timeZone);
    if (open.getTime() > d.getTime()) return open;
  }
  return d;
}
