import { and, desc, eq, lt, notInArray, or, sql } from "drizzle-orm";
import {
  WOW_GAMES,
  type WowCharacterDTO,
  type WowGame,
  type WowRegion,
} from "../../../shared/types/api";
import { platformAccount, wowCharacter } from "../../database/schema";
import {
  type WowIdentity,
  armoryUrl,
  fetchWowDetails,
  fetchWowProfile,
} from "../../platforms/battlenet";
import { PlatformAuthError } from "../../platforms/types";
import { type Tx, db } from "../drizzle";
import { fail } from "../errors";

/** Blizzard interdit de garder une fiche plus de 30 jours sans la revérifier */
const MAX_AGE_DAYS = 30;

type Row = typeof wowCharacter.$inferSelect;

interface CharacterKey {
  game: WowGame;
  region: WowRegion;
  characterId: number;
}

const isCharacter = (userId: string, { game, region, characterId }: CharacterKey) =>
  and(
    eq(wowCharacter.userId, userId),
    eq(wowCharacter.game, game),
    eq(wowCharacter.region, region),
    eq(wowCharacter.characterId, characterId),
  );

/**
 * Personnages lus à la connexion ; le choix du joueur survit à une reconnexion. `sources` : ce qui a
 * répondu, seul endroit où un personnage absent est effacé.
 */
export async function saveCharacters(
  tx: Tx,
  userId: string,
  login: { characters: WowIdentity[]; sources: Pick<WowIdentity, "game" | "region">[] },
): Promise<void> {
  const now = new Date();
  const { characters, sources } = login;
  await tx
    .insert(wowCharacter)
    .values(characters.map((character) => ({ ...character, userId, syncedAt: now })))
    .onConflictDoUpdate({
      target: [
        wowCharacter.userId,
        wowCharacter.game,
        wowCharacter.region,
        wowCharacter.characterId,
      ],
      set: {
        name: sql.raw('excluded."name"'),
        // Forever ne donne le type de serveur que dans la fiche : garder celui déjà lu
        realm: sql`coalesce(nullif(${sql.raw('excluded."realm"')}, ''), ${wowCharacter.realm})`,
        realmSlug: sql.raw('excluded."realmSlug"'),
        level: sql.raw('excluded."level"'),
        syncedAt: now,
      },
    });
  await tx.delete(wowCharacter).where(
    and(
      eq(wowCharacter.userId, userId),
      or(
        ...sources.map(({ game, region }) =>
          and(eq(wowCharacter.game, game), eq(wowCharacter.region, region)),
        ),
      ),
      notInArray(
        sql`${wowCharacter.game} || ':' || ${wowCharacter.region} || ':' || ${wowCharacter.characterId}`,
        characters.map(({ game, region, characterId }) => `${game}:${region}:${characterId}`),
      ),
    ),
  );
}

/** Les plus hauts niveaux d'abord, puis les mieux équipés ; WoW avant Forever */
const listRows = (userId: string): Promise<Row[]> =>
  db
    .select()
    .from(wowCharacter)
    .where(eq(wowCharacter.userId, userId))
    .orderBy(
      desc(wowCharacter.game),
      desc(wowCharacter.level),
      sql`${wowCharacter.itemLevel} desc nulls last`,
      wowCharacter.characterId,
    );

/** Choisis par le joueur ; à défaut, le meilleur de chaque jeu */
function shownAmong(rows: Row[]): Set<Row> {
  const chosen = rows.filter((row) => row.chosen);
  if (chosen.length) return new Set(chosen);
  const best = WOW_GAMES.map((game) => rows.find((row) => row.game === game));
  return new Set(best.filter((row) => row !== undefined));
}

/** Relit chaque fiche, efface celles qui n'existent plus ; rend la dernière connexion à chaque jeu */
export async function syncCharacters(userId: string): Promise<Map<WowGame, Date | null>> {
  // Mises à jour et non insertions : si le compte est délié pendant la lecture, rien ne réapparaît
  for (const row of await listRows(userId)) {
    const mine = isCharacter(userId, row);
    const found = await fetchWowProfile(row);
    if (found) {
      await db
        .update(wowCharacter)
        .set({ ...found, syncedAt: new Date() })
        .where(mine);
    } else await db.delete(wowCharacter).where(mine);
  }
  const rows = await listRows(userId);
  // Plus aucun personnage connu : seule une nouvelle connexion peut en donner
  if (!rows.length) throw new PlatformAuthError("aucun personnage");
  for (const row of shownAmong(rows)) {
    await db
      .update(wowCharacter)
      .set(await fetchWowDetails(row))
      .where(isCharacter(userId, row));
  }
  const lastLogins = new Map<WowGame, Date | null>();
  for (const { game, lastLoginAt } of rows) {
    const last = lastLogins.get(game) ?? null;
    lastLogins.set(game, lastLoginAt && (!last || lastLoginAt > last) ? lastLoginAt : last);
  }
  return lastLogins;
}

const toDTO = (row: Row, shown: boolean): WowCharacterDTO => ({
  game: row.game,
  region: row.region,
  characterId: row.characterId,
  name: row.name,
  realm: row.realm,
  level: row.level,
  className: row.className,
  race: row.race,
  faction: row.faction,
  spec: row.spec,
  guild: row.guild,
  itemLevel: row.itemLevel,
  achievementPoints: row.achievementPoints,
  mythicRating: row.mythicRating,
  avatarUrl: row.avatarUrl,
  lastLoginAt: row.lastLoginAt?.toISOString() ?? null,
  armoryUrl: armoryUrl(row),
  shown,
});

/** Tous les personnages du joueur ; l'accès est vérifié par l'appelant */
export async function listCharacters(userId: string): Promise<WowCharacterDTO[]> {
  const rows = await listRows(userId);
  const shown = shownAmong(rows);
  return rows.map((row) => toDTO(row, shown.has(row)));
}

/** Personnages montrés sur le profil ; l'accès est vérifié par l'appelant */
export async function listShownCharacters(userId: string): Promise<WowCharacterDTO[]> {
  return (await listCharacters(userId)).filter((character) => character.shown);
}

/** Remplace les personnages choisis ; une liste vide revient au choix automatique */
export async function chooseCharacters(userId: string, characters: CharacterKey[]): Promise<void> {
  await db.transaction(async (tx) => {
    // Verrou sur le compte : deux choix simultanés ne se mélangent pas
    await tx
      .select({ id: platformAccount.id })
      .from(platformAccount)
      .where(and(eq(platformAccount.userId, userId), eq(platformAccount.platform, "battlenet")))
      .for("update");
    await tx.update(wowCharacter).set({ chosen: false }).where(eq(wowCharacter.userId, userId));
    for (const character of characters) {
      const chosen = await tx
        .update(wowCharacter)
        .set({ chosen: true })
        .where(isCharacter(userId, character))
        .returning({ id: wowCharacter.characterId });
      if (!chosen.length) throw fail(404, "not_found");
    }
  });
}

/** Tâche quotidienne : efface les fiches que Blizzard ne confirme plus */
export async function purgeCharacters(): Promise<void> {
  const limit = new Date(Date.now() - MAX_AGE_DAYS * 86_400_000);
  await db.delete(wowCharacter).where(lt(wowCharacter.syncedAt, limit));
}
