import { and, eq, gt, inArray, notInArray, or, sql } from "drizzle-orm";
import { call, callRecipient, session, sessionParticipant } from "../../database/schema";
import type { Tx } from "../drizzle";
import { notBlockedWith } from "./visibilityService";

/** Appels et sessions de groupe quand les membres d'une communauté changent */

/** Un nouveau membre reçoit les appels en cours et les sessions à venir du groupe */
export async function openToMember(tx: Tx, communityId: string, userId: string): Promise<void> {
  const calls = await tx
    .select({ id: call.id })
    .from(call)
    .where(
      and(
        eq(call.communityId, communityId),
        eq(call.status, "open"),
        gt(call.expiresAt, new Date()),
        notBlockedWith(userId, call.hostId),
      ),
    );
  if (calls.length) {
    await tx
      .insert(callRecipient)
      .values(calls.map(({ id }) => ({ callId: id, userId })))
      .onConflictDoNothing();
  }
  const sessions = await tx
    .select({ id: session.id })
    .from(session)
    .where(
      and(
        eq(session.communityId, communityId),
        or(
          eq(session.status, "polling"),
          and(eq(session.status, "confirmed"), gt(session.startsAt, new Date())),
        ),
        notBlockedWith(userId, session.hostId),
      ),
    );
  if (sessions.length) {
    await tx
      .insert(sessionParticipant)
      .values(sessions.map(({ id }) => ({ sessionId: id, userId })))
      .onConflictDoNothing();
  }
}

/**
 * Un membre part, ou toute la communauté disparaît (`userId` null). Ceux qui avaient accepté
 * gardent leur place ; les autres perdent l'accès. Ce que le partant organisait quitte le groupe.
 */
export async function closeToMember(
  tx: Tx,
  communityId: string,
  userId: string | null,
): Promise<void> {
  const calls = await tx
    .select({ id: call.id, hostId: call.hostId })
    .from(call)
    .where(eq(call.communityId, communityId));
  const sessions = await tx
    .select({ id: session.id, hostId: session.hostId })
    .from(session)
    .where(eq(session.communityId, communityId));
  const split = (rows: { id: string; hostId: string }[]) => ({
    all: rows.map((row) => row.id),
    orphans: rows.filter((row) => userId === null || row.hostId === userId).map((row) => row.id),
  });

  const played = split(calls);
  if (played.all.length) {
    const unanswered = notInArray(callRecipient.response, ["joining", "soon"]);
    if (userId)
      await tx
        .delete(callRecipient)
        .where(
          and(
            inArray(callRecipient.callId, played.all),
            eq(callRecipient.userId, userId),
            unanswered,
          ),
        );
    if (played.orphans.length) {
      await tx
        .delete(callRecipient)
        .where(and(inArray(callRecipient.callId, played.orphans), unanswered));
      await tx.update(call).set({ communityId: null }).where(inArray(call.id, played.orphans));
    }
  }
  const planned = split(sessions);
  if (planned.all.length) {
    const undecided = sql`${sessionParticipant.status} <> 'going'`;
    if (userId)
      await tx
        .delete(sessionParticipant)
        .where(
          and(
            inArray(sessionParticipant.sessionId, planned.all),
            eq(sessionParticipant.userId, userId),
            undecided,
          ),
        );
    if (planned.orphans.length) {
      await tx
        .delete(sessionParticipant)
        .where(and(inArray(sessionParticipant.sessionId, planned.orphans), undecided));
      await tx
        .update(session)
        .set({ communityId: null })
        .where(inArray(session.id, planned.orphans));
    }
  }
}
