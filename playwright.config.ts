import { defineConfig } from "@playwright/test";

/** Ports à part : les tests tournent même si un serveur de développement est ouvert */
export const APP = "http://localhost:3100";
export const MOCK = "http://localhost:4110";

/** Parcours complets sur l'application construite (`pnpm build`), services externes simulés */
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  fullyParallel: true,
  workers: 2,
  forbidOnly: Boolean(process.env.CI),
  globalSetup: "./tests/e2e/reset.ts",
  expect: { timeout: 8_000 },
  use: { actionTimeout: 10_000, baseURL: APP, trace: "retain-on-failure", locale: "fr-FR" },
  webServer: [
    {
      command: "node scripts/mock-services.ts",
      url: `${MOCK}/health`,
      env: { MOCK_PORT: "4110" },
    },
    {
      command: "node --env-file=.env.mock .output/server/index.mjs",
      url: `${APP}/api/health`,
      // Ces valeurs l'emportent sur celles de .env.mock
      env: {
        PORT: "3100",
        NUXT_PUBLIC_BASE_URL: APP,
        LOGTO_ENDPOINT: MOCK,
        STEAM_API_URL: `${MOCK}/steam`,
        STEAM_OPENID_URL: `${MOCK}/openid/login`,
        TWITCH_TOKEN_URL: `${MOCK}/twitch/token`,
        IGDB_API_URL: `${MOCK}/igdb`,
        XBOX_MOCK_URL: MOCK,
        PSN_MOCK_URL: MOCK,
        BATTLENET_MOCK_URL: MOCK,
      },
    },
  ],
});
