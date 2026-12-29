import { PgBoss } from "pg-boss";

/** File de tâches dans PostgreSQL (schéma `calltoarms_jobs`) */
export interface JobPayloads {
  "steam-sync": { userId: string };
  push: { notificationIds: string[] };
}
export type JobName = keyof JobPayloads;

let boss: PgBoss | null = null;

export async function startJobs(worker: boolean): Promise<PgBoss> {
  boss = new PgBoss({
    connectionString: process.env.DATABASE_URL,
    schema: "calltoarms_jobs",
    max: worker ? 4 : 2,
    // Seul le worker entretient la file et déclenche les tâches planifiées
    supervise: worker,
    schedule: worker,
  });
  boss.on("error", (error: Error) => console.error("[jobs]", error.message));
  await boss.start();
  for (const name of ["steam-sync", "push"] satisfies JobName[]) await boss.createQueue(name);
  return boss;
}

export async function stopJobs(): Promise<void> {
  await boss?.stop({ graceful: true, timeout: 10_000 });
  boss = null;
}

/** Met une tâche en file. Un échec est journalisé sans faire échouer l'action du joueur. */
export async function enqueue<N extends JobName>(name: N, payload: JobPayloads[N], key?: string) {
  if (!boss) return;
  try {
    await boss.send(name, payload, {
      retryLimit: 3,
      retryBackoff: true,
      ...(key ? { singletonKey: key, singletonSeconds: 60 } : {}),
    });
  } catch (error) {
    console.error(`[jobs] envoi de ${name}`, error);
  }
}
