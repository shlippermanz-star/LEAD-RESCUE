import type { Db } from "../db/client";
import type { Business, BookingPrefs, Hours, Service } from "../types";

export interface BusinessProfileInput {
  name: string;
  industry: string;
  description?: string;
  services?: Service[];
  service_areas?: string[];
  hours?: Hours;
  phone?: string;
  email?: string;
  website?: string;
  pricing_notes?: string;
  policies?: string;
  booking_prefs?: Partial<BookingPrefs>;
  timezone?: string;
  avg_job_value_cents?: number;
  is_demo?: boolean;
}

export const DEFAULT_HOURS: Hours = {
  mon: { open: "08:00", close: "17:00" },
  tue: { open: "08:00", close: "17:00" },
  wed: { open: "08:00", close: "17:00" },
  thu: { open: "08:00", close: "17:00" },
  fri: { open: "08:00", close: "17:00" },
  sat: { open: "09:00", close: "13:00" },
  sun: null,
};

export function slugify(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "business";
}

/** Service-level: creates business + owner membership + default agent settings + trial subscription. */
export async function createBusinessForUser(db: Db, userId: string, p: BusinessProfileInput): Promise<Business> {
  const base = slugify(p.name);
  let slug = base;
  for (let i = 2; (await db.query(`select 1 from businesses where slug = $1`, [slug])).length; i++) slug = `${base}-${i}`;
  const prefs: BookingPrefs = { slotMinutes: 60, leadTimeHours: 4, daysAhead: 10, emergencyService: false, ...(p.booking_prefs ?? {}) };
  const b = (
    await db.query<Business>(
      `insert into businesses(owner_id, slug, name, industry, description, services, service_areas, hours, phone, email, website, pricing_notes, policies, booking_prefs, timezone, avg_job_value_cents, is_demo, onboarded)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,true) returning *`,
      [
        userId,
        slug,
        p.name.trim().slice(0, 120),
        p.industry,
        p.description ?? "",
        JSON.stringify(p.services ?? []),
        JSON.stringify(p.service_areas ?? []),
        JSON.stringify(p.hours ?? DEFAULT_HOURS),
        p.phone ?? "",
        p.email ?? "",
        p.website ?? "",
        p.pricing_notes ?? "",
        p.policies ?? "",
        JSON.stringify(prefs),
        p.timezone ?? "America/Toronto",
        p.avg_job_value_cents ?? 45000,
        Boolean(p.is_demo),
      ],
    )
  )[0];
  await db.query(`insert into memberships(business_id, user_id, role) values ($1,$2,'owner')`, [b.id, userId]);
  await db.query(`insert into agent_settings(business_id) values ($1) on conflict do nothing`, [b.id]);
  await db.query(`insert into subscriptions(business_id, plan, status) values ($1,'trial','trialing') on conflict do nothing`, [b.id]);
  return b;
}
