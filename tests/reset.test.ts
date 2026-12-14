import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { makeResetToken, resetPasswordWithToken, verifyResetToken } from "@/lib/auth/reset";
import { checkPasswordOrDummy, hashPassword } from "@/lib/auth/password";
import { freshDb } from "./helpers";

let userId = "";
const pw = () => asService(async (db) => (await db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [userId]))[0].encrypted_password);

beforeAll(async () => {
  await freshDb();
  const hash = await hashPassword("old-password-123");
  userId = await asService(async (db) => (await db.query<{ id: string }>(`insert into auth.users(email, encrypted_password) values ('reset@test.invalid', $1) returning id`, [hash]))[0].id);
});

describe("password reset links (local auth)", () => {
  it("a genuine link verifies; tampered, expired or malformed ones don't", async () => {
    const t = makeResetToken(userId, await pw());
    expect(await verifyResetToken(t)).toBe(userId);
    expect(await verifyResetToken(t.slice(0, -2) + (t.endsWith("AA") ? "BB" : "AA"))).toBeNull();
    expect(await verifyResetToken(t, Date.now() + 2 * 3600_000)).toBeNull(); // 1-hour lifetime
    const other = "00000000-0000-4000-8000-000000000000";
    expect(await verifyResetToken(other + t.slice(36))).toBeNull();
    expect(await verifyResetToken("nope")).toBeNull();
  });

  it("resetting sets the new password, and the same link can never be used again", async () => {
    const t = makeResetToken(userId, await pw());
    const user = await resetPasswordWithToken(t, "brand-new-password-456");
    expect(user?.email).toBe("reset@test.invalid");
    expect(await checkPasswordOrDummy("brand-new-password-456", await pw())).toBe(true);
    expect(await checkPasswordOrDummy("old-password-123", await pw())).toBe(false);
    expect(await resetPasswordWithToken(t, "attacker-password-789")).toBeNull(); // single use
    expect(await checkPasswordOrDummy("brand-new-password-456", await pw())).toBe(true);
  });
});

import { passwordVersion } from "@/lib/auth/session";
describe("sessions are tied to the password", () => {
  it("the password fingerprint changes when the password changes, and never contains the hash", async () => {
    const a = await hashPassword("first-password-1");
    const b = await hashPassword("second-password-2");
    expect(passwordVersion(a)).not.toBe(passwordVersion(b));
    expect(passwordVersion(a)).toHaveLength(16);
    expect(a).not.toContain(passwordVersion(a));
  });
});
