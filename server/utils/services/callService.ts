import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, inArray, lte, or, sql } from "drizzle-orm";
import type { CallDTO, CallResponse, GameCard, PlayerCard } from "../../../shared/types/api";
import { call, callRecipient, game, user } from "../../database/schema";
import { db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";
import { getFriendOwnerIds, getGame } from "./gameService";
import { notify } from "./notificationService";
import {
  activeUser,
  communityOpen,
  getCommunityLinks,
  getFriendIds,
  lockCommunityAudience,
  notBlockedWith,
  playerColumns,
  toGameCard,
  toPlayerCard,
} from "./visibilityService";

type CallRow = typeof call.$inferSelect;
/** Réponses qui occupent une place */
const COMING = new Set<CallResponse>(["joining", "soon"]);
const MAX_OPEN_CALLS = 3;

export interface CreateCallInput {
  /** N'importe quel jeu du catalogue : personne n'a besoin de le posséder */
  gameId: number;
  message: string | null;
  slots: number | null;
  minutes: number;
  audience: "all" | "selected" | "owners" | "community";
  recipientIds: string[];
  /** Communauté appelée, avec l'audience `community` */
  community?: string | null;
}

export async function createCall(hostId: string, input: CreateCallInput): Promise<string> {
  const target = await getGame({ id: input.gameId });
  const friends = await getFriendIds(hostId);
  let recipients = friends;
  if (input.audience === "selected") {
    const wanted = new Set(input.recipientIds);
    recipients = friends.filter((id) => wanted.has(id));
    if (!recipients.length) throw fail(400, "no_recipients");
  } else if (input.audience === "owners") {
    recipients = await getFriendOwnerIds(hostId, target.id);
  }

  const created = await db.transaction(async (tx) => {
    // Sérialise les créations d'un même joueur pour que la limite tienne
    await tx.select({ id: user.id }).from(user).where(eq(user.id, hostId)).for("update");
    const open = await tx
      .select({ communityId: call.communityId })
      .from(call)
      .where(and(eq(call.hostId, hostId), eq(call.status, "open"), gt(call.expiresAt, new Date())));
    if (open.length >= MAX_OPEN_CALLS) throw fail(409, "too_many_calls");
    const group =
      input.audience === "community"
        ? await lockCommunityAudience(tx, hostId, input.community ?? "")
        : null;
    if (group) {
      if (open.some((item) => item.communityId)) throw fail(409, "community_call_open");
      recipients = group.members;
    }
    const [row] = await tx
      .insert(call)
      .values({
        hostId,
        gameId: target.id,
        communityId: group?.id,
        message: input.message,
        slots: input.slots,
        shareToken: randomBytes(12).toString("base64url"),
        expiresAt: new Date(Date.now() + input.minutes * 60_000),
      })
      .returning({ id: call.id });
    if (recipients.length) {
      await tx
        .insert(callRecipient)
        .values(recipients.map((userId) => ({ callId: row!.id, userId })));
    }
    return { callId: row!.id, group };
  });
  const { callId, group } = created;

  await notify({
    userIds: recipients,
    type: "call_received",
    actorId: hostId,
    communityId: group?.id,
    data: {
      callId,
      gameId: target.id,
      gameName: target.name,
      message: input.message ?? undefined,
      community: group?.name,
    },
  });
  await publish([hostId, ...recipients], { type: "call", id: callId });
  return callId;
}

const effectiveStatus = (row: CallRow) =>
  row.status === "open" && row.expiresAt.getTime() <= Date.now() ? "expired" : row.status;

/** Appels complets, tels que `viewerId` peut les voir */
async function toDTOs(viewerId: string, rows: CallRow[]): Promise<CallDTO[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const [hosts, games, recipients, visible, links] = await Promise.all([
    db
      .select(playerColumns)
      .from(user)
      .where(
        inArray(
          user.id,
          rows.map((row) => row.hostId),
        ),
      ),
    db
      .select()
      .from(game)
      .where(
        inArray(
          game.id,
          rows.map((row) => row.gameId),
        ),
      ),
    db
      .select({ recipient: callRecipient, player: playerColumns })
      .from(callRecipient)
      .innerJoin(user, eq(user.id, callRecipient.userId))
      .where(and(inArray(callRecipient.callId, ids), activeUser))
      .orderBy(callRecipient.respondedAt),
    // Deux invités qui se sont bloqués ne se voient pas dans la liste
    db
      .selectDistinct({ id: callRecipient.userId })
      .from(callRecipient)
      .where(
        and(inArray(callRecipient.callId, ids), notBlockedWith(viewerId, callRecipient.userId)),
      ),
    getCommunityLinks(
      viewerId,
      rows.map((row) => row.communityId),
    ),
  ]);
  const visibleIds = new Set(visible.map((row) => row.id));
  return rows.map((row) => {
    const all = recipients.filter((item) => item.recipient.callId === row.id);
    const isHost = row.hostId === viewerId;
    return {
      id: row.id,
      community: links.get(row.communityId) ?? null,
      host: toPlayerCard(hosts.find((host) => host.id === row.hostId)!),
      game: toGameCard(games.find((item) => item.id === row.gameId)!),
      message: row.message,
      slots: row.slots,
      taken: all.filter((item) => COMING.has(item.recipient.response)).length,
      status: effectiveStatus(row),
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      isHost,
      myResponse: all.find((item) => item.player.id === viewerId)?.recipient.response ?? null,
      shareToken: isHost ? row.shareToken : null,
      players: all
        .filter(
          (item) =>
            visibleIds.has(item.player.id) &&
            (!row.communityId || item.recipient.response !== "pending"),
        )
        .map((item) => ({ ...toPlayerCard(item.player), response: item.recipient.response })),
    };
  });
}

const involves = (userId: string) =>
  or(
    eq(call.hostId, userId),
    sql`exists (select 1 from ${callRecipient} where ${callRecipient.callId} = ${call.id} and ${callRecipient.userId} = ${userId})`,
  );

const reachable = and(
  sql`exists (select 1 from ${user} where ${user.id} = ${call.hostId} and ${user.suspendedAt} is null)`,
  communityOpen(call.communityId),
);

export async function listActiveCalls(userId: string): Promise<CallDTO[]> {
  const rows = await db
    .select()
    .from(call)
    .where(
      and(involves(userId), reachable, eq(call.status, "open"), gt(call.expiresAt, new Date())),
    )
    .orderBy(desc(call.createdAt))
    .limit(50);
  return await toDTOs(userId, rows);
}

export async function getCall(userId: string, callId: string): Promise<CallDTO> {
  const rows = await db
    .select()
    .from(call)
    .where(and(eq(call.id, callId), involves(userId), reachable));
  if (!rows.length) throw fail(404, "call_not_found");
  return (await toDTOs(userId, rows))[0]!;
}

export interface CallPreview {
  id: string;
  host: PlayerCard;
  game: GameCard;
  message: string | null;
  slots: number | null;
  taken: number;
  status: CallRow["status"];
  expiresAt: string;
}

/** Aperçu public d'un lien partagé : ni la liste des joueurs, ni leurs réponses */
export async function getCallPreview(token: string, viewerId?: string): Promise<CallPreview> {
  const [row] = await db
    .select({ call, host: playerColumns, game })
    .from(call)
    .innerJoin(user, eq(user.id, call.hostId))
    .innerJoin(game, eq(game.id, call.gameId))
    .where(
      and(
        eq(call.shareToken, token),
        reachable,
        activeUser,
        viewerId ? notBlockedWith(viewerId, call.hostId) : undefined,
      ),
    );
  if (!row) throw fail(404, "call_not_found");
  const [count] = await db
    .select({ taken: sql<number>`count(*)::int` })
    .from(callRecipient)
    .where(
      and(
        eq(callRecipient.callId, row.call.id),
        inArray(callRecipient.response, ["joining", "soon"]),
      ),
    );
  return {
    id: row.call.id,
    host: toPlayerCard(row.host),
    game: toGameCard(row.game),
    message: row.call.message,
    slots: row.call.slots,
    taken: count?.taken ?? 0,
    status: effectiveStatus(row.call),
    expiresAt: row.call.expiresAt.toISOString(),
  };
}

type Answer = Exclude<CallResponse, "pending">;

/** Répond à un appel reçu (`callId`) ou ouvert par son lien (`token`). */
export async function respondToCall(
  userId: string,
  by: { callId: string } | { token: string },
  response: Answer,
): Promise<string> {
  const result = await db.transaction(async (tx) => {
    // Verrou : deux joueurs ne peuvent pas prendre ensemble la dernière place
    const [row] = await tx
      .select()
      .from(call)
      .where(
        and(
          "token" in by ? eq(call.shareToken, by.token) : eq(call.id, by.callId),
          communityOpen(call.communityId),
        ),
      )
      .for("update");
    if (!row || row.hostId === userId) throw fail(404, "call_not_found");
    const recipients = await tx
      .select()
      .from(callRecipient)
      .where(eq(callRecipient.callId, row.id));
    const mine = recipients.find((item) => item.userId === userId);
    if (!mine) {
      if (!("token" in by)) throw fail(404, "call_not_found");
      const [allowed] = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(eq(user.id, row.hostId), activeUser, notBlockedWith(userId, user.id)));
      if (!allowed) throw fail(404, "call_not_found");
    }
    if (effectiveStatus(row) !== "open") throw fail(409, "call_over");
    const taken = recipients.filter(
      (item) => item.userId !== userId && COMING.has(item.response),
    ).length;
    if (COMING.has(response) && row.slots !== null && taken >= row.slots) {
      throw fail(409, "call_full");
    }
    const values = { response, respondedAt: new Date() };
    await tx
      .insert(callRecipient)
      .values({ callId: row.id, userId, ...values })
      .onConflictDoUpdate({
        target: [callRecipient.callId, callRecipient.userId],
        set: values,
      });
    return {
      row,
      changed: mine?.response !== response,
      audience: recipients.map((item) => item.userId),
    };
  });

  const { row } = result;
  if (result.changed) {
    const target = await getGame({ id: row.gameId });
    await notify({
      userIds: [row.hostId],
      type: "call_response",
      actorId: userId,
      data: { callId: row.id, gameId: target.id, gameName: target.name, response },
    });
  }
  await publish([row.hostId, userId, ...result.audience], { type: "call", id: row.id });
  return row.id;
}

