import { asService, createPgliteDriver, setDriverForTests } from "@/lib/db/client";
import { createBusinessForUser, type BusinessProfileInput } from "@/lib/data/business";
import type { Business } from "@/lib/types";

export async function freshDb() {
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
