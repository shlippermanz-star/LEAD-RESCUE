import { describe, expect, it } from "vitest";
import { availableSlots, isWithinHours, pickSuggestions, zonedParts, zonedTimeToUtc } from "@/lib/agent/scheduling";
import { DEFAULT_HOURS } from "@/lib/data/business";

const tz = "America/Toronto";
const prefs = { slotMinutes: 60, leadTimeHours: 0, daysAhead: 7, emergencyService: false };

describe("scheduling", () => {
  it("converts wall-clock time in a timezone to UTC (handles EST)", () => {
    const d = zonedTimeToUtc(2026, 12, 15, 9, 0, tz); // EST = UTC-5
    expect(d.toISOString()).toBe("2026-12-15T14:00:00.000Z");
    const s = zonedTimeToUtc(2026, 7, 15, 9, 0, tz); // EDT = UTC-4
    expect(s.toISOString()).toBe("2026-07-15T13:00:00.000Z");
  });
  it("only offers slots inside business hours and never on closed days", () => {
    const now = new Date("2026-12-14T12:00:00Z"); // Monday 7am Toronto
    const slots = availableSlots({ hours: DEFAULT_HOURS, prefs, timeZone: tz, busy: [], now, limit: 200 });
    expect(slots.length).toBeGreaterThan(10);
    for (const s of slots) {
      expect(isWithinHours(s.start, DEFAULT_HOURS, tz)).toBe(true);
      expect(zonedParts(s.start, tz).weekday).not.toBe("sun");
    }
    expect(slots[0].start.toISOString()).toBe("2026-12-14T13:00:00.000Z"); // 8am Monday
  });
  it("skips busy times and respects lead time", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const busy = [{ starts_at: new Date("2026-12-14T13:00:00Z"), ends_at: new Date("2026-12-14T15:00:00Z") }];
    const slots = availableSlots({ hours: DEFAULT_HOURS, prefs: { ...prefs, leadTimeHours: 1 }, timeZone: tz, busy, now });
    expect(slots[0].start.toISOString()).toBe("2026-12-14T15:00:00.000Z");
  });
  it("spreads suggestions across days", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const picks = pickSuggestions(availableSlots({ hours: DEFAULT_HOURS, prefs, timeZone: tz, busy: [], now, limit: 40 }), tz, 3);
    const days = new Set(picks.map((p) => zonedParts(p.start, tz).day));
    expect(days.size).toBe(3);
  });
});
