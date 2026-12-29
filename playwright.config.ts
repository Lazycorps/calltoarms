import { defineConfig } from "@playwright/test";

/** Parcours complets sur l'application construite (`pnpm build`), services externes simulés */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  globalSetup: "./tests/e2e/reset.ts",
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure", locale: "fr-FR" },
  webServer: [
    { command: "node scripts/mock-services.ts", url: "http://localhost:4010/health" },
    {
      command: "node --env-file=.env.mock .output/server/index.mjs",
      url: "http://localhost:3000/api/health",
    },
  ],
});
