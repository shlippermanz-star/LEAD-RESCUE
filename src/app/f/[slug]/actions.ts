"use server";

import { headers } from "next/headers";
import { submitPublicInquiry } from "@/lib/inquiry";
import type { ActionState } from "@/app/app/actions";

export async function submitInquiryAction(_: ActionState, form: FormData): Promise<ActionState> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] ?? "local").trim();
  const slug = String(form.get("slug") ?? "");
  const r = await submitPublicInquiry(slug, Object.fromEntries(form), ip, "website");
  return r.ok ? { ok: true } : { error: r.error };
}
