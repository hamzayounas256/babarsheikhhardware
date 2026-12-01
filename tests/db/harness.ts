import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { citext } from "@electric-sql/pglite/contrib/citext";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");

/** A result row from an ad-hoc SQL query in tests. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Row = Record<string, any>;

export type Role = "anon" | "authenticated" | "service_role";

/**
 * Creates a fresh in-memory Postgres (PGlite), applies the Supabase shim and then
 * every real migration in supabase/migrations in order.
 *
 * NOTE: this validates SQL, constraints, triggers, functions and RLS semantics against
 * genuine PostgreSQL 17. It is NOT a Supabase project: it cannot verify Auth, Storage
 * HTTP APIs, PostgREST exposure or true multi-connection row-lock concurrency.
 */
export async function createDatabase(): Promise<PGlite> {
  const db = await PGlite.create({ extensions: { pg_trgm, unaccent, pgcrypto, citext } });
  await db.exec(readFileSync(path.join(root, "tests/db/supabase-shim.sql"), "utf8"));

  const dir = path.join(root, "supabase/migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  for (const file of files) {
    try {
      await db.exec(readFileSync(path.join(dir, file), "utf8"));
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
    }
  }
  return db;
}

/** Create an auth user and return its id. */
export async function createUser(db: PGlite, email: string): Promise<string> {
  const r = await db.query<{ id: string }>(
    "insert into auth.users (email) values ($1) returning id",
    [email],
  );
  return r.rows[0].id;
}

export type Query = (
  sql: string,
  params?: unknown[],
) => Promise<{ rows: Row[]; affectedRows?: number }>;

/**
 * Run `fn` inside a transaction acting as a Supabase role (and optionally a user),
 * exactly how PostgREST scopes a request: SET LOCAL ROLE + request.jwt.claims.
 * The transaction is ALWAYS rolled back so tests never leak state, unless commit=true.
 */
export async function as<T>(
  db: PGlite,
  role: Role,
  userId: string | null,
  fn: (q: Query) => Promise<T>,
  opts: { commit?: boolean } = {},
): Promise<T> {
  let result!: T;
  const ROLLBACK = new Error("__rollback__");
  try {
    await db.transaction(async (tx) => {
      const claims = JSON.stringify({ role, ...(userId ? { sub: userId } : {}) });
      await tx.query("select set_config('request.jwt.claims', $1, true)", [claims]);
      await tx.query(`set local role ${role}`);
      result = await fn(tx.query.bind(tx) as unknown as Query);
      if (!opts.commit) throw ROLLBACK;
    });
  } catch (e) {
    if (e !== ROLLBACK) throw e;
  }
  return result;
}

/** Expect a statement to be rejected (RLS violation, constraint, permission...). Returns the error message. */
export async function expectDenied(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("Expected the operation to be denied, but it succeeded");
}
