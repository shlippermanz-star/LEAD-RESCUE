import "server-only";
import fs from "node:fs";
import path from "node:path";

/**
 * Minimal database interface used across the app.
 * - Locally (no DATABASE_URL) we use PGlite: real Postgres compiled to WASM, stored in ./.data
 * - In production we use postgres.js against Supabase Postgres (DATABASE_URL).
 * The SAME SQL migration runs on both, and RLS is enforced identically.
 */
export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

interface Driver {
  transaction<T>(fn: (db: Db) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

type G = typeof globalThis & { __lrDriver?: Promise<Driver> };
const g = globalThis as G;

function migrationFiles(): string[] {
  const dir = path.join(process.cwd(), "supabase", "migrations");
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .map((f) => path.join(dir, f));
}

export async function createPgliteDriver(dataDir?: string): Promise<Driver> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) fs.mkdirSync(dataDir, { recursive: true });
  const pg = await PGlite.create(dataDir);
  const stub = fs.readFileSync(path.join(process.cwd(), "src", "lib", "db", "local-auth-stub.sql"), "utf8");
  await pg.exec(stub);
  await pg.exec(`create table if not exists public._migrations (name text primary key, applied_at timestamptz default now())`);
  for (const file of migrationFiles()) {
    const name = path.basename(file);
    const done = await pg.query(`select 1 from public._migrations where name = $1`, [name]);
    if (done.rows.length) continue;
    await pg.exec(fs.readFileSync(file, "utf8"));
    await pg.query(`insert into public._migrations(name) values ($1)`, [name]);
  }
  return {
    async transaction(fn) {
      return pg.transaction(async (tx) =>
        fn({ query: async (text, params) => (await tx.query(text, params as unknown[])).rows as never }),
      );
    },
    close: () => pg.close(),
  };
}

export async function createPostgresDriver(url: string): Promise<Driver> {
  const postgres = (await import("postgres")).default;
  // prepare:false is required for Supabase's transaction pooler (port 6543)
  const sql = postgres(url, {
    prepare: false,
    max: 5,
    idle_timeout: 20,
    // We pass JSON columns as already-serialised strings (same as PGlite). Without this,
    // postgres.js would JSON.stringify them a second time and store a JSON *string*.
    types: {
      json: { to: 114, from: [114, 3802], serialize: (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x)), parse: (x: string) => JSON.parse(x) },
    },
  });
  return {
    async transaction(fn) {
      return sql.begin(async (tx) =>
        fn({ query: async (text, params) => (await tx.unsafe(text, (params ?? []) as never[])) as never }),
      ) as unknown as Promise<never>;
    },
    close: () => sql.end(),
  };
}

export function getDriver(): Promise<Driver> {
  if (!g.__lrDriver) {
    const url = process.env.DATABASE_URL;
    g.__lrDriver = url
      ? createPostgresDriver(url)
      : createPgliteDriver(process.env.PGLITE_DIR || path.join(process.cwd(), ".data", "pglite"));
  }
  return g.__lrDriver;
}

/** For tests: inject a driver (e.g. in-memory PGlite). */
export function setDriverForTests(d: Promise<Driver> | undefined) {
  g.__lrDriver = d;
}

export const isLocalDb = () => !process.env.DATABASE_URL;

/**
 * Run as the trusted server ("service role"). Bypasses RLS.
 * Only use for background jobs, webhooks and code paths that have ALREADY verified access.
 */
export async function asService<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const d = await getDriver();
  return d.transaction(fn);
}

/**
 * Run as a signed-in user. RLS policies are enforced by Postgres itself,
 * so a bug in application code cannot leak another business's data.
 */
export async function asUser<T>(userId: string, fn: (db: Db) => Promise<T>): Promise<T> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new Error("invalid user id");
  const d = await getDriver();
  return d.transaction(async (db) => {
    await db.query(`select set_config('request.jwt.claims', $1, true)`, [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    await db.query(`set local role authenticated`);
    return fn(db);
  });
}
