/** Plateformes qu'un compte peut relier */
export const LINKED_PLATFORMS = ["steam", "playstation", "xbox", "battlenet"] as const;
export type LinkedPlatform = (typeof LINKED_PLATFORMS)[number];
/** Les autres n'existent qu'en ajout manuel */
export const PLATFORMS = [...LINKED_PLATFORMS, "nintendo", "epic", "gog", "other"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const WOW_REGIONS = ["eu", "us", "kr", "tw"] as const;
export type WowRegion = (typeof WOW_REGIONS)[number];

/** `forever` : jeu à part, avec un nom de famille et un type de serveur au lieu d'un royaume */
export const WOW_GAMES = ["retail", "forever"] as const;
export type WowGame = (typeof WOW_GAMES)[number];
/** Personnages montrés sur un profil, au plus */
export const MAX_WOW_SHOWN = 6;

/** Personnage de World of Warcraft ; null : Blizzard ne le donne pas, ou pas encore lu */
export interface WowCharacterDTO {
  game: WowGame;
  region: WowRegion;
  characterId: number;
  name: string;
  realm: string;
  level: number;
  className: string | null;
  race: string | null;
  faction: string | null;
  spec: string | null;
  guild: string | null;
  itemLevel: number | null;
  achievementPoints: number | null;
  /** Page du personnage dans l'Armurerie de Blizzard */
  armoryUrl: string;
  /** Montré sur le profil */
  shown: boolean;
  /** Portrait et cote : lus pour les seuls personnages montrés */
  mythicRating: number | null;
  avatarUrl: string | null;
  lastLoginAt: string | null;
}

export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "call_received"
  | "call_response"
  | "call_closed"
  | "session_invite"
  | "session_confirmed"
  | "session_cancelled"
  | "session_reminder"
  | "community_invite"
  | "community_mention"
  | "psn_expiring"
  | "report_received";

/** Notifications réglables par le joueur ; les autres ne concernent que les administrateurs */
export const NOTIFICATION_TYPES: NotificationType[] = [
  "friend_request",
  "friend_accepted",
  "call_received",
  "call_response",
  "call_closed",
  "session_invite",
  "session_confirmed",
  "session_cancelled",
  "session_reminder",
  "community_invite",
  "community_mention",
];

export interface NotificationData {
  callId?: string;
  sessionId?: string;
  gameId?: number;
  gameName?: string;
  title?: string;
  message?: string;
  response?: "joining" | "soon" | "declined";
  startsAt?: string;
  /** Lien d'invitation d'une communauté */
  communityToken?: string;
  /** Nom de la communauté, pour un appel ou une session de groupe */
  community?: string;
  communitySlug?: string;
  channelId?: string;
}

/** Signal envoyé au client, qui recharge la partie concernée */
export interface LiveEvent {
  type:
    | "presence"
    | "call"
    | "session"
    | "friends"
    | "notification"
    | "library"
    | "community"
    | "message"
    | "unread";
  /** Élément concerné ; pour `message`, le salon */
  id?: string;
  messageId?: number;
  /** Nouveau message d'un autre joueur, et s'il cite celui qui reçoit le signal */
  fresh?: boolean;
  mention?: boolean;
  /** Message supprimé : il ne compte plus parmi les non-lus */
  removed?: boolean;
}

export interface GameCard {
  id: number;
  slug: string;
  name: string;
  coverUrl: string | null;
  releaseYear: number | null;
  maxPlayers: number | null;
}

/** Résultat du sélecteur de jeu : la possession n'est qu'une indication */
export interface GameChoice extends GameCard {
  owned: boolean;
  friendsOwning: number;
}

export interface GameSuggestions {
  recent: GameChoice[];
  library: GameChoice[];
  trending: GameChoice[];
}

export interface PlayerCard {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export type Relation = "self" | "friend" | "outgoing" | "incoming" | "none";

export interface PresenceDTO {
  state: "playing" | "available";
  game: GameCard | null;
  note: string | null;
  startedAt: string;
  expiresAt: string;
}

/** Page d'un joueur ; ses jeux se lisent à part, s'il les montre */
export interface PlayerProfileDTO extends PlayerCard {
  bio: string | null;
  memberSince: string;
  relation: Relation;
  presence: PresenceDTO | null;
  seesLibrary: boolean;
}

export interface FriendDTO extends PlayerCard {
  presence: PresenceDTO | null;
  muted: boolean;
}

export type CallResponse = "pending" | "joining" | "soon" | "declined";

/** Communauté d'un appel ou d'une session, montrée à ses seuls membres */
export interface CommunityLink {
  slug: string;
  name: string;
}

export interface CallDTO {
  id: string;
  community: CommunityLink | null;
  host: PlayerCard;
  game: GameCard;
  message: string | null;
  slots: number | null;
  taken: number;
  status: "open" | "closed" | "expired";
  expiresAt: string;
  createdAt: string;
  isHost: boolean;
  myResponse: CallResponse | null;
  /** Réservé à l'hôte */
  shareToken: string | null;
  /** Dans un appel de groupe, seulement ceux qui ont répondu */
  players: (PlayerCard & { response: CallResponse })[];
}

export type Vote = "yes" | "maybe" | "no";

export interface SessionDTO {
  id: string;
  community: CommunityLink | null;
  title: string;
  description: string | null;
  host: PlayerCard;
  game: GameCard;
  durationMinutes: number;
  maxPlayers: number | null;
  status: "polling" | "confirmed" | "cancelled";
  startsAt: string | null;
  isHost: boolean;
  myStatus: "invited" | "going" | "declined";
  participants: (PlayerCard & { status: "invited" | "going" | "declined" })[];
  slots: { id: string; startsAt: string; myVote: Vote | null; votes: Record<Vote, number> }[];
  createdAt: string;
}

export interface NotificationDTO {
  id: string;
  type: NotificationType;
  actor: PlayerCard | null;
  data: NotificationData;
  readAt: string | null;
  createdAt: string;
}

export interface MeDTO {
  id: string;
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  bio: string | null;
  timezone: string;
  presenceVisibility: "friends" | "nobody";
  libraryVisibility: "friends" | "nobody";
  discoverable: boolean;
  friendCode: string;
  role: "user" | "admin";
  presence: PresenceDTO | null;
}

export interface AchievementProgress {
  unlocked: number;
  total: number;
}

/** Tous les succès d'un jeu sont-ils obtenus ? */
export const hasAllAchievements = (progress: AchievementProgress | null): boolean =>
  progress !== null && progress.unlocked === progress.total;

/** Exemplaire d'un jeu sur une plateforme */
export interface LibraryCopy {
  platform: Platform;
  playtimeMinutes: number;
  /** Ajouté à la main par le joueur */
  manual: boolean;
  /** Absent de la dernière synchronisation : gardé, mais plus possédé */
  missing: boolean;
}

export interface LibraryEntry extends GameCard {
  playtimeMinutes: number;
  recentMinutes: number;
  lastPlayedAt: string | null;
  copies: LibraryCopy[];
  /** Fin du jeu, s'il est marqué terminé par le joueur ; indépendant des succès */
  finishedAt: string | null;
  /** Dernier succès, s'ils sont tous obtenus */
  completedAt: string | null;
  achievements: AchievementProgress | null;
}

/** Ami qui a un jeu et montre sa bibliothèque */
export interface GameFriendDTO extends PlayerCard {
  playtimeMinutes: number;
  achievements: AchievementProgress | null;
}

/** Ce qui concerne le joueur connecté sur la fiche d'un jeu */
export interface MyGameDTO extends GameChoice {
  muted: boolean;
  friends: GameFriendDTO[];
  mine: LibraryEntry | null;
  /** Ses derniers jours sur ce jeu */
  journal: JournalEntry[];
}

export interface GameAchievementsDTO {
  /** Ami à qui se comparer */
  friend: PlayerCard | null;
  sets: AchievementSetDTO[];
}

/** Succès vu par un joueur ; `secret` : textes masqués tant qu'il ne l'a pas obtenu */
export interface AchievementDTO {
  key: string;
  name: string | null;
  description: string | null;
  iconUrl: string | null;
  secret: boolean;
  rarity: number | null;
  points: number | null;
  unlocked: boolean;
  unlockedAt: string | null;
  /** Seulement en comparaison avec un ami */
  friendUnlocked?: boolean;
  /** Amis qui l'ont obtenu (identifiants) */
  friends: string[];
}

export interface AchievementSetDTO {
  platform: Platform;
  /** null : ce joueur n'a pas le jeu sur cette plateforme */
  mine: AchievementProgress | null;
  friend: AchievementProgress | null;
  achievements: AchievementDTO[];
}

export interface AchievementHighlight {
  game: GameCard;
  platform: Platform;
  name: string;
  description: string | null;
  iconUrl: string | null;
  rarity: number | null;
  unlockedAt: string | null;
}

export interface LibraryTotals {
  games: number;
  playtimeMinutes: number;
  unlocked: number;
  /** Marqués terminés, ou dont tous les succès sont obtenus */
  finished: number;
  /** Jeux dont tous les succès sont obtenus */
  completed: number;
}

export interface LibraryStats extends LibraryTotals {
  platforms: { platform: Platform; games: number; playtimeMinutes: number }[];
  recent: AchievementHighlight[];
  rarest: AchievementHighlight[];
}

export interface PlayDay {
  /** Jour civil, dans le fuseau du joueur */
  day: string;
  minutes: number;
}

/** Espace dédié à la bibliothèque d'un joueur */
export interface LibraryHubDTO {
  player: PlayerCard;
  isSelf: boolean;
  presence: PresenceDTO | null;
  library: LibraryEntry[];
  stats: LibraryStats;
  /** Temps joué sur les deux dernières semaines */
  recentMinutes: number;
  /** Premier jour mesuré, si une plateforme jouée récemment est reliée depuis moins longtemps */
  recentSince: string | null;
  /** Personnages montrés, si Battle.net est relié */
  wow: WowCharacterDTO[];
  days: PlayDay[];
}

/** Ce qu'un joueur a fait sur un jeu en une journée */
export interface JournalEntry {
  day: string;
  game: GameCard;
  /** 0 : temps inconnu ce jour-là */
  minutes: number;
  unlocked: number;
  /** Marqué terminé par le joueur */
  finished: boolean;
  /** Dernier succès du jeu obtenu ce jour-là */
  completed: boolean;
  /** Les plus rares ; les secrets d'un ami sont comptés sans être nommés */
  achievements: { key: string; name: string; iconUrl: string | null; rarity: number | null }[];
}

export interface JournalPage {
  entries: JournalEntry[];
  /** À renvoyer pour lire la suite ; null : fin du journal */
  before: string | null;
}

export interface CompareSide {
  playtimeMinutes: number;
  achievements: AchievementProgress | null;
}

export interface CompareDTO {
  player: PlayerCard;
  mine: LibraryTotals;
  theirs: LibraryTotals;
  games: { game: GameCard; mine: CompareSide; theirs: CompareSide }[];
}

/** Semaine d'un ami : ses jeux de chaque jour, dans l'ordre de `HomeActivityDTO.days` */
export interface FriendWeekDTO {
  player: PlayerCard;
  /** 0 : temps inconnu */
  minutes: number;
  unlocked: number;
  finished: GameCard[];
  days: GameCard[][];
}

/** Ce qu'un ami a fait sur un jeu cette semaine */
export interface FriendPlayDTO {
  player: PlayerCard;
  game: GameCard;
  /** Dernier jour où il y a joué */
  day: string;
  minutes: number;
  unlocked: number;
  /** Nom du succès s'il n'y en a qu'un ; un succès secret n'est jamais nommé */
  achievement: string | null;
  finished: boolean;
  /** Son propre temps sur ce jeu ; null s'il ne l'a pas */
  mine: number | null;
}

/** Nouveaux membres d'une communauté */
export interface ArrivalsDTO {
  community: CommunityLink;
  game: GameCard | null;
  players: PlayerCard[];
  at: string;
}

/** Membres d'une communauté en jeu en ce moment, parmi ceux qui le montrent */
export interface CommunityPlayersDTO {
  community: CommunityLink;
  game: GameCard;
  players: PlayerCard[];
}

export interface HomeActivityDTO {
  /** Les sept derniers jours, aujourd'hui en dernier */
  days: string[];
  friends: FriendWeekDTO[];
  plays: FriendPlayDTO[];
  /** Dernier jeu lancé par le joueur */
  last: { game: GameCard; at: string } | null;
  arrivals: ArrivalsDTO[];
  playing: CommunityPlayersDTO[];
}

/** Liaison PlayStation commencée : code à placer dans « À propos » */
export interface PsnLinkDTO {
  displayName: string;
  avatarUrl: string | null;
  code: string;
}

export interface PsnAccountDTO {
  /** `missing` : aucun compte ; `refused` : jeton expiré ou rejeté par Sony */
  status: "unconfigured" | "missing" | "ok" | "expiring" | "refused" | "stopped";
  displayName: string | null;
  expiresAt: string | null;
}

/** Ce que PSN laisse lire d'un joueur ; aucun contenu n'est montré ni enregistré */
export interface PsnTrialDTO {
  about: "readable" | "empty" | "hidden";
  /** null : jeux et trophées privés */
  library: { games: number; withPlaytime: number; withTrophies: number } | null;
}

export interface PlatformAccountDTO {
  platform: LinkedPlatform;
  displayName: string | null;
  profileUrl: string | null;
  isPrivate: boolean;
  /** `reconnect` : autorisation expirée ; `unlinked` : délié, données gardées */
  syncStatus: "pending" | "ok" | "error" | "reconnect" | "unlinked";
  lastSyncAt: string | null;
  games: number;
  achievements: number;
}

// ---------------------------------------------------------------- Communautés

export type CommunityRole = "owner" | "moderator" | "member";
/** `calls` : appels et mentions seulement */
export const COMMUNITY_NOTIFY = ["all", "calls", "none"] as const;
export type CommunityNotify = (typeof COMMUNITY_NOTIFY)[number];

export interface CommunityCard {
  slug: string;
  name: string;
  description: string | null;
  visibility: "private" | "public";
  game: GameCard | null;
  members: number;
  /** Rôle du joueur qui regarde ; null s'il n'est pas membre */
  role: CommunityRole | null;
}
export type CommunityPreview = CommunityCard;

export interface CommunityPerson extends PlayerCard {
  role: CommunityRole;
  presence: PresenceDTO | null;
}

export interface CommunityDTO extends CommunityCard {
  id: string;
  /** Réservé aux membres */
  membership: {
    inviteToken: string;
    showPresence: boolean;
    notify: CommunityNotify;
    people: CommunityPerson[];
    channels: ChannelDTO[];
  } | null;
}

export interface ChannelDTO {
  id: string;
  name: string;
}

export interface ReactionCount {
  emoji: string;
  count: number;
  mine: boolean;
}

export interface MessageDTO {
  id: number;
  clientId: string;
  author: PlayerCard;
  content: string;
  /** Message auquel celui-ci répond ; null aussi s'il n'est plus lisible */
  reply: { id: number; author: string; excerpt: string } | null;
  /** Pseudos des joueurs cités */
  mentions: string[];
  mentionsMe: boolean;
  reactions: ReactionCount[];
  createdAt: string;
  editedAt: string | null;
}

export interface MessagePage {
  items: MessageDTO[];
  /** Il en reste au-delà de cette page */
  more: boolean;
  lastRead: number | null;
}

export interface ChannelUnread {
  channelId: string;
  slug: string;
  notify: CommunityNotify;
  unread: number;
  mentions: number;
}

/** Signalement, pour l'administration */
export interface ReportDTO {
  id: string;
  kind: "user" | "message" | "community";
  reason: string;
  details: string | null;
  /** Copie du texte signalé */
  excerpt: string | null;
  status: "open" | "resolved" | "dismissed";
  createdAt: string;
  /** Joueur visé, ou auteur du message */
  target: (PlayerCard & { suspended: boolean }) | null;
  /** Message encore en ligne */
  messageId: number | null;
  community: { id: string; name: string; suspended: boolean } | null;
  reporter: PlayerCard | null;
}
