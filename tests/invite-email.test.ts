import { afterEach, describe, expect, it, vi } from "vitest";
import { sendInvitationEmail } from "@/lib/team/invite-email";

/** The provider is MOCKED: fetch is stubbed, so nothing ever leaves this machine. */
const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
function live(fail = false) {
  vi.stubEnv("EMAIL_MODE", "live");
  vi.stubEnv("RESEND_API_KEY", "re_test_dummy");
  vi.stubEnv("EMAIL_FROM", "hello@mail.test.invalid");
  vi.stubEnv("APP_URL", "https://app.test.invalid/");
  vi.stubEnv("EMAIL_ALLOWLIST", "");
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> });
    return fail ? new Response("boom", { status: 500 }) : new Response(JSON.stringify({ id: "em_1" }), { status: 200 });
  });
}
const input = { to: "new.tech@test.invalid", token: "tok_abc", businessName: "Maple Plumbing\r\nBcc: x@evil.invalid", role: "admin", isDemo: false };

afterEach(() => { calls.length = 0; vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("team invitation email", () => {
  it("sends one email with the invite link when email is fully configured", async () => {
    live();
    expect(await sendInvitationEmail(input)).toEqual({ sent: true });
    expect(calls).toHaveLength(1);
    const { body, headers } = calls[0];
    expect(body.to).toEqual(["new.tech@test.invalid"]);
    expect(String(body.text)).toContain("https://app.test.invalid/invite/tok_abc");
    expect(String(body.text)).toContain("as an admin");
    expect(String(body.subject)).not.toMatch(/[\r\n]/);
    expect(headers["Idempotency-Key"]).toBe("invite:tok_abc");
  });

  it("never sends for demo workspaces, without config, or outside the allowlist", async () => {
    live();
    expect(await sendInvitationEmail({ ...input, isDemo: true })).toEqual({ sent: false, reason: "demo" });
    vi.stubEnv("EMAIL_ALLOWLIST", "@mycompany.invalid");
    expect(await sendInvitationEmail(input)).toEqual({ sent: false, reason: "allowlist" });
    vi.stubEnv("EMAIL_ALLOWLIST", "");
    vi.stubEnv("APP_URL", "");
    expect(await sendInvitationEmail(input)).toEqual({ sent: false, reason: "not_configured" });
    vi.stubEnv("APP_URL", "https://app.test.invalid");
    vi.stubEnv("EMAIL_MODE", "simulated");
    expect(await sendInvitationEmail(input)).toEqual({ sent: false, reason: "not_configured" });
    expect(calls).toHaveLength(0);
  });

  it("reports a provider failure honestly instead of claiming it was sent", async () => {
    live(true);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sendInvitationEmail(input)).toEqual({ sent: false, reason: "send_failed" });
  });
});
