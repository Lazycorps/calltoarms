import { appRole } from "../utils/config";
import { startJobs, stopJobs } from "../utils/jobs";
import { startRealtime } from "../utils/realtime";
import { databaseReady } from "../utils/ready";
import { startWorker } from "../utils/worker";

/** Démarrage : migrations, puis temps réel (web) et tâches de fond (worker) */
export default defineNitroPlugin((nitroApp) => {
  if (import.meta.prerender) return;
  const role = appRole();
  const ready = (async () => {
    await databaseReady();
    if (role !== "worker") await startRealtime();
    const boss = await startJobs(role !== "web");
    if (role !== "web") await startWorker(boss);
    console.warn(`[calltoarms] prêt (${role})`);
  })().catch((error: Error) => {
    console.error("[calltoarms] démarrage impossible :", error);
    // En production, le contrôle de santé échoue et l'ancienne version reste en place
    if (!import.meta.dev) process.exit(1);
    throw error;
  });
  nitroApp.hooks.hook("request", async () => {
    await ready;
  });
  nitroApp.hooks.hook("close", async () => {
    await stopJobs();
  });
});
