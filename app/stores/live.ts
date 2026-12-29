import type {
  CallDTO,
  FriendDTO,
  LiveEvent,
  NotificationDTO,
  PlayerCard,
  SessionDTO,
} from "#shared/types/api";

/** Données partagées entre les écrans et tenues à jour par le flux SSE */
export const useLiveStore = defineStore("live", () => {
  const friends = ref<FriendDTO[]>([]);
  const incoming = ref<PlayerCard[]>([]);
  const outgoing = ref<PlayerCard[]>([]);
  const calls = ref<CallDTO[]>([]);
  const sessions = ref<SessionDTO[]>([]);
  const notifications = ref<NotificationDTO[]>([]);
  const unread = ref(0);
  const ready = ref(false);
  const failed = ref(false);
  const bus = useEventBus<LiveEvent | { type: "resync" }>("live");
  let source: EventSource | null = null;

  async function loadFriends() {
    const data = await $fetch<{
      friends: FriendDTO[];
      incoming: PlayerCard[];
      outgoing: PlayerCard[];
    }>("/api/friends");
    friends.value = data.friends;
    incoming.value = data.incoming;
    outgoing.value = data.outgoing;
  }
  const loadCalls = async () => {
    calls.value = await $fetch<CallDTO[]>("/api/calls");
  };
  const loadSessions = async () => {
    sessions.value = await $fetch<SessionDTO[]>("/api/sessions");
  };
  async function loadNotifications() {
    const data = await $fetch<{ items: NotificationDTO[]; unread: number }>("/api/notifications");
    notifications.value = data.items;
    unread.value = data.unread;
  }

  async function loadAll() {
    try {
      await Promise.all([loadFriends(), loadCalls(), loadSessions(), loadNotifications()]);
      failed.value = false;
      ready.value = true;
    } catch {
      failed.value = true;
    }
  }

  const quietly = (run: () => Promise<void>) => () => void run().catch(() => {});
  // Une rafale de signaux ne déclenche qu'un rechargement
  const refreshers: Partial<Record<LiveEvent["type"], () => void>> = {
    presence: useDebounceFn(
      quietly(async () => {
        await Promise.all([loadFriends(), useMeStore().load()]);
      }),
      300,
    ),
    friends: useDebounceFn(quietly(loadFriends), 200),
    call: useDebounceFn(quietly(loadCalls), 100),
    session: useDebounceFn(quietly(loadSessions), 200),
    notification: useDebounceFn(quietly(loadNotifications), 100),
  };

  function connect() {
    if (source) return;
    source = new EventSource("/api/events");
    source.addEventListener("open", () => {
      // Seulement une fois à l'écoute : aucun changement ne peut passer entre les deux
      void loadAll();
      bus.emit({ type: "resync" });
    });
    source.addEventListener("message", (message: MessageEvent<string>) => {
      const event = JSON.parse(message.data) as LiveEvent;
      refreshers[event.type]?.();
      bus.emit(event);
    });
    source.addEventListener("error", () => {
      // Refus définitif (redémarrage, session expirée) : le navigateur ne réessaie pas seul
      if (source?.readyState !== EventSource.CLOSED) return;
      source = null;
      void loadAll();
      setTimeout(connect, 5000);
    });
  }

  /** Fait disparaître les appels dont l'heure est passée sans attendre le serveur */
  const now = useClock(15_000);
  const openCalls = computed(() =>
    calls.value.filter((call) => new Date(call.expiresAt).getTime() > now.value),
  );

  return {
    friends,
    incoming,
    outgoing,
    calls: openCalls,
    sessions,
    notifications,
    unread,
    ready,
    failed,
    connect,
    loadAll,
    loadFriends,
    loadCalls,
    loadSessions,
    loadNotifications,
  };
});
