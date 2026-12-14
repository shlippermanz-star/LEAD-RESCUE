"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { WORKSPACE_COOKIE, getCurrentUser } from "@/lib/auth";
import { cookieOptions } from "@/lib/auth/session";
import { acceptInvitation } from "@/lib/team/invitations";
import type { ActionState } from "@/app/app/actions";

export async function acceptInviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const token = String(form.get("token") ?? "");
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  if (user.demo) return { error: "Demo sessions can't join real workspaces. Log out first." };
  try {
    const businessId = await acceptInvitation({ id: user.id, email: user.email }, token);
    // Land in the team they just joined (they can switch back from the account menu).
    (await cookies()).set(WORKSPACE_COOKIE, businessId, cookieOptions);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not accept the invitation." };
  }
  redirect("/app");
}
