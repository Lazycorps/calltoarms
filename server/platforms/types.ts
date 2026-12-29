import type { Platform } from "../../shared/types/api";

export interface PlatformProfile {
  externalId: string;
  displayName: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  /** Jeu lancé en ce moment, si la plateforme le montre */
  playing: { externalId: string; name: string } | null;
}

export interface PlatformGame {
  externalId: string;
  name: string;
  playtimeMinutes: number;
  recentMinutes: number;
  lastPlayedAt: Date | null;
}

/** Contrat commun à toutes les plateformes : un connecteur en panne n'affecte pas les autres */
export interface PlatformConnector {
  platform: Platform;
  /** Profils publics ; un identifiant illisible est absent du résultat */
  fetchProfiles(externalIds: string[]): Promise<PlatformProfile[]>;
  /** Bibliothèque ; null si le joueur ne la rend pas publique */
  fetchLibrary(externalId: string): Promise<PlatformGame[] | null>;
}

/** Quota atteint ou plateforme saturée : réessayer plus tard */
export class PlatformBusyError extends Error {}
