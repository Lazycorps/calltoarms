import { sql } from "drizzle-orm";
import { apiBudget } from "../database/schema";
import { db } from "./drizzle";

/** Compte un appel du jour (tous processus confondus) ; false si le quota est atteint */
export async function consumeBudget(provider: string, limit: number): Promise<boolean> {
  const rows = await db
    .insert(apiBudget)
    .values({ provider, day: sql`current_date`, calls: 1 })
    .onConflictDoUpdate({
      target: [apiBudget.provider, apiBudget.day],
      set: { calls: sql`${apiBudget.calls} + 1` },
      setWhere: sql`${apiBudget.calls} < ${limit}`,
    })
    .returning({ calls: apiBudget.calls });
  return rows.length > 0;
}
