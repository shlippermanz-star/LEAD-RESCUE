import { describe, expect, it } from "vitest";
import { isValidTimeZone, parseHHMM, validateHours } from "@/lib/hours";

describe("business hours validation", () => {
  it("accepts real IANA timezones only", () => {
    expect(isValidTimeZone("America/Toronto")).toBe(true);
    expect(isValidTimeZone("America/Vancouver")).toBe(true);
    expect(isValidTimeZone("Mars/Olympus")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
  it("parses 24h times and rejects nonsense", () => {
    expect(parseHHMM("08:30")).toBe(510);
    expect(parseHHMM("24:00")).toBe(1440);
    for (const bad of ["25:00", "08:60", "24:30", "8am", "", "ab:cd"]) expect(parseHHMM(bad), bad).toBeNull();
  });
  it("requires closing after opening, and ignores closed days", () => {
    expect(validateHours({ mon: { open: "08:00", close: "17:00" }, sun: null })).toBeNull();
    expect(validateHours({ tue: { open: "17:00", close: "08:00" } })).toMatch(/Tuesday: closing time must be after opening/);
    expect(validateHours({ wed: { open: "09:00", close: "09:00" } })).toMatch(/Wednesday/);
    expect(validateHours({ thu: { open: "99:00", close: "17:00" } })).toMatch(/Thursday: enter times/);
  });
});
