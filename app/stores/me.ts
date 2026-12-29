import type { MeDTO } from "#shared/types/api";

export const useMeStore = defineStore("me", () => {
  const me = ref<MeDTO | null>(null);
  const loaded = ref(false);
  let pending: Promise<void> | null = null;

  async function load() {
    const data = await $fetch<{ me: MeDTO | null }>("/api/me");
    me.value = data.me;
    loaded.value = true;
  }
  /** Un seul chargement, partagé par tous les appelants */
  function ensure(): Promise<void> {
    if (loaded.value) return Promise.resolve();
    pending ??= load().finally(() => (pending = null));
    return pending;
  }
  async function update(changes: Partial<MeDTO>) {
    me.value = await $fetch<MeDTO>("/api/me", { method: "PATCH", body: changes });
  }
  async function leave(path: "/api/auth/logout" | "/api/auth/revoke") {
    const { url } = await $fetch<{ url: string }>(path, { method: "POST" });
    window.location.href = url;
  }
  return { me, loaded, load, ensure, update, leave };
});
