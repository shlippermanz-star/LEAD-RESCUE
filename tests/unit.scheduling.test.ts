import { describe, expect, it } from "vitest";
import { availableSlots, isWithinHours, nextBusinessMoment, pickSuggestions, zonedParts, zonedTimeToUtc } from "@/lib/agent/scheduling";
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
  it("moves an out-of-hours time to the next opening (follow-ups never at 3 AM)", () => {
    const at = (iso: string) => nextBusinessMoment(new Date(iso), DEFAULT_HOURS, tz).toISOString();
    expect(at("2026-12-15T15:00:00Z")).toBe("2026-12-15T15:00:00.000Z"); // Tue 10am: unchanged
    expect(at("2026-12-15T08:00:00Z")).toBe("2026-12-15T13:00:00.000Z"); // Tue 3am -> Tue 8am
    expect(at("2026-12-15T23:30:00Z")).toBe("2026-12-16T13:00:00.000Z"); // Tue 6:30pm -> Wed 8am
    const sun = nextBusinessMoment(new Date("2026-12-20T15:00:00Z"), DEFAULT_HOURS, tz); // Sunday (closed)
    expect(isWithinHours(sun, DEFAULT_HOURS, tz)).toBe(true);
    expect(zonedParts(sun, tz).weekday).not.toBe("sun");
    const none = new Date("2026-12-15T08:00:00Z");
    expect(nextBusinessMoment(none, {}, tz)).toEqual(none); // no hours configured: unchanged
  });
  it("spreads suggestions across days", () => {
    const now = new Date("2026-12-14T12:00:00Z");
    const picks = pickSuggestions(availableSlots({ hours: DEFAULT_HOURS, prefs, timeZone: tz, busy: [], now, limit: 40 }), tz, 3);
    const days = new Set(picks.map((p) => zonedParts(p.start, tz).day));
    expect(days.size).toBe(3);
  });
});

import { csvCell, toCsv } from "@/lib/csv";
describe("CSV export safety", () => {
  it("quotes commas, quotes and newlines", () => {
    expect(csvCell('He said "hi", then left\nok')).toBe('"He said ""hi"", then left\nok"');
  });
  it("neutralises spreadsheet formulas in customer-controlled text", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csvCell("+1 416 555 0100")).toBe("'+1 416 555 0100");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  });
  it("builds rows with CRLF line endings", () => {
    expect(toCsv(["a", "b"], [[1, null]])).toBe("a,b\r\n1,\r\n");
  });
});

import { sourceLabel } from "@/lib/format";
describe("label lookups", () => {
  it("never return prototype members for odd input", () => {
    expect(sourceLabel("constructor")).toBe("constructor");
    expect(sourceLabel("__proto__")).toBe("  proto  ");
    expect(sourceLabel("google_ads")).toBe(sourceLabel("google_ads"));
  });
});
