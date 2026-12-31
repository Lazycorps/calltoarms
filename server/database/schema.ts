import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgSchema,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import {
  COMMUNITY_NOTIFY,
  LINKED_PLATFORMS,
  type NotificationData,
  type NotificationType,
  PLATFORMS,
  WOW_GAMES,
  WOW_REGIONS,
} from "../../shared/types/api";

export const calltoarms = pgSchema("calltoarms");

const at = () => timestamp({ mode: "date", withTimezone: true });
const createdAt = () => at().defaultNow().notNull();

// ---------------------------------------------------------------- Joueurs

export const user = calltoarms.table(
  "user",
  {
    id: uuid().primaryKey().defaultRandom(),
    /** Identifiant stable du compte Logto (`sub`) */
    authSubject: text().notNull().unique(),
    /** Null tant que l'inscription n'est pas terminée */
    username: text(),
    displayName: text(),
    avatarUrl: text(),
    bio: text(),
    timezone: text().default("Europe/Luxembourg").notNull(),
    presenceVisibility: text({ enum: ["friends", "nobody"] })
      .default("friends")
      .notNull(),
    libraryVisibility: text({ enum: ["friends", "nobody"] })
      .default("friends")
      .notNull(),
    /** Apparaît dans la recherche de joueurs */
    discoverable: boolean().default(true).notNull(),
    /** Code du lien d'ajout /f/[code], renouvelable */
    friendCode: text().notNull().unique(),
    role: text({ enum: ["user", "admin"] })
      .default("user")
      .notNull(),
    /** Incrémenté pour invalider toutes les sessions ouvertes */
    sessionEpoch: integer().default(0).notNull(),
    suspendedAt: at(),
    termsAcceptedAt: at(),
    ageConfirmedAt: at(),
    lastSeenAt: at(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("user_username_lower").on(sql`lower(${t.username})`)],
);

const userRef = () =>
  uuid()
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });

/** Une seule ligne par paire : userAId < userBId */
export const friendship = calltoarms.table(
  "friendship",
  {
    userAId: userRef(),
    userBId: userRef(),
    requesterId: userRef(),
    status: text({ enum: ["pending", "accepted"] })
      .default("pending")
      .notNull(),
    createdAt: createdAt(),
    acceptedAt: at(),
  },
  (t) => [
    primaryKey({ columns: [t.userAId, t.userBId] }),
    index("friendship_b").on(t.userBId),
    check("friendship_ordered", sql`${t.userAId} < ${t.userBId}`),
  ],
);

export const block = calltoarms.table(
  "block",
  { blockerId: userRef(), blockedId: userRef(), createdAt: createdAt() },
  (t) => [
    primaryKey({ columns: [t.blockerId, t.blockedId] }),
    index("block_blocked").on(t.blockedId),
  ],
);

// ---------------------------------------------------------------- Jeux

