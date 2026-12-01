/**
 * Applies every migration to a fresh in-memory PostgreSQL (PGlite) and reports the first failure.
 * Usage: npm run db:check
 */
import { createDatabase } from "../tests/db/harness";

const started = Date.now();
createDatabase()
  .then(async (db) => {
    const t = await db.query<{ n: number }>(
      "select count(*)::int as n from information_schema.tables where table_schema = 'public'",
    );
    console.log(`OK: all migrations applied. ${t.rows[0].n} public tables. (${Date.now() - started} ms)`);
    await db.close();
  })
  .catch((e) => {
    console.error(String(e.message ?? e));
    process.exit(1);
  });
