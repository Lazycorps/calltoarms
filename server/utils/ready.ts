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
  ready.catch(() => {
    ready = null;
  });
  return ready;
}

const UNREACHABLE = ["ECONNREFUSED", "ECONNRESET", "CONNECTION_CLOSED", "CONNECT_TIMEOUT", "57P03"];

/** Réessaie tant que la base ne répond pas ; une autre erreur (migration…) remonte aussitôt */
export async function waitForDatabase(delay = 3_000): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await databaseReady();
    } catch (error) {
      if (!UNREACHABLE.includes((error as { code?: string }).code ?? "")) throw error;
      if (!attempt)
        console.error("[calltoarms] base injoignable, nouvel essai… (docker compose up -d)");
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
