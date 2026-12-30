import type { PgBoss } from "pg-boss";
import type { JobPayloads } from "./jobs";
import { syncAchievements } from "./services/achievementService";
import { expireCalls } from "./services/callService";
import { computeTrends, rematchGames } from "./services/gameService";
import { deliverPush } from "./services/notificationService";
import { resumePendingSyncs, schedulePlatformSyncs, syncLibrary } from "./services/platformService";
import { pollSteamPresence, pollXboxPresence } from "./services/presenceService";
import { warnPsnExpiry } from "./services/psnAccountService";
import { sendReminders } from "./services/sessionService";
import { purgeOldData } from "./services/userService";

/** Tâches planifiées (UTC). `stately` : un passage en retard ne s'empile pas sur le précédent. */
const SCHEDULED: { name: string; cron: string; run: () => Promise<unknown> }[] = [
  { name: "every-minute-calls", cron: "* * * * *", run: expireCalls },
  { name: "every-minute-reminders", cron: "* * * * *", run: sendReminders },
  { name: "every-minute-presence", cron: "* * * * *", run: () => pollSteamPresence() },
  { name: "every-minute-xbox-presence", cron: "* * * * *", run: () => pollXboxPresence() },
  { name: "daily-trends", cron: "10 4 * * *", run: computeTrends },
  { name: "daily-rematch", cron: "30 4 * * *", run: rematchGames },
  { name: "daily-platform-sync", cron: "0 5 * * *", run: schedulePlatformSyncs },
  { name: "daily-psn-expiry", cron: "0 9 * * *", run: () => warnPsnExpiry() },
  { name: "daily-purge", cron: "30 3 * * *", run: purgeOldData },
];

export async function startWorker(boss: PgBoss): Promise<void> {
  await boss.work<JobPayloads["push"]>("push", { pollingIntervalSeconds: 1 }, async (jobs) => {
    for (const job of jobs) await deliverPush(job.data.notificationIds);
  });
  await boss.work<JobPayloads["platform-sync"]>(
    "platform-sync",
    { pollingIntervalSeconds: 2 },
    async (jobs) => {
      for (const { data } of jobs) {
        if (data.platform === "steam") await pollSteamPresence(data.userId);
        await syncLibrary(data.userId, data.platform);
        // Après la bibliothèque, qui dit quels titres sont des jeux
        if (data.platform === "xbox") await pollXboxPresence(data.userId);
      }
    },
  );
  // File séparée : la bibliothèque s'affiche sans attendre les succès, plus longs à lire
  await boss.work<JobPayloads["achievement-sync"]>(
    "achievement-sync",
    { pollingIntervalSeconds: 2 },
    async (jobs) => {
      for (const { data } of jobs) await syncAchievements(data.userId, data.platform);
    },
  );
  for (const { name, cron, run } of SCHEDULED) {
    await boss.createQueue(name, { policy: "stately", retryLimit: 0 });
    await boss.work(name, async () => {
      await run();
    });
    await boss.schedule(name, cron);
  }
  await resumePendingSyncs();
  // Premier démarrage : ne pas attendre la nuit pour avoir des tendances
  await boss.send("daily-trends");
}
