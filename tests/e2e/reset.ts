import { readFileSync } from "node:fs";
import postgres from "postgres";

/** Vide la base simulée ; l'application a déjà appliqué ses migrations au démarrage */
export default async function reset() {
  const url = /^DATABASE_URL=(.+)$/m.exec(readFileSync(".env.mock", "utf8"))![1]!.trim();
  if (!url.endsWith("/calltoarms_mock")) throw new Error("Base inattendue");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql`truncate calltoarms.community, calltoarms."user", calltoarms.service_account cascade`;
  await sql.end();
}
