import { fileURLToPath } from "node:url";
import { defineConfig } from "vite-plus/test/config";

const alias = {
  "#shared": fileURLToPath(new URL("shared", import.meta.url)),
  "~~": fileURLToPath(new URL(".", import.meta.url)),
};
const TEST_DATABASE = "postgres://calltoarms:calltoarms@localhost:5439/calltoarms_test";

export default defineConfig({
  test: {
    projects: [
      { resolve: { alias }, test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        resolve: { alias },
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          // Une seule base, vidée entre les tests
          fileParallelism: false,
          env: {
            DATABASE_URL: process.env.TEST_DATABASE_URL || TEST_DATABASE,
            STEAM_API_KEY: "test",
            STEAM_API_URL: "http://steam.test",
          },
        },
      },
    ],
  },
});
