import { resolve } from "node:path";
import postgres from "postgres";
import { runMigrations } from "./databaseMigrations";

let ready: Promise<void> | null = null;

/** Base à jour : migrations appliquées une fois par processus, avant toute requête ou tâche. */
export function databaseReady(): Promise<void> {
  ready ??= (async () => {
    const sql = postgres(process.env.DATABASE_URL || "", { max: 1, onnotice: () => {} });
    try {
      const count = await runMigrations(
        sql,
        resolve(process.env.MIGRATIONS_DIR || "server/database/migrations"),
      );
      if (count) console.warn(`[migrations] ${count} appliquée(s)`);
    } finally {
      await sql.end({ timeout: 5 });
    }
  })();
  return ready;
}