/** Jeu indépendant de la plateforme : un seul par titre, toutes consoles confondues */
export const game = calltoarms.table(
  "game",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    /** Null : jeu importé d'une plateforme et pas encore rapproché d'IGDB */
    igdbId: integer().unique(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    summary: text(),
    coverUrl: text(),
    releaseDate: date({ mode: "string" }),
    genres: jsonb().$type<string[]>().default([]).notNull(),
    platforms: jsonb().$type<string[]>().default([]).notNull(),
    /** Joueurs en ligne au maximum ; null : inconnu */
    maxPlayers: integer(),
    multiplayer: boolean(),
    popularity: real().default(0).notNull(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [index("game_name_lower").on(sql`lower(${t.name}) text_pattern_ops`)],
);

const gameRef = () =>
  integer()
    .notNull()
    .references(() => game.id, { onDelete: "cascade" });

/** Compte de Calltoarms sur une plateforme, qui lit ce que les joueurs y montrent à tous */
export const serviceAccount = calltoarms.table("service_account", {
  platform: text({ enum: LINKED_PLATFORMS }).primaryKey(),
  displayName: text(),
  /** Jetons chiffrés par `secretBox` ; null : refusés, il faut en saisir de nouveaux */
  credentials: text(),
  expiresAt: at().notNull(),
  /** false : arrêt d'urgence, plus aucun appel */
  enabled: boolean().default(true).notNull(),
  /** Administrateurs prévenus de l'expiration */
  warnedAt: at(),
  updatedAt: createdAt(),
});

/** Liaison PlayStation en attente : le code doit apparaître dans « À propos » du profil PSN */
export const psnLink = calltoarms.table("psn_link", {
  userId: userRef().primaryKey(),
  externalId: text().notNull(),
  displayName: text().notNull(),
  avatarUrl: text(),
  code: text().notNull(),
  createdAt: createdAt(),
});

export const gameExternalId = calltoarms.table(
  "game_external_id",
  {
    platform: text({ enum: LINKED_PLATFORMS }).notNull(),
    externalId: text().notNull(),
    gameId: gameRef(),
    /** Appareils de cette version : départage les fiches de même nom */
    devices: text().array(),
  },
  (t) => [
    primaryKey({ columns: [t.platform, t.externalId] }),
    index("game_external_game").on(t.gameId),
  ],
);

export const gameTrend = calltoarms.table("game_trend", {
  gameId: integer()
    .primaryKey()
    .references(() => game.id, { onDelete: "cascade" }),
  rank: integer().notNull(),
  score: real().notNull(),
  computedAt: createdAt(),
});

/** Sourdine d'un ami ou d'un jeu (exactement un des deux) */
export const mute = calltoarms.table(
  "mute",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userRef(),
    mutedUserId: uuid().references(() => user.id, { onDelete: "cascade" }),
    gameId: integer().references(() => game.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("mute_user").on(t.userId, t.mutedUserId),
    uniqueIndex("mute_game").on(t.userId, t.gameId),
    check("mute_one_target", sql`num_nonnulls(${t.mutedUserId}, ${t.gameId}) = 1`),
  ],
);

// ---------------------------------------------------------------- Plateformes

export const platformAccount = calltoarms.table(
  "platform_account",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userRef(),
    platform: text({ enum: LINKED_PLATFORMS }).notNull(),
    externalId: text().notNull(),
    displayName: text(),
    avatarUrl: text(),
    profileUrl: text(),
    /** Bibliothèque illisible : profil ou détails de jeu privés */
    isPrivate: boolean().default(false).notNull(),
    /** `reconnect` : autorisation expirée ; `unlinked` : délié, données gardées */
    syncStatus: text({ enum: ["pending", "ok", "error", "reconnect", "unlinked"] })
      .default("pending")
      .notNull(),
    /** Jetons chiffrés par `secretBox`, jamais renvoyés au client */
    credentials: text(),
    lastSyncAt: at(),
    nextPresenceAt: createdAt(),
    createdAt: createdAt(),
  },
  (t) => [
    // Un compte délié dont les données sont gardées ne bloque pas un autre joueur
    uniqueIndex("platform_account_external")
      .on(t.platform, t.externalId)
      .where(sql`${t.syncStatus} <> 'unlinked'`),
    uniqueIndex("platform_account_user").on(t.userId, t.platform),
    index("platform_account_presence").on(t.platform, t.nextPresenceAt),
  ],
);

/** Personnages WoW d'un compte Battle.net, effacés s'ils ne sont pas revérifiés sous 30 jours */
export const wowCharacter = calltoarms.table(
  "wow_character",
  {
    userId: userRef(),
    game: text({ enum: WOW_GAMES }).default("retail").notNull(),
    region: text({ enum: WOW_REGIONS }).notNull(),
    characterId: bigint({ mode: "number" }).notNull(),
    name: text().notNull(),
    realm: text().notNull(),
    realmSlug: text().notNull(),
    level: integer().notNull(),
    className: text(),
    race: text(),
    faction: text(),
    spec: text(),
    guild: text(),
    itemLevel: integer(),
    achievementPoints: integer(),
    mythicRating: real(),
    avatarUrl: text(),
    lastLoginAt: at(),
    /** Choisi par le joueur pour son profil ; aucun choisi : les meilleurs sont montrés */
    chosen: boolean().default(false).notNull(),
    syncedAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.game, t.region, t.characterId] })],
);

export const userGame = calltoarms.table(
  "user_game",
  {
    userId: userRef(),
    gameId: gameRef(),
    platform: text({ enum: PLATFORMS }).notNull(),
    playtimeMinutes: integer().default(0).notNull(),
    recentMinutes: integer().default(0).notNull(),
    lastPlayedAt: at(),
    /** Ajouté à la main ; reste vrai si une synchronisation le retrouve ensuite */
    manual: boolean().default(false).notNull(),
    /** Absent de la bibliothèque depuis cette synchronisation : gardé, jamais effacé */
    missingSince: at(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.gameId, t.platform] }),
    index("user_game_game").on(t.gameId),
  ],
);

