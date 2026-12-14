import { describe, expect, it } from "vitest";
import { stripQuotedReply } from "@/lib/email/reply";

describe("stripQuotedReply", () => {
  it("drops a one-line Gmail header and quoted text", () => {
    expect(stripQuotedReply("Option 2 works.\n\nOn Mon, Dec 14, 2026 at 9:00 AM Test Co wrote:\n> Here are some times")).toBe("Option 2 works.");
  });
  it("handles Gmail's header wrapped onto two lines", () => {
    const t = "Tuesday morning is best.\n\nOn Mon, Dec 14, 2026 at 9:00 AM Test Plumbing Co (TEST) <office@test.invalid>\nwrote:\n\n> Hi Sam";
    expect(stripQuotedReply(t)).toBe("Tuesday morning is best.");
  });
  it("handles Outlook dividers and mobile signatures", () => {
    expect(stripQuotedReply("Yes please book it\n\n________________________________\nFrom: Test Co\nSent: Monday")).toBe("Yes please book it");
    expect(stripQuotedReply("Sounds good\n\nSent from my iPhone\n\nOn Mon wrote:")).toBe("Sounds good");
    expect(stripQuotedReply("Ok\n-----Original Message-----\nFrom: x")).toBe("Ok");
  });
  it("handles French reply headers", () => {
    expect(stripQuotedReply("Mardi matin svp\n\nLe lun. 14 déc. 2026, Test Co a écrit :\n> Bonjour")).toBe("Mardi matin svp");
  });
  it("keeps normal text that merely starts with 'On'", () => {
    expect(stripQuotedReply("On second thought, Wednesday is better.\nThanks")).toBe("On second thought, Wednesday is better.\nThanks");
  });
  it("falls back to the full text if everything would be removed", () => {
    expect(stripQuotedReply("> only quoted")).toBe("> only quoted");
  });
});
