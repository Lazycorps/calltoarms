import type {
  CallDTO,
  ChannelUnread,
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
  const chat = ref<ChannelUnread[]>([]);
  /** Salon affiché et lu jusqu'en bas : ses nouveaux messages ne sont pas « non lus » */
  const viewing = ref<string | null>(null);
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

  let counted = 0;
  const loadChat = async () => {
    const before = counted;
    const fresh = await $fetch<ChannelUnread[]>("/api/chat/unread");
    // Un message compté pendant l'appel manque peut-être à la réponse : redemander
    if (before !== counted) refreshers.unread?.();
    chat.value = fresh;
  };

  async function loadAll() {
    try {
      await Promise.all([
        loadFriends(),
        loadCalls(),
        loadSessions(),
        loadNotifications(),
        loadChat(),
      ]);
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
    unread: useDebounceFn(quietly(loadChat), 200),
    community: useDebounceFn(quietly(loadChat), 500),
  };

  /** Le signal suffit à compter : aucun appel pour un salon qui n'est pas affiché */
  function countMessage(event: LiveEvent) {
    if (event.removed && chat.value.some((item) => item.channelId === event.id && item.unread))
      return refreshers.unread?.();
    if (!event.fresh || (viewing.value === event.id && !document.hidden)) return;
    counted++;
    const entry = chat.value.find((item) => item.channelId === event.id);
    if (!entry) return refreshers.unread?.();
    entry.unread++;
    if (event.mention) entry.mentions++;
  }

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
      if (event.type === "message") countMessage(event);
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

  /** Selon le réglage de chaque communauté : tout, les mentions, ou rien */
  const countChat = (items: ChannelUnread[]) =>
    items.reduce(
      (sum, item) =>
        sum + (item.notify === "all" ? item.unread : item.notify === "calls" ? item.mentions : 0),
      0,
    );
  const chatBadge = computed(() => countChat(chat.value));
  const badgeOf = (slug: string) => countChat(chat.value.filter((item) => item.slug === slug));

  return {
    chat,
    chatBadge,
    badgeOf,
    viewing,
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