export async function closeCall(hostId: string, callId: string): Promise<void> {
  const [row] = await db
    .update(call)
    .set({ status: "closed" })
    .where(and(eq(call.id, callId), eq(call.hostId, hostId), eq(call.status, "open")))
    .returning();
  if (!row) throw fail(404, "call_not_found");
  const recipients = await db.select().from(callRecipient).where(eq(callRecipient.callId, callId));
  const target = await getGame({ id: row.gameId });
  await notify({
    userIds: recipients.filter((item) => COMING.has(item.response)).map((item) => item.userId),
    type: "call_closed",
    actorId: hostId,
    data: { callId, gameId: target.id, gameName: target.name },
  });
  await publish([hostId, ...recipients.map((item) => item.userId)], { type: "call", id: callId });
}

/** Tâche du worker, chaque minute */
export async function expireCalls(): Promise<void> {
  const rows = await db
    .update(call)
    .set({ status: "expired" })
    .where(and(eq(call.status, "open"), lte(call.expiresAt, new Date())))
    .returning({ id: call.id, hostId: call.hostId });
  for (const row of rows) {
    const recipients = await db
      .select({ userId: callRecipient.userId })
      .from(callRecipient)
      .where(eq(callRecipient.callId, row.id));
    await publish([row.hostId, ...recipients.map((item) => item.userId)], {
      type: "call",
      id: row.id,
    });
  }
}
