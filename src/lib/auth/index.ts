import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { asService, asUser } from "../db/client";
import type { AgentSettings, Business } from "../types";
import { SESSION_COOKIE, cookieOptions, passwordVersion, signSession, verifySession } from "./session";
import { checkPasswordOrDummy, credentialsSchema, hashPassword } from "./password";
import { supabaseAuthEnabled, supabaseServer } from "./supabase";
import { rateLimit } from "../rate-limit";
import { ipFromHeaders } from "../security";

export interface CurrentUser {
  id: string;
  email: string;
  demo: boolean;
}

export async function clientIp(): Promise<string> {
  return ipFromHeaders(await headers());
}

/** Cached per request: layouts and pages can all call it without extra database round-trips. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const store = await cookies();
  const local = await verifySession(store.get(SESSION_COOKIE)?.value);
  if (local) {
    // The session is only valid while the account exists and its password hasn't changed since sign-in.
    const row = (await asService((db) => db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [local.sub])))[0];
    if (row && local.pv && local.pv === passwordVersion(row.encrypted_password)) return { id: local.sub, email: local.email, demo: Boolean(local.demo) };
    return null;
  }
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    const { data } = await sb.auth.getUser(); // verifies the JWT with Supabase
    if (data.user) return { id: data.user.id, email: data.user.email ?? "", demo: false };
  }
  return null;
});

export async function setLocalSession(id: string, email: string, demo = false) {
  const store = await cookies();
  const row = (await asService((db) => db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [id])))[0];
  if (!row) throw new Error("account not found");
  store.set(SESSION_COOKIE, await signSession({ sub: id, email, demo, pv: passwordVersion(row.encrypted_password) }), cookieOptions);
}

export type AuthResult = { ok: true } | { ok: false; error: string };

export async function signUp(raw: { email: string; password: string }): Promise<AuthResult> {
  const parsed = credentialsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  if (!(await rateLimit(`signup:${await clientIp()}`, 5, 3600))) return { ok: false, error: "Too many sign-up attempts. Try again later." };
  const { email, password } = parsed.data;
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.signUp({ email, password });
    return error ? { ok: false, error: error.message } : { ok: true };
  }
  const exists = await asService((db) => db.query(`select 1 from auth.users where email = $1`, [email]));
  if (exists.length) return { ok: false, error: "An account with this email already exists." };
  const hash = await hashPassword(password);
  const id = await asService(async (db) => (await db.query<{ id: string }>(`insert into auth.users(email, encrypted_password) values ($1,$2) returning id`, [email, hash]))[0].id);
  await setLocalSession(id, email);
  return { ok: true };
}

export async function signIn(raw: { email: string; password: string }): Promise<AuthResult> {
  const parsed = credentialsSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "Invalid email or password." };
  const { email, password } = parsed.data;
  const ip = await clientIp();
  // Three layers: this IP on this account, this account from anywhere (distributed guessing),
  // and this IP across all accounts (credential stuffing).
  const allowed =
    (await rateLimit(`login:${ip}:${email}`, 10, 900)) &&
    (await rateLimit(`login-acct:${email}`, 30, 3600)) &&
    (await rateLimit(`login-ip:${ip}`, 60, 3600));
  if (!allowed) return { ok: false, error: "Too many attempts. Wait 15 minutes and try again." };
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    const { error } = await sb.auth.signInWithPassword({ email, password });
    return error ? { ok: false, error: "Invalid email or password." } : { ok: true };
  }
  const row = await asService(async (db) => (await db.query<{ id: string; encrypted_password: string }>(`select id, encrypted_password from auth.users where email = $1`, [email]))[0]);
  const valid = await checkPasswordOrDummy(password, row?.encrypted_password);
  if (!row || !valid) return { ok: false, error: "Invalid email or password." };
  await setLocalSession(row.id, email);
  return { ok: true };
}

export async function signOut() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  if (supabaseAuthEnabled()) await (await supabaseServer()).auth.signOut();
}

export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) {
    // An expired demo sandbox (its account was cleaned up) gets the friendly "demo expired" notice.
    const claims = await verifySession((await cookies()).get(SESSION_COOKIE)?.value);
    redirect(claims?.demo ? "/auth/demo-expired" : "/login");
  }
  return u;
}

export interface Workspace {
  user: CurrentUser;
  business: Business;
  settings: AgentSettings;
}

/** Loads the signed-in user's business THROUGH RLS (as the user, not the service role). */
/** Remembers which team a person on several teams is working in. Always re-checked against memberships. */
export const WORKSPACE_COOKIE = "lr_ws";

export interface WorkspaceOption { id: string; name: string; role: string; is_demo: boolean }

/** Every business the user belongs to, oldest first. Cached per request. */
export const listWorkspaces = cache(async (userId: string): Promise<WorkspaceOption[]> =>
  asUser(userId, (db) => db.query<WorkspaceOption>(
    `select b.id, b.name, m.role, b.is_demo from businesses b join memberships m on m.business_id = b.id where m.user_id = $1 order by b.created_at, b.id`, [userId])),
);

/** The workspace this request acts on: the one picked in the switcher if still a member, else the oldest. */
export async function currentBusinessId(userId: string): Promise<string | null> {
  const all = await listWorkspaces(userId);
  const picked = (await cookies()).get(WORKSPACE_COOKIE)?.value;
  return (all.find((w) => w.id === picked) ?? all[0])?.id ?? null;
}

export const requireWorkspace = cache(async (): Promise<Workspace> => {
  const user = await requireUser();
  const businessId = await currentBusinessId(user.id);
  const ws = businessId ? await asUser(user.id, async (db) => {
    const business = (await db.query<Business>(`select * from businesses where id = $1`, [businessId]))[0];
    if (!business) return null;
    const settings = (await db.query<AgentSettings>(`select * from agent_settings where business_id = $1`, [business.id]))[0];
    return { business, settings };
  }) : null;
  if (!ws) {
    // Demo sandboxes are deleted after 24h; their cookie may outlive them.
    if (user.demo) redirect("/auth/demo-expired"); // route handler clears the cookie
    redirect("/onboarding");
  }
  return { user, ...ws };
});

/** Change password after re-checking the current one. Keeps THIS device signed in; every other session ends. */
export async function changePassword(user: CurrentUser, current: string, next: string): Promise<void> {
  if (supabaseAuthEnabled()) {
    const sb = await supabaseServer();
    const { error: bad } = await sb.auth.signInWithPassword({ email: user.email, password: current });
    if (bad) throw new Error("Your current password is incorrect.");
    const { error } = await sb.auth.updateUser({ password: next });
    if (error) throw new Error(error.message);
    await sb.auth.signOut({ scope: "others" });
    return;
  }
  const row = (await asService((db) => db.query<{ encrypted_password: string }>(`select encrypted_password from auth.users where id = $1`, [user.id])))[0];
  if (!row || !(await checkPasswordOrDummy(current, row.encrypted_password))) throw new Error("Your current password is incorrect.");
  const hash = await hashPassword(next);
  await asService((db) => db.query(`update auth.users set encrypted_password = $2 where id = $1`, [user.id, hash]));
  await setLocalSession(user.id, user.email); // fresh cookie for this device with the new fingerprint
}
