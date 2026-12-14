"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isValidTimeZone, validateHours } from "@/lib/hours";
import { getCurrentUser, signIn, signOut, signUp, setLocalSession, clientIp } from "@/lib/auth";
import { asService } from "@/lib/db/client";
import { createBusinessForUser } from "@/lib/data/business";
import { createDemoWorkspace } from "@/lib/demo/seed";
import { rateLimit } from "@/lib/rate-limit";
import type { ActionState } from "./app/actions";
import { safeNext } from "@/lib/team/invitations";

export async function loginAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await signIn({ email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") });
  if (!r.ok) return { error: r.error };
  redirect(safeNext(form.get("next")) ?? "/app");
}

export async function signupAction(_: ActionState, form: FormData): Promise<ActionState> {
  const r = await signUp({ email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") });
  if (!r.ok) return { error: r.error };
  if (!(await getCurrentUser())) return { ok: true, message: "Check your inbox to confirm your email, then log in." };
  redirect(safeNext(form.get("next")) ?? "/onboarding");
}

export async function logoutAction() {
  await signOut();
  redirect("/");
}

export async function startDemoAction() {
  if (!(await rateLimit(`demo-create:${await clientIp()}`, 15, 3600))) redirect("/?demo=limited");
  const d = await createDemoWorkspace();
  await setLocalSession(d.userId, d.email, true);
  redirect("/app");
}

const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;

export async function onboardingAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.demo) redirect("/auth/demo-expired");
  const f = Object.fromEntries(form);
  const parsed = z
    .object({
      name: z.string().trim().min(2, "Business name is required").max(120),
      industry: z.enum(["plumbing", "hvac", "roofing", "landscaping", "cleaning", "electrical", "other"]),
      description: z.string().trim().max(2000).default(""),
      services: z.string().trim().min(2, "List at least one service").max(5000),
      service_areas: z.string().trim().max(1000).default(""),
      phone: z.string().trim().max(40).default(""),
      email: z.string().trim().max(200).default(""),
      website: z.string().trim().max(200).default(""),
      pricing_notes: z.string().trim().max(2000).default(""),
      timezone: z.string().trim().max(60).default("America/Toronto"),
      open: z.string().regex(/^\d{2}:\d{2}$/).default("08:00"),
      close: z.string().regex(/^\d{2}:\d{2}$/).default("17:00"),
      slotMinutes: z.coerce.number().int().min(15).max(480).default(60),
      avg_job_value: z.coerce.number().min(0).max(1_000_000).default(450),
    })
    .safeParse(f);
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const p = parsed.data;
  const exists = await asService((db) => db.query(`select 1 from memberships where user_id = $1`, [user.id]));
  if (exists.length) redirect("/app");
  if (!isValidTimeZone(p.timezone)) return { error: "Unknown timezone. Use a name like America/Toronto." };
  const hours = Object.fromEntries(DAYS.map((d) => [d, f[`day_${d}`] === "on" ? { open: p.open, close: p.close } : null]));
  const hoursError = validateHours(hours);
  if (hoursError) return { error: hoursError };
  await asService((db) =>
    createBusinessForUser(db, user.id, {
      name: p.name,
      industry: p.industry,
      description: p.description,
      services: p.services.split("\n").map((s) => s.trim()).filter(Boolean).map((name) => ({ name })),
      service_areas: p.service_areas.split(",").map((s) => s.trim()).filter(Boolean),
      phone: p.phone,
      email: p.email || user.email,
      website: p.website,
      pricing_notes: p.pricing_notes,
      timezone: p.timezone,
      hours,
      booking_prefs: { slotMinutes: p.slotMinutes, emergencyService: f.emergencyService === "on" },
      avg_job_value_cents: Math.round(p.avg_job_value * 100),
    }),
  );
  redirect("/app");
}

/* ---------------- password reset ---------------- */

export async function forgotPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const { requestPasswordReset } = await import("@/lib/auth/reset");
  const r = await requestPasswordReset(String(form.get("email") ?? ""), await clientIp());
  return r.ok ? { ok: true, message: r.message } : { error: r.message };
}

export async function resetPasswordAction(_: ActionState, form: FormData): Promise<ActionState> {
  const password = String(form.get("password") ?? "");
  if (password !== String(form.get("confirm") ?? "")) return { error: "The two passwords don't match." };
  const check = z.string().min(10, "Password must be at least 10 characters").max(200).safeParse(password);
  if (!check.success) return { error: check.error.issues[0].message };
  const { supabaseAuthEnabled, supabaseServer } = await import("@/lib/auth/supabase");
  if (supabaseAuthEnabled()) {
    // The recovery link (via /auth/confirm) signed the user in; now set the new password.
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser();
    if (!data.user) return { error: "This reset link has expired. Request a new one." };
    const { error } = await sb.auth.updateUser({ password });
    if (error) return { error: error.message };
    redirect("/app");
  }
  const { resetPasswordWithToken } = await import("@/lib/auth/reset");
  const user = await resetPasswordWithToken(String(form.get("token") ?? ""), password);
  if (!user) return { error: "This reset link is invalid, expired or already used. Request a new one." };
  await setLocalSession(user.id, user.email);
  redirect("/app");
}