/** Jeux que le joueur dit avoir terminés, quels que soient ses succès et la plateforme */
export const finishedGame = calltoarms.table(
  "finished_game",
  { userId: userRef(), gameId: gameRef(), finishedAt: createdAt() },
  (t) => [primaryKey({ columns: [t.userId, t.gameId] }), index("finished_game_game").on(t.gameId)],
);

/**
 * Temps joué par jour, dans le fuseau du joueur. Les plateformes ne donnent qu'un total : chaque
 * synchronisation note ce qui s'est ajouté depuis la précédente.
 */
export const playtimeDay = calltoarms.table(
  "playtime_day",
  {
    userId: userRef(),
    day: date({ mode: "string" }).notNull(),
    gameId: gameRef(),
    platform: text({ enum: LINKED_PLATFORMS }).notNull(),
    minutes: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day, t.gameId, t.platform] }),
    index("playtime_day_game").on(t.gameId),
  ],
);

// ---------------------------------------------------------------- Succès

/** Liste des succès d'un jeu sur une plateforme, commune à tous les joueurs */
export const achievementSet = calltoarms.table(
  "achievement_set",
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    platform: text({ enum: LINKED_PLATFORMS }).notNull(),
    externalId: text().notNull(),
    gameId: gameRef(),
    total: integer().default(0).notNull(),
    /** Null : liste jamais lue */
    refreshedAt: at(),
  },
  (t) => [
    uniqueIndex("achievement_set_external").on(t.platform, t.externalId),
    index("achievement_set_game").on(t.gameId),
  ],
);

const setRef = () =>
  integer()
    .notNull()
    .references(() => achievementSet.id, { onDelete: "cascade" });

export const achievement = calltoarms.table(
  "achievement",
  {
    setId: setRef(),
    key: text().notNull(),
    position: integer().notNull(),
    name: text().notNull(),
    description: text(),
    iconUrl: text(),
    hidden: boolean().default(false).notNull(),
    rarity: real(),
    points: integer(),
  },
  (t) => [primaryKey({ columns: [t.setId, t.key] })],
);

/** Avancement d'un joueur. `mark` change quand il a rejoué : ses succès sont alors relus. */
export const userAchievementSet = calltoarms.table(
  "user_achievement_set",
  {
    userId: userRef(),
    setId: setRef(),
    unlocked: integer().default(0).notNull(),
    lastPlayedAt: at(),
    mark: text().notNull(),
    syncedMark: text(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.setId] }),
    index("user_achievement_set_set").on(t.setId),
  ],
);

/** Succès obtenus seulement */
export const userAchievement = calltoarms.table(
  "user_achievement",
  { userId: userRef(), setId: integer().notNull(), key: text().notNull(), unlockedAt: at() },
  (t) => [
    primaryKey({ columns: [t.userId, t.setId, t.key] }),
    foreignKey({
      columns: [t.setId, t.key],
      foreignColumns: [achievement.setId, achievement.key],
    }).onDelete("cascade"),
    index("user_achievement_recent").on(t.userId, t.unlockedAt),
  ],
);

/** Compteur quotidien des appels à une API externe */
export const apiBudget = calltoarms.table(
  "api_budget",
  {
    provider: text().notNull(),
    day: date({ mode: "string" }).notNull(),
    calls: integer().notNull(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.day] })],
);

// ---------------------------------------------------------------- Présence

export const presence = calltoarms.table(
  "presence",
  {
    userId: userRef(),
    source: text({ enum: [...LINKED_PLATFORMS, "manual"] }).notNull(),
    state: text({ enum: ["playing", "available"] }).notNull(),
    gameId: integer().references(() => game.id, { onDelete: "set null" }),
    note: text(),
    startedAt: createdAt(),
    /** Au-delà, l'état est ignoré (worker arrêté, disponibilité terminée) */
    expiresAt: at().notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.source] })],
);

export const playActivity = calltoarms.table(
  "play_activity",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userRef(),
    gameId: gameRef(),
    source: text({ enum: LINKED_PLATFORMS }).default("steam").notNull(),
    startedAt: createdAt(),
    endedAt: at(),
  },
  (t) => [
    index("play_activity_user").on(t.userId, t.startedAt),
    index("play_activity_game").on(t.gameId, t.startedAt),
  ],
);

// ---------------------------------------------------------------- Appels

