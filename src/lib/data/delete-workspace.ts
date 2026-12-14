import "server-only";
import { asService } from "../db/client";
import { stripe } from "../billing/stripe";
import { roleIn } from "../team/invitations";

/**
 * Permanently delete a workspace and everything in it (leads, messages, appointments, jobs, events,
 * audit log, invitations, team access). Owner only, and only after typing the business name.
 * An active Stripe subscription is cancelled FIRST; if that fails, nothing is deleted.
 * The owner's login itself is kept, so they can start a new workspace.
 */
export async function deleteWorkspace(userId: string, businessId: string, typedName: string): Promise<void> {
  if ((await roleIn(userId, businessId)) !== "owner") throw new Error("Only the owner can delete the workspace.");
  const b = (await asService((db) => db.query<{ name: string }>(`select name from businesses where id = $1`, [businessId])))[0];
  if (!b) throw new Error("Workspace not found.");
  if (typedName.trim().toLowerCase() !== b.name.trim().toLowerCase()) throw new Error("Type the business name exactly to confirm.");

  const sub = (await asService((db) => db.query<{ stripe_subscription_id: string | null; status: string }>(`select stripe_subscription_id, status from subscriptions where business_id = $1`, [businessId])))[0];
  if (sub?.stripe_subscription_id && !["canceled", "incomplete_expired"].includes(sub.status)) {
    const s = stripe();
    if (!s) throw new Error("This workspace has an active subscription but billing isn't configured here, so it can't be cancelled. Contact support.");
    try {
      await s.subscriptions.cancel(sub.stripe_subscription_id);
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== "resource_missing") throw new Error("Couldn't cancel the subscription with Stripe, so nothing was deleted. Please try again.");
    }
  }
  await asService((db) => db.query(`delete from businesses where id = $1`, [businessId]));
  // The audit log is deleted with the workspace; keep a minimal, PII-free server log line.
  console.info(`[workspace.deleted] business=${businessId} by user=${userId} at ${new Date().toISOString()}`);
}
