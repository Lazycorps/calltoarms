import { defineConfig } from "vite-plus";

// Outils Vite+ (vp lint / vp fmt / vp check). Dev et build restent pilotés par Nuxt.
export default defineConfig({
  fmt: { ignorePatterns: ["server/database/migrations/**", ".claude/**"] },
  lint: {
    plugins: ["typescript", "unicorn", "oxc", "import", "vue"],
    categories: { correctness: "error" },
    rules: {
      "typescript/no-explicit-any": "error",
      "no-console": ["warn", { allow: ["error", "warn"] }],
    },
  },
});
