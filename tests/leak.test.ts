import { beforeAll, describe, expect, it } from "vitest";
import { asService } from "@/lib/db/client";
import { otherContactsIn } from "@/lib/data/repo";
import { createBusiness, createUser, freshDb } from "./helpers";

let biz = "", other = "";
let current = { id: "", email: "", phone: "" };

beforeAll(async () => {
  await freshDb();
  biz = (await createBusiness(await createUser("leak@test.invalid"))).id;
  other = (await createBusiness(await createUser("leak2@test.invalid"))).id;
  await asService(async (db) => {
    // The OLDEST lead: under the old "last 500 leads" check this one was never protected.
    await db.query(`insert into leads(business_id, name, email, phone, inquiry, source, created_at) values ($1,'Old Timer (TEST)','old.timer@example.invalid','(647) 555-0142','x','website', now() - interval '2 years')`, [biz]);
    await db.query(
      `insert into leads(business_id, name, email, phone, inquiry, source)
       select $1, 'Filler ' || g, 'filler' || g || '@example.invalid', '', 'x', 'website' from generate_series(1, 600) g`,
      [biz],
    );
    // Same customer, second inquiry (shares email/phone with the current lead).
    await db.query(`insert into leads(business_id, name, email, phone, inquiry, source) values ($1,'Sam Repeat (TEST)','sam@example.invalid','416-555-0177','x','website')`, [biz]);
    // A different business with the same contact must not matter.
    await db.query(`insert into leads(business_id, name, email, phone, inquiry, source) values ($1,'Elsewhere (TEST)','elsewhere@example.invalid','905 555 0100','x','website')`, [other]);
    const r = await db.query<{ id: string }>(`insert into leads(business_id, name, email, phone, inquiry, source) values ($1,'Sam Repeat (TEST)','Sam@Example.invalid','(416) 555-0177','x','website') returning id`, [biz]);
    current = { id: r[0].id, email: "Sam@Example.invalid", phone: "(416) 555-0177" };
  });
});

describe("other-customer data leak lookup", () => {
  it("finds ANY other lead's email or phone in a draft, however old and however formatted", async () => {
    const found = await asService((db) => otherContactsIn(db, biz, current, "You could ask OLD.TIMER@example.invalid or call 647.555.0142 for a reference."));
    expect(found).toEqual(expect.arrayContaining(["old.timer@example.invalid", "(647) 555-0142"]));
  });
  it("never reports the customer's own contact details, even from their other inquiries", async () => {
    const found = await asService((db) => otherContactsIn(db, biz, current, "We'll email sam@example.invalid or call 416 555 0177 to confirm."));
    expect(found).toEqual([]);
  });
  it("ignores other businesses and plain text without contact details", async () => {
    expect(await asService((db) => otherContactsIn(db, biz, current, "Call elsewhere@example.invalid or 905-555-0100"))).toEqual([]);
    expect(await asService((db) => otherContactsIn(db, biz, current, "Thanks! Tuesday at 9 works. Service call is $89."))).toEqual([]);
  });
});
