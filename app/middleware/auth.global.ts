/**
 * Pages privées par défaut ; `definePageMeta({ public: true })` ouvre une page aux visiteurs.
 * Côté serveur, seules les pages publiques sont rendues : rien à vérifier.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;
  const store = useMeStore();
  // Une page publique s'affiche sans attendre ; la barre se met à jour ensuite. Rendue par le serveur
  // pour un visiteur, elle doit être hydratée telle quelle : connaître le joueur plus tôt la casse.
  if (to.meta.public) {
    onNuxtReady(() => store.ensure().catch(() => {}));
    return;
  }
  await store.ensure();
  if (!store.me) {
    return navigateTo(`/api/auth/login?returnTo=${encodeURIComponent(to.fullPath)}`, {
      external: true,
    });
  }
  if (!store.me.username && to.path !== "/welcome") return navigateTo("/welcome");
  if (store.me.username && to.path === "/welcome") return navigateTo("/home");
});
