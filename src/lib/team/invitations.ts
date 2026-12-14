import "server-only";
import { z } from "zod";
import { asService, asUser } from "../db/client";
import { audit } from "../data/repo";

export type Role = "owner" | "admin" | "member";

export async function roleIn(userId: string, businessId: string): Promise<Role | null> {
  const r = await asUser(userId, (db) => db.query<{ role: Role }>(`select role from memberships where business_id = $1 and user_id = $2`, [businessId, userId]));
  return r[0]?.role ?? null;
}

const inviteSchema = z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email").max(200), role: z.enum(["admin", "member"]).default("member") });

/** Owner/admin only. Returns the private token used in the invite link. */
export async function createInvitation(userId: string, businessId: string, raw: { email: unknown; role: unknown }): Promise<{ token: string; email: string; role: string }> {
  const role = await roleIn(userId, businessId);
  if (role !== "owner" && role !== "admin") throw new Error("Only owners and admins can invite teammates.");
  const p = inviteSchema.parse({ email: raw.email, role: raw.role || undefined });
  return asService(async (db) => {
    const already = await db.query(`select 1 from memberships m join auth.users u on u.id = m.user_id where m.business_id = $1 and lower(u.email) = $2`, [businessId, p.email]);
    if (already.length) throw new Error("That person is already on your team.");
    const open = await db.query<{ c: number }>(`select count(*)::int as c from invitations where business_id = $1 and accepted_at is null and revoked_at is null and expires_at > now()`, [businessId]);
    if (open[0].c >= 25) throw new Error("Too many open invitations. Revoke some first.");
    // Replace any older open invite for the same email so there is only ever one valid link.
    await db.query(`update invitations set revoked_at = now() where business_id = $1 and lower(email) = $2 and accepted_at is null and revoked_at is null`, [businessId, p.email]);
    const inv = (await db.query<{ token: string }>(`insert into invitations(business_id, email, role, invited_by) values ($1,$2,$3,$4) returning token`, [businessId, p.email, p.role, userId]))[0];
    await audit(db, { business_id: businessId, actor_id: userId, actor_type: "user", action: "team.invited", entity_type: "invitation", meta: { role: p.role } });
    return { token: inv.token, email: p.email, role: p.role };
  });
}

export async function revokeInvitation(userId: string, businessId: string, invitationId: string) {
  const role = await roleIn(userId, businessId);
  if (role !== "owner" && role !== "admin") throw new Error("Only owners and admins can revoke invitations.");
  await asService(async (db) => {
    const r = await db.query(`update invitations set revoked_at = now() where id = $1 and business_id = $2 and accepted_at is null and revoked_at is null returning id`, [invitationId, businessId]);
    if (!r.length) throw new Error("Invitation not found.");
    await audit(db, { business_id: businessId, actor_id: userId, actor_type: "user", action: "team.invite_revoked", entity_type: "invitation", entity_id: invitationId });
  });
}

export type InvitationView = { business_name: string; email: string; role: string; status: "valid" | "expired" | "used" | "revoked" };

export async function lookupInvitation(token: string): Promise<InvitationView | null> {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const r = await asService((db) =>
    db.query<{ business_name: string; email: string; role: string; accepted_at: Date | null; revoked_at: Date | null; expires_at: Date }>(
      `select b.name as business_name, i.email, i.role, i.accepted_at, i.revoked_at, i.expires_at from invitations i join businesses b on b.id = i.business_id where i.token = $1`,
      [token],
    ),
  );
  const i = r[0];
  if (!i) return null;
  const status = i.revoked_at ? "revoked" : i.accepted_at ? "used" : new Date(i.expires_at) < new Date() ? "expired" : "valid";
  return { business_name: i.business_name, email: i.email, role: i.role, status };
}

/** The signed-in user accepts. Their account email must match the invited email. Single use. */
export async function acceptInvitation(user: { id: string; email: string }, token: string): Promise<string> {
  if (!/^[a-f0-9]{64}$/.test(token)) throw new Error("This invitation link is not valid.");
  return asService(async (db) => {
    const inv = (await db.query<{ id: string; business_id: string; email: string; role: string }>(
      `select id, business_id, email, role from invitations where token = $1 and accepted_at is null and revoked_at is null and expires_at > now() for update`,
      [token],
    ))[0];
    if (!inv) throw new Error("This invitation has expired, was revoked, or was already used.");
    if (inv.email.toLowerCase() !== user.email.toLowerCase()) throw new Error(`This invitation is for ${inv.email}. Log in with that email to accept it.`);
    await db.query(`insert into memberships(business_id, user_id, role) values ($1,$2,$3) on conflict (business_id, user_id) do nothing`, [inv.business_id, user.id, inv.role]);
    await db.query(`update invitations set accepted_at = now(), accepted_by = $2 where id = $1`, [inv.id, user.id]);
    await audit(db, { business_id: inv.business_id, actor_id: user.id, actor_type: "user", action: "team.joined", entity_type: "invitation", entity_id: inv.id });
    return inv.business_id;
  });
}

/** Owner only. Cannot remove yourself or another owner. */
export async function removeMember(userId: string, businessId: string, memberId: string) {
  if ((await roleIn(userId, businessId)) !== "owner") throw new Error("Only the owner can remove teammates.");
  if (memberId === userId) throw new Error("You can't remove yourself.");
  await asService(async (db) => {
    const r = await db.query(`delete from memberships where business_id = $1 and user_id = $2 and role <> 'owner' returning user_id`, [businessId, memberId]);
    if (!r.length) throw new Error("Teammate not found.");
    await audit(db, { business_id: businessId, actor_id: userId, actor_type: "user", action: "team.removed", entity_type: "membership", entity_id: memberId });
  });
}

/** Safe post-auth redirect: only internal invite links are allowed (prevents open redirects). */
export function safeNext(next: unknown): string | null {
  const s = typeof next === "string" ? next : "";
  return /^\/invite\/[a-f0-9]{64}$/.test(s) ? s : null;
}
