import type {
  CallDTO,
  CommunityCard,
  GameCard,
  GameChoice,
  HomeActivityDTO,
  PlayerCard,
} from "#shared/types/api";

/** Tuile de l'accueil : une occasion de jouer, et le geste qui va avec */
export interface HomeTile {
  key: string;
  title: string;
  line: string;
  game: GameCard | null;
  faces: PlayerCard[];
  call?: CallDTO;
  /** Idée de jeu, sans rien en cours ni de prévu : masquée sur mobile, sauf en première place */
  secondary?: boolean;
  action?: { label: string; icon: string; to?: string; run?: () => void };
}
/** Une grande tuile, puis des colonnes de deux : 5, 7 ou 9 selon la largeur de l'écran */
export const HOME_TILES = 9;
const DAY_MS = 86_400_000;

/**
 * Remplit les tuiles, un jeu par tuile : appels ouverts, joueurs présents, sessions, jeux récents
 * des amis, puis son dernier jeu, celui de ses communautés et les tendances. Jamais d'accueil vide.
 */
export function useHomeTiles(
  activity: Ref<HomeActivityDTO | null | undefined>,
  communities: Ref<CommunityCard[]>,
  trends: Ref<GameChoice[]>,
) {
  const { t } = useI18n();
  const live = useLiveStore();
  const { start } = useCompose();
  const { time, dateTime, civilDay, ago, hours } = useFormat();
  const list = (names: string[]) => new Intl.ListFormat("fr").format(names);
  const names = (players: PlayerCard[]) =>
    players.length > 3
      ? t("home.tile.friends", { n: players.length })
      : list(players.map((player) => player.displayName));

  return computed(() => {
    const tiles: HomeTile[] = [];
    const used = new Set<number>();
    const add = (tile: HomeTile) => {
      if (tiles.length >= HOME_TILES || (tile.game && used.has(tile.game.id))) return;
      if (tile.game) used.add(tile.game.id);
      tiles.push(tile);
    };
    const callAction = (label: string, options: Parameters<typeof start>[0]) => ({
      label: t(label),
      icon: "i-lucide-chevrons-up",
      run: () => start(options),
    });

    for (const call of live.calls.filter((item) => item.myResponse !== "declined")) {
      add({
        key: `call-${call.id}`,
        title: call.game.name,
        line: "",
        game: call.game,
        faces: [
          call.host,
          ...call.players.filter((player) => ["joining", "soon"].includes(player.response)),
        ],
        call,
      });
    }

    const playing = live.friends.filter(
      (friend) => friend.presence?.state === "playing" && friend.presence.game,
    );
    for (const friends of Map.groupBy(playing, (friend) => friend.presence!.game!.id).values()) {
      const game = friends[0]!.presence!.game!;
      add({
        key: `playing-${game.id}`,
        title: game.name,
        line: t("home.tile.playing", { names: names(friends) }, friends.length),
        game,
        faces: friends,
        action: callAction("home.tile.join", { game, friendIds: friends.map((item) => item.id) }),
      });
    }
    for (const group of activity.value?.playing ?? []) {
      add({
        key: `group-${group.community.slug}-${group.game.id}`,
        title: group.game.name,
        line: t(
          "home.tile.membersPlaying",
          { n: group.players.length, community: group.community.name },
          group.players.length,
        ),
        game: group.game,
        faces: group.players,
        action: callAction("home.tile.join", {
          game: group.game,
          community: group.community.slug,
        }),
      });
    }
    for (const friend of live.friends.filter((item) => item.presence?.state === "available")) {
      const presence = friend.presence!;
      add({
        key: `free-${friend.id}`,
        title: presence.game?.name ?? friend.displayName,
        line: t("home.tile.available", {
          name: friend.displayName,
          time: time(presence.expiresAt),
        }),
        game: presence.game,
        faces: [friend],
        action: callAction("friends.call", {
          game: presence.game ?? undefined,
          friendIds: [friend.id],
        }),
      });
    }

    const soon = Date.now() + 7 * DAY_MS;
    for (const session of live.sessions) {
      const voting = !session.startsAt;
      if (!voting && Date.parse(session.startsAt!) > soon) continue;
      const pending = voting && session.slots.some((slot) => !slot.myVote);
      add({
        key: `session-${session.id}`,
        title: session.game.name,
        line: voting
          ? t("home.tile.voting", { title: session.title })
          : [
              session.title === session.game.name ? null : session.title,
              dateTime(session.startsAt!),
            ]
              .filter(Boolean)
              .join(", "),
        game: session.game,
        faces: session.participants.filter((player) => player.status === "going"),
        action: {
          label: t(pending ? "home.tile.vote" : "home.tile.see"),
          icon: pending ? "i-lucide-vote" : "i-lucide-calendar-days",
          to: `/sessions/${session.id}`,
        },
      });
    }

    for (const plays of Map.groupBy(activity.value?.plays ?? [], (play) => play.game.id).values()) {
      const [first] = plays;
      const { game, day, minutes } = first!;
      const players = plays.map((play) => play.player);
      const when = civilDay(day, true).toLowerCase();
      add({
        key: `recent-${game.id}`,
        secondary: true,
        title: game.name,
        line:
          players.length === 1 && minutes
            ? t("home.tile.playedFor", { name: names(players), when, h: hours(minutes) })
            : t("home.tile.played", { names: names(players), when }, players.length),
        game,
        faces: players,
        action: callAction("home.tile.propose", {
          game,
          friendIds: players.map((player) => player.id),
        }),
      });
    }

    const last = activity.value?.last;
    if (last) {
      add({
        key: "last",
        secondary: true,
        title: last.game.name,
        line: t("home.tile.last", { date: ago(last.at) }),
        game: last.game,
        faces: [],
        action: callAction("home.tile.propose", { game: last.game }),
      });
    }
    for (const community of communities.value) {
      if (!community.game) continue;
      add({
        key: `community-${community.slug}`,
        secondary: true,
        title: community.game.name,
        line: t("home.tile.community", { name: community.name }),
        game: community.game,
        faces: [],
        action: callAction("community.callGroup", {
          game: community.game,
          community: community.slug,
        }),
      });
    }
    for (const game of trends.value) {
      add({
        key: `trend-${game.id}`,
        secondary: true,
        title: game.name,
        line: game.friendsOwning
          ? t("home.tile.trendOwned", { n: game.friendsOwning }, game.friendsOwning)
          : t("home.tile.trend"),
        game,
        faces: [],
        action: callAction("home.tile.propose", { game }),
      });
    }
    return tiles;
  });
}
