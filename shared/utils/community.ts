import type { CommunityRole } from "../types/api";

/** Limites de départ, volontairement prudentes */
export const COMMUNITY_LIMITS = { members: 500, owned: 5, name: 50, description: 500 };

const RANK: Record<CommunityRole, number> = { member: 0, moderator: 1, owner: 2 };

/** Exclure ou bannir : modérateur au moins, et seulement quelqu'un de rang inférieur */
export const canRemove = (actor: CommunityRole, target: CommunityRole) =>
  RANK[actor] >= RANK.moderator && RANK[actor] > RANK[target];

export const canModerate = (role: CommunityRole) => RANK[role] >= RANK.moderator;
