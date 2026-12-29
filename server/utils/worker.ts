import type { PgBoss } from "pg-boss";
import type { JobPayloads } from "./jobs";
import { expireCalls } from "./services/callService";
import { computeTrends, rematchGames } from "./services/gameService";
import { deliverPush } from "./services/notificationService";
import { scheduleSteamSyncs, syncSteamLibrary } from "./services/platformService";
import { pollSteamPresence } from "./services/presenceService";
import { sendReminders } from "./services/sessionService";
import { purgeOldData } from "./services/userService";

/** Tâches planifiées (UTC). `stately` : un passage en retard ne s'empile pas sur le précédent. */
const SCHEDULED: { name: string; cron: string; run: () => Promise<unknown> }[] = [
  { name: "every-minute-calls", cron: "* * * * *", run: expireCalls },
  { name: "every-minute-reminders", cron: "* * * * *", run: sendReminders },
  { name: "every-minute-presence", cron: "* * * * *", run: () => pollSteamPresence() },
  { name: "daily-trends", cron: "10 4 * * *", run: computeTrends },
  { name: "daily-rematch", cron: "30 4 * * *", run: rematchGames },
  { name: "daily-steam-sync", cron: "0 5 * * *", run: scheduleSteamSyncs },
  { name: "daily-purge", cron: "30 3 * * *", run: purgeOldData },
];

export async function startWorker(boss: PgBoss): Promise<void> {
  await boss.work<JobPayloads["push"]>("push", { pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) await deliverPush(job.data.notificationIds);
  });
  await boss.work<JobPayloads["steam-sync"]>(
    "steam-sync",
    { pollingIntervalSeconds: 2 },
    async (jobs) => {
      for (const { data } of jobs) {
        await pollSteamPresence(data.userId);
        await syncSteamLibrary(data.userId);
      }
    },
  );
  for (const { name, cron, run } of SCHEDULED) {
    await boss.createQueue(name, { policy: "stately", retryLimit: 0 });
    await boss.work(name, async () => {
      await run();
    });
    await boss.schedule(name, cron);
  }
  // Premier démarrage : ne pas attendre la nuit pour avoir des tendances
  await boss.send("daily-trends");
}
