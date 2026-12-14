import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { buildIcs } from "@/lib/ics";
import { GET } from "@/app/api/calendar/[token]/route";
import { createBusiness, createUser, freshDb } from "./helpers";

describe("calendar feed", () => {
  it("escapes text and folds long lines per RFC 5545", () => {
    const ics = buildIcs("Cal", [{ uid: "a", start: new Date("2026-12-15T15:00:00Z"), end: new Date("2026-12-15T17:00:00Z"), title: "Drain, cleaning; test\nline", status: "TENTATIVE", description: "x".repeat(200) }]);
    expect(ics).toContain("SUMMARY:Drain\\, cleaning\; test\\nline");
    expect(ics).toContain("DTSTART:20261215T150000Z");
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });

  let token = "";
  let other = "";
  beforeAll(async () => {
    await freshDb();
    const b = await createBusiness(await createUser("cal-owner@test.invalid"));
    const o = await createBusiness(await createUser("cal-other@test.invalid"), { name: "Other Cal Co (TEST)" });
    await asService(async (db) => {
      await db.query(`insert into appointments(business_id, starts_at, ends_at, status, title, created_by) values ($1, now() + interval '1 day', now() + interval '1 day 2 hours', 'held', 'Drain cleaning — Pat', 'agent')`, [b.id]);
      await db.query(`insert into appointments(business_id, starts_at, ends_at, status, title, created_by) values ($1, now() + interval '1 day', now() + interval '1 day 2 hours', 'confirmed', 'SECRET OTHER BUSINESS', 'user')`, [o.id]);
      token = (await db.query<{ calendar_token: string }>(`select calendar_token from businesses where id = $1`, [b.id]))[0].calendar_token;
      other = (await db.query<{ calendar_token: string }>(`select calendar_token from businesses where id = $1`, [o.id]))[0].calendar_token;
    });
  });

  it("serves only the token owner's appointments, marks holds as tentative", async () => {
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(token).not.toBe(other);
    const res = await GET(new Request(`http://t/api/calendar/${token}.ics`), { params: Promise.resolve({ token: `${token}.ics` }) });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain("HOLD (not confirmed): Drain cleaning — Pat");
    expect(body).toContain("STATUS:TENTATIVE");
    expect(body).not.toContain("SECRET OTHER BUSINESS");
  });

  it("returns 404 for unknown or malformed tokens", async () => {
    for (const t of ["nope", "a".repeat(64), "../../etc"]) {
      const res = await GET(new Request(`http://t/api/calendar/${t}`), { params: Promise.resolve({ token: t }) });
      expect(res.status).toBe(404);
    }
  });
});
