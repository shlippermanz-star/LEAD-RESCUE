import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { asService, asUser } from "@/lib/db/client";
import { acceptInvitation, createInvitation } from "@/lib/team/invitations";
import { createBusiness, createUser, freshDb } from "./helpers";

let owner = "", member = "", outsider = "", bizId = "", otherBiz = "", leadId = "", otherLead = "";

const insertNote = (uid: string, biz: string, lead: string, author: string, body = "Gate code 4412") =>
  asUser(uid, (db) => db.query<{ id: string }>(`insert into lead_notes (business_id, lead_id, author_id, body) values ($1,$2,$3,$4) returning id`, [biz, lead, author, body]));

beforeAll(async () => {
  await freshDb();
  owner = await createUser("notes-owner@test.invalid");
  bizId = (await createBusiness(owner)).id;
  member = await createUser("notes-member@test.invalid");
  const { token } = await createInvitation(owner, bizId, { email: "notes-member@test.invalid", role: "member" });
  await acceptInvitation({ id: member, email: "notes-member@test.invalid" }, token);
  outsider = await createUser("notes-outsider@test.invalid");
  otherBiz = (await createBusiness(outsider)).id;
  leadId = (await asService((db) => db.query<{ id: string }>(`insert into leads(business_id, name, email, inquiry, source) values ($1,'Note Lead (TEST)','nl@test.invalid','Furnace','website') returning id`, [bizId])))[0].id;
  otherLead = (await asService((db) => db.query<{ id: string }>(`insert into leads(business_id, name, email, inquiry, source) values ($1,'Other Lead (TEST)','ol@test.invalid','Roof','website') returning id`, [otherBiz])))[0].id;
});

describe("private team notes", () => {
  it("members add and read notes on their own business's leads; outsiders see nothing", async () => {
    await insertNote(member, bizId, leadId, member, "Dog in the yard");
    await insertNote(owner, bizId, leadId, owner, "Prefers mornings");
    expect(await asUser(owner, (db) => db.query(`select 1 from lead_notes where lead_id = $1`, [leadId]))).toHaveLength(2);
    expect(await asUser(member, (db) => db.query(`select 1 from lead_notes where lead_id = $1`, [leadId]))).toHaveLength(2);
    expect(await asUser(outsider, (db) => db.query(`select 1 from lead_notes`))).toHaveLength(0);
  });

  it("the database refuses forged authors, foreign businesses and mismatched leads", async () => {
    // Writing a note "as" someone else.
    await expect(insertNote(member, bizId, leadId, owner)).rejects.toThrow();
    // Writing into a business you're not part of.
    await expect(insertNote(outsider, bizId, leadId, outsider)).rejects.toThrow();
    // Your own business id, but another business's lead.
    await expect(insertNote(outsider, otherBiz, leadId, outsider)).rejects.toThrow();
    await expect(insertNote(member, bizId, otherLead, member)).rejects.toThrow();
    // Empty and oversized notes.
    await expect(insertNote(member, bizId, leadId, member, "")).rejects.toThrow();
    await expect(insertNote(member, bizId, leadId, member, "x".repeat(2001))).rejects.toThrow();
  });

  it("members delete only their own notes; owners and admins can delete any; nobody can edit", async () => {
    const ownerNote = (await insertNote(owner, bizId, leadId, owner, "Owner only"))[0].id;
    const memberNote = (await insertNote(member, bizId, leadId, member, "Member note"))[0].id;
    expect(await asUser(member, (db) => db.query(`delete from lead_notes where id = $1 returning id`, [ownerNote]))).toHaveLength(0);
    expect(await asUser(outsider, (db) => db.query(`delete from lead_notes where id = $1 returning id`, [memberNote]))).toHaveLength(0);
    await expect(asUser(member, (db) => db.query(`update lead_notes set body = 'changed' where id = $1`, [memberNote]))).rejects.toThrow();
    expect(await asUser(member, (db) => db.query(`delete from lead_notes where id = $1 returning id`, [memberNote]))).toHaveLength(1);
    expect(await asUser(owner, (db) => db.query(`delete from lead_notes where id = $1 returning id`, [ownerNote]))).toHaveLength(1);
  });

  it("notes disappear with the lead", async () => {
    await insertNote(owner, bizId, leadId, owner, "Will be deleted");
    await asService((db) => db.query(`delete from leads where id = $1`, [leadId]));
    expect(await asService((db) => db.query(`select 1 from lead_notes where lead_id = $1`, [leadId]))).toHaveLength(0);
  });

  it("the AI agent code never reads team notes", () => {
    const dir = join(process.cwd(), "src/lib/agent");
    for (const f of readdirSync(dir)) expect(readFileSync(join(dir, f), "utf8"), f).not.toMatch(/lead_notes/);
  });
});
