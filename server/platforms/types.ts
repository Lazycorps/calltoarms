import type { LinkedPlatform } from "../../shared/types/api";

export interface PlatformProfile {
  externalId: string;
  displayName: string | null;
  avatarUrl: string | null;
  profileUrl: string | null;
  /** Jeu lancé en ce moment, si la plateforme le montre */
  playing: PlatformTitle | null;
}

/** Ce qui permet de retrouver la fiche d'un jeu */
export interface PlatformTitle {
  externalId: string;
  name: string;
  /** Identifiant du magasin connu d'IGDB, s'il diffère de `externalId` */
  storeId?: string | null;
  coverUrl?: string | null;
  /** Appareils de cette version, selon la plateforme ("PS3", "XboxSeries") */
  devices?: string[];
}

export interface PlatformGame extends PlatformTitle {
  playtimeMinutes: number;
  recentMinutes: number;
  lastPlayedAt: Date | null;
  /** false : la plateforme ne donne pas le détail des succès de ce jeu */
  achievements?: boolean;
  /** Liste de succès, si elle a son propre identifiant. `mark` change quand il faut la relire. */
  achievementSet?: { externalId: string; mark: string };
}

export interface PlatformAchievement {
  key: string;
  name: string;
  description: string | null;
  iconUrl: string | null;
  hidden: boolean;
  /** Part des joueurs qui l'ont obtenu, en pourcentage */
  rarity: number | null;
  points: number | null;
}

export interface PlatformProgress {
  /** Liste complète, seulement si elle a été demandée */
  definitions: PlatformAchievement[] | null;
  unlocked: { key: string; at: Date | null }[];
}

/** Compte à lire, avec son autorisation si la plateforme en exige une */
export interface PlatformAccess {
  externalId: string;
  authorization?: string;
}

/** Contrat commun à toutes les plateformes : un connecteur en panne n'affecte pas les autres */
export interface PlatformConnector {
  platform: LinkedPlatform;
  /** false : clés absentes, la plateforme n'est pas proposée */
  configured(): boolean;
  /** Bibliothèque ; null si le joueur ne la rend pas publique */
  fetchLibrary(access: PlatformAccess): Promise<PlatformGame[] | null>;
  /** Succès d'un jeu ; null si le joueur ne les rend pas publics */
  fetchAchievements(
    access: PlatformAccess,
    /** Celui de `achievementSet` s'il existe, sinon celui du jeu */
    externalId: string,
    withDefinitions: boolean,
  ): Promise<PlatformProgress | null>;
  /** Jeux dont les succès sont lus d'affilée, puis pause en secondes avant la suite */
  achievementBatch: { size: number; pauseSeconds: number };
}

/** Quota atteint ou plateforme saturée : réessayer plus tard */
export class PlatformBusyError extends Error {}
/** Le compte de service de Calltoarms est refusé : le joueur n'y est pour rien */
export class ServiceAccountError extends PlatformBusyError {}
/** Autorisation expirée ou révoquée : le joueur doit se reconnecter */
export class PlatformAuthError extends Error {}
