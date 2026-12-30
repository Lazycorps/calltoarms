export default defineNuxtConfig({
  compatibilityDate: "2026-12-01",
  modules: ["@nuxt/ui", "@pinia/nuxt", "@vueuse/nuxt", "@nuxtjs/i18n"],
  css: ["~/assets/css/main.css"],
  devtools: { enabled: false },
  // L'application est une SPA ; seules les pages partageables sont rendues par le serveur
  // (référencement et aperçus de liens dans Discord, WhatsApp…)
  ssr: true,
  routeRules: {
    "/**": { ssr: false },
    "/": { ssr: true },
    "/g/**": { ssr: true },
    "/c/**": { ssr: true, headers: { "Referrer-Policy": "no-referrer" } },
    "/i/**": { ssr: true, headers: { "Referrer-Policy": "no-referrer" } },
    "/f/**": { ssr: true, headers: { "Referrer-Policy": "no-referrer" } },
    "/privacy": { ssr: true },
    "/terms": { ssr: true },
  },
  app: {
    head: {
      title: "Calltoarms",
      htmlAttrs: { lang: "fr" },
      meta: [
        { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
        { name: "theme-color", content: "#0d1417" },
      ],
      link: [
        { rel: "icon", type: "image/svg+xml", href: "/icon.svg" },
        { rel: "manifest", href: "/manifest.webmanifest" },
        { rel: "apple-touch-icon", href: "/icon-192.png" },
      ],
    },
  },
  colorMode: { preference: "dark", fallback: "dark" },
  icon: { clientBundle: { scan: true } },
  fonts: { defaults: { weights: [400, 500, 600, 700] } },
  i18n: {
    strategy: "no_prefix",
    defaultLocale: "fr",
    detectBrowserLanguage: false,
    locales: [{ code: "fr", language: "fr-FR", name: "Français", file: "fr.json" }],
  },
  runtimeConfig: {
    public: { baseUrl: "http://localhost:3000" },
  },
});
