import { describe, expect, it } from "vitest";
import { checkPasswordOrDummy, hashPassword } from "@/lib/auth/password";
import { ipFromHeaders } from "@/lib/security";

describe("login hardening", () => {
  it("real hashes verify; a missing account still does a full bcrypt compare and fails", async () => {
    const h = await hashPassword("correct horse battery");
    expect(await checkPasswordOrDummy("correct horse battery", h)).toBe(true);
    expect(await checkPasswordOrDummy("wrong password!!", h)).toBe(false);
    const t = Date.now();
    expect(await checkPasswordOrDummy("anything at all", null)).toBe(false);
    expect(Date.now() - t).toBeGreaterThan(20); // cost-12 bcrypt, not an instant "no such user"
  });
  it("client IP prefers the platform header and is length-capped", () => {
    const h = new Headers({ "x-vercel-forwarded-for": "203.0.113.9", "x-forwarded-for": "6.6.6.6" });
    expect(ipFromHeaders(h)).toBe("203.0.113.9");
    expect(ipFromHeaders(new Headers({ "x-forwarded-for": "198.51.100.1, 10.0.0.1" }))).toBe("198.51.100.1");
    expect(ipFromHeaders(new Headers({ "x-forwarded-for": "x".repeat(500) })).length).toBe(64);
    expect(ipFromHeaders(new Headers())).toBe("unknown");
  });
});
