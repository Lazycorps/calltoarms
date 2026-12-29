import { randomInt } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { PsnLinkDTO } from "../../../shared/types/api";
import { psnLink } from "../../database/schema";
import { findPsnPlayer, readPsnAbout } from "../../platforms/playstation";
import { db } from "../drizzle";
import { fail } from "../errors";
import { linkAccount } from "./platformService";
import { askPsn } from "./psnAccountService";

/** Le joueur donne son pseudo, puis prouve qu'il est le sien en plaçant un code sur son profil */
const VALID_MS = 86_400_000;
/** Sans 0, O, 1, I ni L, faciles à confondre en recopiant sur une manette */
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const newCode = () =>
  `CTA-${Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("")}`;

async function findPending(userId: string) {
  const [row] = await db
    .select()
    .from(psnLink)
    .where(and(eq(psnLink.userId, userId), gt(psnLink.createdAt, new Date(Date.now() - VALID_MS))));
  return row;
}

const toDTO = (row: typeof psnLink.$inferSelect): PsnLinkDTO => ({
  displayName: row.displayName,
  avatarUrl: row.avatarUrl,
  code: row.code,
});

export async function getPsnLink(userId: string): Promise<PsnLinkDTO | null> {
  const row = await findPending(userId);
  return row ? toDTO(row) : null;
}

export async function startPsnLink(userId: string, onlineId: string): Promise<PsnLinkDTO> {
  const player = await askPsn((token) => findPsnPlayer(token, onlineId));
  if (!player) throw fail(404, "psn_not_found");
  const pending = await findPending(userId);
  // Même joueur redemandé : garder le code, il l'a peut-être déjà recopié
  if (pending?.externalId === player.externalId) return toDTO(pending);
  const values = {
    externalId: player.externalId,
    displayName: player.displayName ?? onlineId,
    avatarUrl: player.avatarUrl,
    code: newCode(),
    createdAt: new Date(),
  };
  const [row] = await db
    .insert(psnLink)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: psnLink.userId, set: values })
    .returning();
  return toDTO(row!);
}

export async function verifyPsnLink(userId: string): Promise<void> {
  const pending = await findPending(userId);
  if (!pending) throw fail(404, "psn_code_expired");
  const { profile, texts } = await askPsn((token) =>
    readPsnAbout(token, { externalId: pending.externalId, onlineId: pending.displayName }),
  );
  if (!profile || !texts.some((text) => text.toUpperCase().includes(pending.code))) {
    throw fail(409, "psn_code_missing");
  }
  const { externalId, displayName, avatarUrl, profileUrl } = profile;
  await linkAccount(userId, "playstation", { externalId, displayName, avatarUrl, profileUrl });
  await cancelPsnLink(userId);
}

export async function cancelPsnLink(userId: string): Promise<void> {
  await db.delete(psnLink).where(eq(psnLink.userId, userId));
}
