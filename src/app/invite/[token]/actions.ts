"use server";

import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { acceptInvitation } from "@/lib/team/invitations";
import type { ActionState } from "@/app/app/actions";

export async function acceptInviteAction(_: ActionState, form: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  const token = String(form.get("token") ?? "");
  if (!user) redirect(`/login?next=${encodeURIComponent(`/invite/${token}`)}`);
  if (user.demo) return { error: "Demo sessions can't join real workspaces. Log out first." };
  try {
    await acceptInvitation({ id: user.id, email: user.email }, token);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Could not accept the invitation." };
  }
  redirect("/app");
}
