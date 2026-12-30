import type { LiveEvent, MessageDTO, MessagePage } from "#shared/types/api";

/** Message écrit ici et pas encore confirmé par le serveur */
export interface Outgoing {
  clientId: string;
  content: string;
  replyTo: MessageDTO | null;
  createdAt: string;
  failed: boolean;
}

/** Messages d'un salon affiché, tenus à jour par les signaux du flux SSE */
export function useChannel(channelId: string) {
  const { run } = useAction();
  const items = ref<MessageDTO[]>([]);
  const outgoing = ref<Outgoing[]>([]);
  const hasOlder = ref(false);
  const ready = ref(false);
  const failed = ref(false);
  /** Dernier message lu à l'ouverture : place le repère « Nouveaux messages » */
  const lastRead = ref<number | null>(null);
  const url = `/api/channels/${channelId}/messages`;

  // Un message confirmé n'est plus en attente, d'où qu'il arrive
  const waiting = computed(() => {
    const known = new Set(items.value.map((item) => item.clientId));
    return outgoing.value.filter((item) => !known.has(item.clientId));
  });
  // Oublié dès qu'il arrive, sinon il reviendrait « en envoi » une fois supprimé
  watch(items, () => {
    if (waiting.value.length < outgoing.value.length) outgoing.value = waiting.value;
  });

  async function load() {
    try {
      const page = await $fetch<MessagePage>(url);
      items.value = page.items;
      hasOlder.value = page.more;
      if (!ready.value) lastRead.value = page.lastRead;
      ready.value = true;
      failed.value = false;
    } catch {
      failed.value = !ready.value;
    }
  }

  let loadingOlder = false;
  async function loadOlder() {
    const before = items.value[0]?.id;
    if (loadingOlder || !hasOlder.value || !before) return;
    loadingOlder = true;
    try {
      const page = await $fetch<MessagePage>(url, { query: { before } });
      items.value = [...page.items, ...items.value];
      hasOlder.value = page.more;
    } catch {
      // Le bouton reste affiché pour réessayer
    } finally {
      loadingOlder = false;
    }
  }

  let fetching = false;
  let again = false;
  /** Un seul chargement à la fois ; un signal reçu pendant ce temps en demande un autre */
  async function loadNewer() {
    if (!ready.value) return;
    again = true;
    if (fetching) return;
    fetching = true;
    try {
      while (again) {
        again = false;
        const after = items.value.at(-1)?.id ?? 0;
        const page = await $fetch<MessagePage>(url, { query: { after } });
        items.value = [...items.value, ...page.items];
        again ||= page.more;
      }
    } catch {
      // Le prochain signal ou la reconnexion rattrape
    } finally {
      fetching = false;
    }
  }

  async function refreshOne(id: number) {
    try {
      const fresh = await $fetch<MessageDTO>(`/api/messages/${id}`);
      items.value = items.value.map((item) => (item.id === id ? fresh : item));
    } catch (error) {
      if ((error as { statusCode?: number }).statusCode !== 404) return;
      items.value = items.value
        .filter((item) => item.id !== id)
        .map((item) => (item.reply?.id === id ? { ...item, reply: null } : item));
    }
  }

  useEventBus<LiveEvent | { type: "resync" }>("live").on((event) => {
    if (event.type === "resync") return void load();
    if (event.type !== "message" || event.id !== channelId) return;
    if (!event.fresh && items.value.some((item) => item.id === event.messageId))
      void refreshOne(event.messageId!);
    else if (event.messageId! > (items.value.at(-1)?.id ?? 0)) void loadNewer();
  });

  async function deliver(item: Outgoing) {
    const mark = (value: boolean) =>
      (outgoing.value = outgoing.value.map((other) =>
        other.clientId === item.clientId ? { ...other, failed: value } : other,
      ));
    mark(false);
    try {
      await $fetch(url, {
        method: "POST",
        body: {
          clientId: item.clientId,
          content: item.content,
          replyToId: item.replyTo?.id ?? null,
        },
      });
      await loadNewer();
    } catch {
      mark(true);
    }
  }
  function send(content: string, replyTo: MessageDTO | null) {
    const item: Outgoing = {
      clientId: crypto.randomUUID(),
      content,
      replyTo,
      createdAt: new Date().toISOString(),
      failed: false,
    };
    outgoing.value = [...waiting.value, item];
    void deliver(item);
  }
  const discard = (clientId: string) =>
    (outgoing.value = outgoing.value.filter((item) => item.clientId !== clientId));

  const edit = (id: number, content: string) =>
    run(async () => {
      await $fetch(`/api/messages/${id}`, { method: "PATCH", body: { content } });
      await refreshOne(id);
    });
  const remove = (id: number) =>
    run(async () => {
      await $fetch(`/api/messages/${id}`, { method: "DELETE" });
      await refreshOne(id);
    });
  const react = (id: number, emoji: string, on: boolean) =>
    run(async () => {
      await $fetch(`/api/messages/${id}/reactions`, { method: "PUT", body: { emoji, on } });
      await refreshOne(id);
    });

  return {
    items,
    waiting,
    hasOlder,
    ready,
    failed,
    lastRead,
    load,
    loadOlder,
    send,
    deliver,
    discard,
    edit,
    remove,
    react,
  };
}
