import { readMigrationFiles } from "drizzle-orm/migrator";
import type { Sql } from "postgres";

const TRACKING_TABLE = "calltoarms.__migrations";
/** Les services web et worker démarrent ensemble : un seul applique, l'autre attend */
const MIGRATION_LOCK_KEY = 7_203_118_264;

/** Applique les migrations manquantes dans une seule transaction ; renvoie leur nombre. */
export async function runMigrations(sql: Sql, migrationsFolder: string): Promise<number> {
  const migrations = readMigrationFiles({ migrationsFolder });
  return await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK_KEY})`;
    await tx`create schema if not exists calltoarms`;
    await tx.unsafe(
      `create table if not exists ${TRACKING_TABLE} ("createdAt" bigint primary key, "hash" text not null)`,
    );
    const rows = await tx.unsafe<{ createdAt: string }[]>(
      `select "createdAt"::text as "createdAt" from ${TRACKING_TABLE}`,
    );
    const done = new Set(rows.map((row) => Number(row.createdAt)));
    let applied = 0;
    for (const migration of migrations) {
      if (done.has(migration.folderMillis)) continue;
      for (const statement of migration.sql) {
        if (statement.trim()) await tx.unsafe(statement);
      }
      await tx.unsafe(`insert into ${TRACKING_TABLE} ("createdAt", "hash") values ($1, $2)`, [
        migration.folderMillis,
        migration.hash,
      ]);
      applied++;
    }
    return applied;
  });
}