export const call = calltoarms.table(
  "call",
  {
    id: uuid().primaryKey().defaultRandom(),
    hostId: userRef(),
    gameId: gameRef(),
    /** Appel de groupe ; null : entre amis */
    communityId: uuid().references(() => community.id, { onDelete: "set null" }),
    message: text(),
    /** Places à pourvoir en plus de l'hôte ; null : illimité */
    slots: integer(),
    status: text({ enum: ["open", "closed", "expired"] })
      .default("open")
      .notNull(),
    shareToken: text().notNull().unique(),
    expiresAt: at().notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("call_host").on(t.hostId),
    index("call_open").on(t.status, t.expiresAt),
    index("call_community").on(t.communityId),
  ],
);

export const callRecipient = calltoarms.table(
  "call_recipient",
  {
    callId: uuid()
      .notNull()
      .references(() => call.id, { onDelete: "cascade" }),
    userId: userRef(),
    response: text({ enum: ["pending", "joining", "soon", "declined"] })
      .default("pending")
      .notNull(),
    respondedAt: at(),
  },
  (t) => [primaryKey({ columns: [t.callId, t.userId] }), index("call_recipient_user").on(t.userId)],
);

// ---------------------------------------------------------------- Sessions planifiées

export const session = calltoarms.table(
  "session",
  {
    id: uuid().primaryKey().defaultRandom(),
    hostId: userRef(),
    gameId: gameRef(),
    /** Session de groupe ; null : entre amis */
    communityId: uuid().references(() => community.id, { onDelete: "set null" }),
    title: text().notNull(),
    description: text(),
    durationMinutes: integer().default(120).notNull(),
    /** Joueurs au total, hôte compris ; null : illimité */
    maxPlayers: integer(),
    status: text({ enum: ["polling", "confirmed", "cancelled"] })
      .default("polling")
      .notNull(),
    /** Date retenue (UTC) */
    startsAt: at(),
    reminderSentAt: at(),
    createdAt: createdAt(),
    updatedAt: createdAt(),
  },
  (t) => [
    index("session_host").on(t.hostId),
    index("session_starts").on(t.status, t.startsAt),
    index("session_community").on(t.communityId),
  ],
);

const sessionRef = () =>
  uuid()
    .notNull()
    .references(() => session.id, { onDelete: "cascade" });

export const sessionSlot = calltoarms.table(
  "session_slot",
  { id: uuid().primaryKey().defaultRandom(), sessionId: sessionRef(), startsAt: at().notNull() },
  (t) => [uniqueIndex("session_slot_unique").on(t.sessionId, t.startsAt)],
);

export const sessionVote = calltoarms.table(
  "session_vote",
  {
    slotId: uuid()
      .notNull()
      .references(() => sessionSlot.id, { onDelete: "cascade" }),
    userId: userRef(),
    vote: text({ enum: ["yes", "maybe", "no"] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.slotId, t.userId] })],
);

export const sessionParticipant = calltoarms.table(
  "session_participant",
  {
    sessionId: sessionRef(),
    userId: userRef(),
    status: text({ enum: ["invited", "going", "declined"] })
      .default("invited")
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.sessionId, t.userId] }),
    index("session_participant_user").on(t.userId),
  ],
);

// ---------------------------------------------------------------- Notifications

export const notification = calltoarms.table(
  "notification",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userRef(),
    type: text().$type<NotificationType>().notNull(),
    actorId: uuid().references(() => user.id, { onDelete: "cascade" }),
    data: jsonb().$type<NotificationData>().default({}).notNull(),
    readAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index("notification_user").on(t.userId, t.createdAt)],
);

export const pushSubscription = calltoarms.table(
  "push_subscription",
  {
    id: uuid().primaryKey().defaultRandom(),
    userId: userRef(),
    endpoint: text().notNull().unique(),
    p256dh: text().notNull(),
    auth: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("push_subscription_user").on(t.userId)],
);

export const notificationPref = calltoarms.table("notification_pref", {
  userId: uuid()
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  /** Types dont l'envoi push est coupé */
  disabledPush: jsonb().$type<NotificationType[]>().default([]).notNull(),
  /** Heures calmes, en minutes depuis minuit dans le fuseau du joueur ; null : aucune */
  quietStart: integer(),
  quietEnd: integer(),
});

// ---------------------------------------------------------------- Communautés

export const community = calltoarms.table(
  "community",
  {
    id: uuid().primaryKey().defaultRandom(),
    slug: text().notNull().unique(),
    name: text().notNull(),
    description: text(),
    visibility: text({ enum: ["private", "public"] }).notNull(),
    gameId: integer().references(() => game.id, { onDelete: "set null" }),
    inviteToken: text().notNull().unique(),
    /** Suspendue par la modération : introuvable pour tous */
    suspendedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index("community_public").on(t.visibility, t.gameId)],
);

