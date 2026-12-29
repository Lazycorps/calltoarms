import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "../database/schema";

/** Connexion directe à PostgreSQL : LISTEN ne fonctionne pas derrière un pooler en mode transaction */
export const sqlClient = postgres(process.env.DATABASE_URL || "", {
  max: Number(process.env.DATABASE_POOL_SIZE) || 10,
  onnotice: () => {},
});

export const db = drizzle(sqlClient, { schema });

export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
