export type Platform = "steam" | "playstation" | "xbox";

export type NotificationType =
  | "friend_request"
  | "friend_accepted"
  | "call_received"
  | "call_response"
  | "call_closed"
  | "session_invite"
  | "session_confirmed"
  | "session_cancelled"
  | "session_reminder";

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
}

/** Signal envoyé au client, qui recharge la partie concernée */
export interface LiveEvent {
  type: "presence" | "call" | "session" | "friends" | "notification" | "library";
  id?: string;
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

export interface FriendDTO extends PlayerCard {
  presence: PresenceDTO | null;
  muted: boolean;
}

export type CallResponse = "pending" | "joining" | "soon" | "declined";

export interface CallDTO {
  id: string;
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
  players: (PlayerCard & { response: CallResponse })[];
}

export type Vote = "yes" | "maybe" | "no";

export interface SessionDTO {
  id: string;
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

export interface LibraryEntry extends GameCard {
  playtimeMinutes: number;
  recentMinutes: number;
  lastPlayedAt: string | null;
  platforms: Platform[];
}

export interface PlatformAccountDTO {
  platform: Platform;
  displayName: string | null;
  profileUrl: string | null;
  isPrivate: boolean;
  syncStatus: "pending" | "ok" | "error";
  lastSyncAt: string | null;
  games: number;
}
