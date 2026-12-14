import { asService, createPgliteDriver, createPostgresDriver, setDriverForTests } from "@/lib/db/client";
import { createBusinessForUser, type BusinessProfileInput } from "@/lib/data/business";
import type { Business } from "@/lib/types";

/**
 * Default: a brand-new in-memory Postgres (PGlite) per test file.
 * With TEST_DATABASE_URL set: the real Postgres server via the production driver (postgres.js),
 * wiped clean between test files. See tests/setup-real-postgres.sh.
 */
export async function freshDb() {
  const url = process.env.TEST_DATABASE_URL;
  if (url) {
    setDriverForTests(createPostgresDriver(url));
    await asService(async (db) => {
      await db.query(`truncate auth.users, public.rate_limits, public.processed_webhooks cascade`);
    });
    return;
  }
  setDriverForTests(createPgliteDriver(undefined)); // in-memory Postgres
  await asService(async () => undefined);
}

export async function createUser(email: string): Promise<string> {
  return asService(async (db) => (await db.query<{ id: string }>(`insert into auth.users(email, encrypted_password) values ($1,'x') returning id`, [email]))[0].id);
}

export const TEST_BIZ: BusinessProfileInput = {
  name: "Test Plumbing Co (TEST)",
  industry: "plumbing",
  description: "Residential plumbing in Toronto.",
  services: [
    { name: "Plumbing repair", description: "Leaks, pipes, fixtures" },
    { name: "Drain cleaning", priceInfo: "Drain cleaning starts at $149 for the first drain" },
    { name: "Water heater install" },
  ],
  service_areas: ["Toronto", "North York", "Etobicoke"],
  phone: "(416) 555-0100",
  email: "office@test-plumbing.invalid",
  pricing_notes: "Service call fee is $89, applied to the repair if you go ahead.",
  policies: "",
  booking_prefs: { slotMinutes: 120, leadTimeHours: 2, daysAhead: 14, emergencyService: true },
};

export async function createBusiness(userId: string, p: Partial<BusinessProfileInput> = {}): Promise<Business> {
  return asService((db) => createBusinessForUser(db, userId, { ...TEST_BIZ, ...p }));
}
