/**
 * expo-sqlite singleton with `PRAGMA user_version` migrations.
 *
 * - Native only; web callers must use the `kv` fallback in `drafts.ts`.
 * - One database file (`titan.db`); migrations run once per version bump
 *   in open order (fail -> retried next launch). No `withTransactionAsync`
 *   here: DDL + `PRAGMA user_version` inside one transaction is what
 *   surfaced `cannot rollback - no transaction is active` on fresh installs.
 * - `getDatabase()` is single-flight: concurrent boot callers (outbox drain
 *   + query restore) share one `openDatabaseAsync`, never two overlapping
 *   opens/migrates on the same file.
 * - Production PRAGMAs on every open: WAL (read/write concurrency),
 *   `foreign_keys` (sqlite leaves them OFF by default), `busy_timeout`
 *   (wait on locks instead of crashing).
 * - Corruption recovery: a malformed DB is deleted and rebuilt from
 *   migrations. Server is the source of truth; unsynced drafts are the
 *   only accepted loss (see `drafts.ts` + `outbox.ts`).
 */

import * as SQLite from "expo-sqlite";

import { logger } from "../../observability/logger";
import { MIGRATIONS } from "./migrations";

const DB_NAME = "titan.db";

let db: SQLite.SQLiteDatabase | null = null;
let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;
let migratedVersion = -1;

function assertNative(): void {
  if (process.env.EXPO_OS === "web") {
    throw new Error("[db] expo-sqlite is unavailable on web — use the kv fallback.");
  }
}

async function readUserVersion(database: SQLite.SQLiteDatabase): Promise<number> {
  const rows = await database.getAllAsync<{ user_version: number }>("PRAGMA user_version");
  return rows[0]?.user_version ?? 0;
}

async function configure(database: SQLite.SQLiteDatabase): Promise<void> {
  // One PRAGMA per exec: `journal_mode` must not run inside a transaction,
  // and a combined multi-PRAGMA string hides which step failed.
  await database.execAsync("PRAGMA journal_mode = WAL;");
  await database.execAsync("PRAGMA foreign_keys = ON;");
  await database.execAsync("PRAGMA busy_timeout = 5000;");
}

async function migrate(database: SQLite.SQLiteDatabase): Promise<void> {
  const current = await readUserVersion(database);
  const pending = MIGRATIONS.filter((m) => m.version > current).sort(
    (a, b) => a.version - b.version,
  );
  for (const migration of pending) {
    // Sequential DDL then version bump. `execAsync` already handles the
    // multi-statement v2 (`CREATE TABLE` + `CREATE INDEX`). Migrations stay
    // idempotent via `IF NOT EXISTS`, so a retry after a crash is safe.
    await database.execAsync(migration.sql);
    await database.execAsync(`PRAGMA user_version = ${migration.version}`);
  }
  migratedVersion = MIGRATIONS[MIGRATIONS.length - 1]?.version ?? 0;
}

function isCorruption(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /malformed|corrupt|not a database|file is not a database/i.test(message);
}

async function openFresh(): Promise<SQLite.SQLiteDatabase> {
  const fresh = await SQLite.openDatabaseAsync(DB_NAME);
  await configure(fresh);
  await migrate(fresh);
  return fresh;
}

async function openFreshWithRecovery(): Promise<SQLite.SQLiteDatabase> {
  try {
    return await openFresh();
  } catch (error) {
    if (!isCorruption(error)) throw error;
    // Unrecoverable file: drop it and rebuild from migrations.
    // Unsynced drafts/outbox jobs are lost — accepted by design.
    logger.warn("[db] database corrupt, rebuilding from migrations");
    try {
      await SQLite.deleteDatabaseAsync(DB_NAME);
    } catch {
      // Best effort; reopen recreates the file below.
    }
    return openFresh();
  }
}

export async function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  assertNative();
  if (db) {
    if (migratedVersion < 0) {
      await migrate(db);
    }
    return db;
  }
  // Single-flight: every concurrent boot caller awaits the same open.
  // Without this, outbox drain + query restore both call `openFresh()`
  // on first launch and their overlapping migrates trip
  // `cannot rollback - no transaction is active`.
  if (!dbPromise) {
    dbPromise = openFreshWithRecovery().then((fresh) => {
      db = fresh;
      return fresh;
    });
  }
  try {
    return await dbPromise;
  } catch (error) {
    // Let the next caller retry a fresh open instead of sticking on a
    // rejected shared promise.
    if (!db) dbPromise = null;
    throw error;
  }
}

/** Test-only teardown. Never call from product code. */
export async function closeDatabaseForTests(): Promise<void> {
  if (db) {
    await db.closeAsync();
    db = null;
  }
  dbPromise = null;
  migratedVersion = -1;
}
