import { beforeAll, describe, expect, it } from "vitest";
import { asService, asUser } from "@/lib/db/client";
import { acceptInvitation, createInvitation, lookupInvitation, removeMember, revokeInvitation, safeNext } from "@/lib/team/invitations";
import { createBusiness, createUser, freshDb } from "./helpers";

let owner = "";
let bizId = "";
const email = (id: string) => asService(async (db) => (await db.query<{ email: string }>(`select email from auth.users where id = $1`, [id]))[0].email);

beforeAll(async () => {
  await freshDb();
  owner = await createUser("owner-team@test.invalid");
  bizId = (await createBusiness(owner)).id;
  await asService((db) => db.query(`insert into leads(business_id, name, email, inquiry, source) values ($1,'Lead One (TEST)','l1@test.invalid','Leaky tap','website')`, [bizId]));
});

describe("team invitations", () => {
  it("owner invites; the invited person (and only them) can accept once and then sees the shared leads", async () => {
    const { token } = await createInvitation(owner, bizId, { email: "Dispatch@Test.invalid", role: "member" });
    expect((await lookupInvitation(token))?.status).toBe("valid");

    const stranger = await createUser("stranger@test.invalid");
    await expect(acceptInvitation({ id: stranger, email: await email(stranger) }, token)).rejects.toThrow(/This invitation is for/);

    const dispatcher = await createUser("dispatch@test.invalid");
    expect(await asUser(dispatcher, (db) => db.query(`select 1 from leads`))).toHaveLength(0);
    await acceptInvitation({ id: dispatcher, email: "dispatch@test.invalid" }, token);
    expect(await asUser(dispatcher, (db) => db.query(`select 1 from leads where business_id = $1`, [bizId]))).toHaveLength(1);
    expect((await lookupInvitation(token))?.status).toBe("used");
    await expect(acceptInvitation({ id: dispatcher, email: "dispatch@test.invalid" }, token)).rejects.toThrow(/expired|revoked|already used/);

    // A plain member can read the business but the database refuses profile changes (owner/admin only).
    expect(await asUser(dispatcher, (db) => db.query(`select name from businesses where id = $1`, [bizId]))).toHaveLength(1);
    const changed = await asUser(dispatcher, (db) => db.query(`update businesses set name = 'Hijacked' where id = $1 returning id`, [bizId]));
    expect(changed).toHaveLength(0);
    expect((await asService((db) => db.query<{ name: string }>(`select name from businesses where id = $1`, [bizId])))[0].name).not.toBe("Hijacked");
    // ...while the owner still can.
    expect(await asUser(owner, (db) => db.query(`update businesses set description = description where id = $1 returning id`, [bizId]))).toHaveLength(1);

    // A plain member cannot invite others or remove people.
    await expect(createInvitation(dispatcher, bizId, { email: "x@test.invalid", role: "admin" })).rejects.toThrow(/Only owners and admins/);
    await expect(removeMember(dispatcher, bizId, owner)).rejects.toThrow(/Only the owner/);

    // Owner removes the member: access is gone immediately.
    await removeMember(owner, bizId, dispatcher);
    expect(await asUser(dispatcher, (db) => db.query(`select 1 from leads where business_id = $1`, [bizId]))).toHaveLength(0);
  });

  it("revoked and expired invitations cannot be used; re-inviting replaces the old link", async () => {
    const a = await createInvitation(owner, bizId, { email: "tech@test.invalid", role: "member" });
    const b = await createInvitation(owner, bizId, { email: "tech@test.invalid", role: "admin" });
    expect((await lookupInvitation(a.token))?.status).toBe("revoked");
    const tech = await createUser("tech@test.invalid");
    const inv = await asService(async (db) => (await db.query<{ id: string }>(`select id from invitations where token = $1`, [b.token]))[0]);
    await revokeInvitation(owner, bizId, inv.id);
    await expect(acceptInvitation({ id: tech, email: "tech@test.invalid" }, b.token)).rejects.toThrow();

    const c = await createInvitation(owner, bizId, { email: "tech@test.invalid", role: "member" });
    await asService((db) => db.query(`update invitations set expires_at = now() - interval '1 minute' where token = $1`, [c.token]));
    expect((await lookupInvitation(c.token))?.status).toBe("expired");
    await expect(acceptInvitation({ id: tech, email: "tech@test.invalid" }, c.token)).rejects.toThrow();
  });

  it("users of another business cannot see this business's invitations or tokens", async () => {
    await createInvitation(owner, bizId, { email: "someone@test.invalid", role: "member" });
    const other = await createUser("other-owner@test.invalid");
    await createBusiness(other, { name: "Other Co (TEST)" });
    expect(await asUser(other, (db) => db.query(`select token from invitations where business_id = $1`, [bizId]))).toHaveLength(0);
    await expect(createInvitation(other, bizId, { email: "y@test.invalid", role: "member" })).rejects.toThrow();
  });

  it("only allows internal invite links as post-login redirects", () => {
    expect(safeNext("/invite/" + "a".repeat(64))).toBe("/invite/" + "a".repeat(64));
    for (const bad of ["https://evil.example", "//evil.example", "/app/../../evil", "/invite/abc", null]) expect(safeNext(bad)).toBeNull();
  });
});
