// Applique les migrations à DATABASE_URL : node --env-file=.env scripts/migrate.ts
import postgres from "postgres";
import { runMigrations } from "../server/utils/databaseMigrations.ts";

const sql = postgres(process.env.DATABASE_URL || "", { max: 1, onnotice: () => {} });
try {
  console.warn(
    `${await runMigrations(sql, "server/database/migrations")} migration(s) appliquée(s)`,
  );
} finally {
  await sql.end();
}
