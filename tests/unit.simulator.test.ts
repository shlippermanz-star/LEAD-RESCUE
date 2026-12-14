import { describe, expect, it } from "vitest";
import { isEmergency, simulatedAnalyze } from "@/lib/agent/brain-simulated";
import type { BrainContext } from "@/lib/agent/brain-types";

const ctx = (inquiry: string, emergencyService = true) =>
  ({
    business: {
      name: "Test Co (TEST)",
      services: [{ name: "Plumbing repair" }, { name: "Heating repair" }],
      service_areas: ["Toronto"],
      booking_prefs: { slotMinutes: 60, leadTimeHours: 0, daysAhead: 7, emergencyService },
    },
    settings: {},
    lead: { name: "Sam Test", inquiry, service_requested: null },
    history: [],
  }) as unknown as BrainContext;

describe("simulator emergency detection", () => {
  it.each([
    "Our furnace stopped working and it's freezing in here",
    "Pipe burst in the basement, water everywhere!",
    "I smell gas near the stove",
    "Water is leaking through the ceiling",
    "CO alarm keeps going off",
    "Need someone ASAP please",
    "No heat since last night",
  ])("flags: %s", (t) => expect(isEmergency(t)).toBe(true));

  it.each([
    "Not urgent, sometime next month is fine",
    "This isn't an emergency, just a dripping tap",
    "No rush at all — whenever you have an opening",
    "We don't need it done right now, just getting quotes",
    "Looking for a quote to replace our water heater",
    "Non-urgent: gutter cleaning in the spring",
  ])("does not flag: %s", (t) => expect(isEmergency(t)).toBe(false));

  it("still flags a real emergency even when 'not urgent' appears elsewhere", () => {
    expect(isEmergency("Last time it was not urgent but now a pipe burst and there's flooding")).toBe(true);
  });

  it("analysis: not-urgent request gets normal urgency and no emergency intent", () => {
    const a = simulatedAnalyze(ctx("x"), "Not urgent — can someone look at a leaky faucet in the kitchen next week? I'm in Toronto.");
    expect(a.urgency).toBe("normal");
    expect(a.intent).not.toBe("emergency");
  });

  it("analysis: emergency without emergency service is escalated to a human", () => {
    const a = simulatedAnalyze(ctx("x", false), "Burst pipe, flooding the basement!");
    expect(a.urgency).toBe("emergency");
    expect(a.needsHuman).toBe(true);
    expect(a.humanReason).toMatch(/emergency service is not offered/);
  });
});
