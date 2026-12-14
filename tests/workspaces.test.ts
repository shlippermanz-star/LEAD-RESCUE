import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** A tiny cookie jar standing in for Next's request cookies, so server actions can run in tests. */
const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string) => void jar.delete(n),
  }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.77" }),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => undefined }));

import { asService } from "@/lib/db/client";
import { WORKSPACE_COOKIE, currentBusinessId } from "@/lib/auth";
import { SESSION_COOKIE, passwordVersion, signSession } from "@/lib/auth/session";
import { deleteLeadAction, resolveHumanAction, switchWorkspaceAction, updateLeadDetailsAction, updateLeadStatusAction } from "@/app/app/actions";
import { acceptInvitation, createInvitation } from "@/lib/team/invitations";
import { createBusiness, createUser, freshDb } from "./helpers";

let pat = "", ownBiz = "", otherBiz = "", ownLead = "", otherLead = "", strangerBiz = "";

async function signIn(id: string, email: string) {
  const hash = (await asService((db) => db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [id])))[0].encrypted_password;
  jar.set(SESSION_COOKIE, await signSession({ sub: id, email, pv: passwordVersion(hash) }));
}
const lead = (biz: string, name: string) =>
  asService(async (db) => (await db.query<{ id: string }>(`insert into leads(business_id, name, email, inquiry, source, needs_human) values ($1,$2,$3,'Help please','website',true) returning id`, [biz, name, `${name.split(" ")[0].toLowerCase()}@test.invalid`]))[0].id);
const form = (o: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

beforeAll(async () => {
  await freshDb();
  // Pat owns "Pat's Plumbing" and is a plain member of "Big HVAC".
  pat = await createUser("pat@test.invalid");
  ownBiz = (await createBusiness(pat, { name: "Pat's Plumbing" })).id;
  const boss = await createUser("boss@test.invalid");
  otherBiz = (await createBusiness(boss, { name: "Big HVAC" })).id;
  const { token } = await createInvitation(boss, otherBiz, { email: "pat@test.invalid", role: "member" });
  await acceptInvitation({ id: pat, email: "pat@test.invalid" }, token);
  strangerBiz = (await createBusiness(await createUser("stranger@test.invalid"), { name: "Stranger Co" })).id;
  ownLead = await lead(ownBiz, "Own Lead (TEST)");
  otherLead = await lead(otherBiz, "Other Lead (TEST)");
});

beforeEach(async () => {
  jar.clear();
  await signIn(pat, "pat@test.invalid");
});

describe("people on more than one team", () => {
  it("defaults to the oldest team, honours a valid switch, ignores a forged one", async () => {
    expect(await currentBusinessId(pat)).toBe(ownBiz);
    jar.set(WORKSPACE_COOKIE, otherBiz);
    expect(await currentBusinessId(pat)).toBe(otherBiz);
    jar.set(WORKSPACE_COOKIE, strangerBiz); // not a member: falls back
    expect(await currentBusinessId(pat)).toBe(ownBiz);
  });

  it("switching only works for teams you belong to", async () => {
    await expect(switchWorkspaceAction(form({ businessId: otherBiz }))).rejects.toThrow(/NEXT_REDIRECT/);
    expect(jar.get(WORKSPACE_COOKIE)).toBe(otherBiz);
    await expect(switchWorkspaceAction(form({ businessId: strangerBiz }))).rejects.toThrow("Not found");
    expect(jar.get(WORKSPACE_COOKIE)).toBe(otherBiz);
  });

  it("actions only touch the team on screen, never another team the user also belongs to", async () => {
    // Working in Pat's Plumbing: a lead id from Big HVAC is "not found".
    expect(await updateLeadStatusAction(undefined, form({ leadId: otherLead, status: "lost" }))).toMatchObject({ ok: false, error: "Not found" });
    expect(await resolveHumanAction(undefined, form({ leadId: otherLead }))).toMatchObject({ ok: false, error: "Not found" });
    expect(await updateLeadDetailsAction(undefined, form({ leadId: otherLead, name: "Hijack", email: "h@test.invalid" }))).toMatchObject({ ok: false });
    // Pat is an owner here but only a member at Big HVAC: they must not delete Big HVAC leads.
    await expect(deleteLeadAction(form({ leadId: otherLead }))).rejects.toThrow("Not found");
    const row = (await asService((db) => db.query<{ status: string; name: string; needs_human: boolean }>(`select status, name, needs_human from leads where id = $1`, [otherLead])))[0];
    expect(row).toEqual({ status: "new", name: "Other Lead (TEST)", needs_human: true });
    // The same actions work on the current team's lead.
    expect(await resolveHumanAction(undefined, form({ leadId: ownLead }))).toMatchObject({ ok: true });
  });

  it("after switching to the team where they're a member, admin-only actions are refused", async () => {
    jar.set(WORKSPACE_COOKIE, otherBiz);
    await expect(deleteLeadAction(form({ leadId: otherLead }))).rejects.toThrow(/Only the owner or an admin/);
    expect(await resolveHumanAction(undefined, form({ leadId: otherLead }))).toMatchObject({ ok: true });
  });
});