const communityRef = () =>
  uuid()
    .notNull()
    .references(() => community.id, { onDelete: "cascade" });

export const communityMember = calltoarms.table(
  "community_member",
  {
    communityId: communityRef(),
    userId: userRef(),
    role: text({ enum: ["owner", "moderator", "member"] })
      .default("member")
      .notNull(),
    /** Montrer à quoi je joue aux membres qui ne sont pas mes amis */
    showPresence: boolean().default(false).notNull(),
    notify: text({ enum: COMMUNITY_NOTIFY }).default("calls").notNull(),
    joinedAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.communityId, t.userId] }),
    index("community_member_user").on(t.userId),
    uniqueIndex("community_one_owner")
      .on(t.communityId)
      .where(sql`${t.role} = 'owner'`),
  ],
);

export const communityBan = calltoarms.table(
  "community_ban",
  {
    communityId: communityRef(),
    userId: userRef(),
    bannedBy: uuid().references(() => user.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.communityId, t.userId] })],
);

export const channel = calltoarms.table(
  "channel",
  {
    id: uuid().primaryKey().defaultRandom(),
    communityId: communityRef(),
    name: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("channel_community").on(t.communityId, t.createdAt)],
);

const channelRef = () =>
  uuid()
    .notNull()
    .references(() => channel.id, { onDelete: "cascade" });

export const message = calltoarms.table(
  "message",
  {
    /** Croissant dans un salon : l'envoi verrouille le salon avant de l'attribuer */
    id: bigint({ mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    channelId: channelRef(),
    authorId: userRef(),
    /** Choisi par le client : un envoi répété après une coupure ne crée pas de doublon */
    clientId: uuid().notNull(),
    content: text().notNull(),
    replyToId: bigint({ mode: "number" }).references((): AnyPgColumn => message.id, {
      onDelete: "set null",
    }),
    /** Joueurs cités, ou à qui l'on répond */
    mentions: uuid()
      .array()
      .default(sql`'{}'`)
      .notNull(),
    createdAt: createdAt(),
    editedAt: at(),
    /** Masqué pour tous, puis effacé par la purge */
    deletedAt: at(),
  },
  (t) => [
    index("message_channel").on(t.channelId, t.id),
    uniqueIndex("message_client").on(t.authorId, t.clientId),
    index("message_reply").on(t.replyToId),
  ],
);

export const messageReaction = calltoarms.table(
  "message_reaction",
  {
    messageId: bigint({ mode: "number" })
      .notNull()
      .references(() => message.id, { onDelete: "cascade" }),
    userId: userRef(),
    emoji: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.messageId, t.userId, t.emoji] })],
);

/** Dernier message lu, par joueur et par salon */
export const channelRead = calltoarms.table(
  "channel_read",
  {
    userId: userRef(),
    channelId: channelRef(),
    messageId: bigint({ mode: "number" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.channelId] })],
);

// ---------------------------------------------------------------- Modération

export const REPORT_KINDS = ["user", "message", "community"] as const;

export const report = calltoarms.table(
  "report",
  {
    id: uuid().primaryKey().defaultRandom(),
    reporterId: uuid().references(() => user.id, { onDelete: "set null" }),
    kind: text({ enum: REPORT_KINDS }).default("user").notNull(),
    /** Joueur visé, ou auteur du message ; vide pour une communauté */
    targetUserId: uuid().references(() => user.id, { onDelete: "cascade" }),
    messageId: bigint({ mode: "number" }).references(() => message.id, { onDelete: "set null" }),
    communityId: uuid().references(() => community.id, { onDelete: "set null" }),
    /** Copie du texte signalé, pour juger même après sa suppression ; effacée par la purge */
    excerpt: text(),
    reason: text({
      enum: ["harassment", "spam", "hate", "impersonation", "minor", "other"],
    }).notNull(),
    details: text(),
    status: text({ enum: ["open", "resolved", "dismissed"] })
      .default("open")
      .notNull(),
    handledBy: uuid().references(() => user.id, { onDelete: "set null" }),
    handledAt: at(),
    createdAt: createdAt(),
  },
  (t) => [index("report_status").on(t.status, t.createdAt)],
);

export const auditLog = calltoarms.table("audit_log", {
  id: uuid().primaryKey().defaultRandom(),
  actorId: uuid().references(() => user.id, { onDelete: "set null" }),
  action: text().notNull(),
  target: text().notNull(),
  createdAt: createdAt(),
});
