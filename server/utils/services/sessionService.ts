import { and, desc, eq, gt, inArray, isNull, lte, ne, or, sql } from "drizzle-orm";
import type { NotificationData, SessionDTO, Vote } from "../../../shared/types/api";
import {
  game,
  session,
  sessionParticipant,
  sessionSlot,
  sessionVote,
  user,
} from "../../database/schema";
import { baseUrl } from "../config";
import { type Tx, db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";
import { getGame } from "./gameService";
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

type SessionRow = typeof session.$inferSelect;
export const REMINDER_MINUTES = 30;

export interface CreateSessionInput {
  gameId: number;
  title: string | null;
  description: string | null;
  durationMinutes: number;
  maxPlayers: number | null;
  /** Une seule date : session confirmée d'emblée ; plusieurs : sondage */
  slots: Date[];
  inviteeIds: string[];
  /** Session de groupe : tous les membres de la communauté sont invités */
  community?: string | null;
}

export async function createSession(hostId: string, input: CreateSessionInput): Promise<string> {
  const target = await getGame({ id: input.gameId });
  const slots = [...new Map(input.slots.map((date) => [date.getTime(), date])).values()].sort(
    (a, b) => a.getTime() - b.getTime(),
  );
  if (!slots.length || slots[0]!.getTime() <= Date.now()) throw fail(400, "slot_in_past");
  const wanted = new Set(input.inviteeIds);
  let invitees = (await getFriendIds(hostId)).filter((id) => wanted.has(id));
  const confirmed = slots.length === 1;
  const title = input.title || target.name;

  const { sessionId, group } = await db.transaction(async (tx) => {
    const group = input.community ? await lockCommunityAudience(tx, hostId, input.community) : null;
    if (group) invitees = [...new Set([...invitees, ...group.members])];
    const [row] = await tx
      .insert(session)
      .values({
        hostId,
        gameId: target.id,
        communityId: group?.id,
        title,
        description: input.description,
        durationMinutes: input.durationMinutes,
        maxPlayers: input.maxPlayers,
        status: confirmed ? "confirmed" : "polling",
        startsAt: confirmed ? slots[0] : null,
      })
      .returning({ id: session.id });
    const id = row!.id;
    const created = await tx
      .insert(sessionSlot)
      .values(slots.map((startsAt) => ({ sessionId: id, startsAt })))
      .returning({ id: sessionSlot.id });
    await tx
      .insert(sessionParticipant)
      .values([
        { sessionId: id, userId: hostId, status: "going" as const },
        ...invitees.map((userId) => ({ sessionId: id, userId })),
      ]);
    // L'hôte est disponible aux dates qu'il propose
    await tx
      .insert(sessionVote)
      .values(created.map((slot) => ({ slotId: slot.id, userId: hostId, vote: "yes" as const })));
    return { sessionId: id, group };
  });

  await notify({
    userIds: invitees,
    type: "session_invite",
    actorId: hostId,
    communityId: group?.id,
    data: {
      sessionId,
      gameId: target.id,
      gameName: target.name,
      title,
      startsAt: confirmed ? slots[0]!.toISOString() : undefined,
      community: group?.name,
    },
  });
  await publish([hostId, ...invitees], { type: "session", id: sessionId });
  return sessionId;
}

const participates = (userId: string) =>
  and(
    sql`exists (select 1 from ${sessionParticipant} where ${sessionParticipant.sessionId} = ${session.id} and ${sessionParticipant.userId} = ${userId})`,
    // Un blocage avec l'hôte retire l'accès à la session
    notBlockedWith(userId, session.hostId),
    communityOpen(session.communityId),
    sql`exists (select 1 from ${user} where ${user.id} = ${session.hostId} and ${user.suspendedAt} is null)`,
  );

async function toDTOs(viewerId: string, rows: SessionRow[]): Promise<SessionDTO[]> {
  if (!rows.length) return [];
  const ids = rows.map((row) => row.id);
  const [hosts, games, participants, slots, links] = await Promise.all([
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
      .select({ participant: sessionParticipant, player: playerColumns })
      .from(sessionParticipant)
      .innerJoin(user, eq(user.id, sessionParticipant.userId))
      .where(
        and(
          inArray(sessionParticipant.sessionId, ids),
          activeUser,
          notBlockedWith(viewerId, user.id),
        ),
      ),
    db
      .select()
      .from(sessionSlot)
      .where(inArray(sessionSlot.sessionId, ids))
      .orderBy(sessionSlot.startsAt),
    getCommunityLinks(
      viewerId,
      rows.map((row) => row.communityId),
    ),
  ]);
  const votes = slots.length
    ? await db
        .select()
        .from(sessionVote)
        .where(
          inArray(
            sessionVote.slotId,
            slots.map((slot) => slot.id),
          ),
        )
    : [];
  return rows.map((row) => {
    const people = participants.filter((item) => item.participant.sessionId === row.id);
    return {
      id: row.id,
      community: links.get(row.communityId) ?? null,
      title: row.title,
      description: row.description,
      host: toPlayerCard(hosts.find((host) => host.id === row.hostId)!),
      game: toGameCard(games.find((item) => item.id === row.gameId)!),
      durationMinutes: row.durationMinutes,
      maxPlayers: row.maxPlayers,
      status: row.status,
      startsAt: row.startsAt?.toISOString() ?? null,
      isHost: row.hostId === viewerId,
      myStatus: people.find((item) => item.player.id === viewerId)?.participant.status ?? "invited",
      // Dans un groupe, la liste ne garde que ceux qui ont répondu
      participants: people
        .filter((item) => !row.communityId || item.participant.status !== "invited")
        .map((item) => ({ ...toPlayerCard(item.player), status: item.participant.status })),
      slots: slots
        .filter((slot) => slot.sessionId === row.id)
        .map((slot) => {
          const cast = votes.filter((vote) => vote.slotId === slot.id);
          const count = (value: Vote) => cast.filter((vote) => vote.vote === value).length;
          return {
            id: slot.id,
            startsAt: slot.startsAt.toISOString(),
            myVote: cast.find((vote) => vote.userId === viewerId)?.vote ?? null,
            votes: { yes: count("yes"), maybe: count("maybe"), no: count("no") },
          };
        }),
      createdAt: row.createdAt.toISOString(),
    };
  });
}

/** Sessions à venir ou en cours, puis sondages ouverts */
export async function listSessions(userId: string): Promise<SessionDTO[]> {
  const rows = await db
    .select()
    .from(session)
    .where(
      and(
        participates(userId),
        ne(session.status, "cancelled"),
        or(
          sql`${session.startsAt} + make_interval(mins => ${session.durationMinutes}) > now()`,
          and(
            eq(session.status, "polling"),
            sql`exists (select 1 from ${sessionSlot} where ${sessionSlot.sessionId} = ${session.id} and ${sessionSlot.startsAt} > now())`,
          ),
        ),
      ),
    )
    .orderBy(sql`${session.startsAt} asc nulls last`, desc(session.createdAt))
    .limit(50);
  return await toDTOs(userId, rows);
}

export async function getPlannedSession(userId: string, sessionId: string): Promise<SessionDTO> {
  const rows = await db
    .select()
    .from(session)
    .where(and(eq(session.id, sessionId), participates(userId)));
  if (!rows.length) throw fail(404, "session_not_found");
  return (await toDTOs(userId, rows))[0]!;
}

/** Verrouille la session et vérifie l'accès du joueur */
async function lockSession(tx: Tx, userId: string, sessionId: string, host = false) {
  const [row] = await tx
    .select()
    .from(session)
    .where(
      and(
        eq(session.id, sessionId),
        participates(userId),
        host ? eq(session.hostId, userId) : undefined,
      ),
    )
    .for("update");
  if (!row) throw fail(404, "session_not_found");
  return row;
}

async function participantIds(sessionId: string, statuses?: ("invited" | "going" | "declined")[]) {
  const rows = await db
    .select({ userId: sessionParticipant.userId })
    .from(sessionParticipant)
    .where(
      and(
        eq(sessionParticipant.sessionId, sessionId),
        statuses ? inArray(sessionParticipant.status, statuses) : undefined,
      ),
    );
  return rows.map((row) => row.userId);
}

/** Ceux qui viennent sont toujours prévenus ; les autres, selon leur réglage pour la communauté */
async function notifyParticipants(
  row: SessionRow,
  type: "session_confirmed" | "session_cancelled",
  data: NotificationData = {},
): Promise<void> {
  const common = {
    type,
    actorId: row.hostId,
    data: { sessionId: row.id, title: row.title, ...data },
  };
  await notify({ ...common, userIds: await participantIds(row.id, ["going"]) });
  await notify({
    ...common,
    userIds: await participantIds(row.id, ["invited"]),
    communityId: row.communityId,
  });
}

const refresh = async (sessionId: string) =>
  await publish(await participantIds(sessionId), { type: "session", id: sessionId });

export async function voteForSlots(
  userId: string,
  sessionId: string,
  votes: { slotId: string; vote: Vote }[],
): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await lockSession(tx, userId, sessionId);
    if (row.status !== "polling") throw fail(409, "poll_closed");
    const slots = await tx
      .select({ id: sessionSlot.id })
      .from(sessionSlot)
      .where(eq(sessionSlot.sessionId, sessionId));
    const valid = new Set(slots.map((slot) => slot.id));
    for (const { slotId, vote } of votes) {
      if (!valid.has(slotId)) throw fail(400, "invalid_input");
      await tx
        .insert(sessionVote)
        .values({ slotId, userId, vote })
        .onConflictDoUpdate({ target: [sessionVote.slotId, sessionVote.userId], set: { vote } });
    }
  });
  await refresh(sessionId);
}

/** Retient une date ; les « oui » sont inscrits, dans la limite des places */
export async function confirmSlot(
  hostId: string,
  sessionId: string,
  slotId: string,
): Promise<void> {
  const row = await db.transaction(async (tx) => {
    const current = await lockSession(tx, hostId, sessionId, true);
    if (current.status !== "polling") throw fail(409, "poll_closed");
    const [slot] = await tx
      .select()
      .from(sessionSlot)
      .where(and(eq(sessionSlot.id, slotId), eq(sessionSlot.sessionId, sessionId)));
    if (!slot) throw fail(404, "not_found");
    if (slot.startsAt.getTime() <= Date.now()) throw fail(409, "slot_in_past");
    await tx
      .update(session)
      .set({ status: "confirmed", startsAt: slot.startsAt, updatedAt: new Date() })
      .where(eq(session.id, sessionId));
    const voters = await tx
      .select({ userId: sessionVote.userId })
      .from(sessionVote)
      .where(
        and(
          eq(sessionVote.slotId, slotId),
          eq(sessionVote.vote, "yes"),
          ne(sessionVote.userId, hostId),
        ),
      );
    const going = voters
      .map((voter) => voter.userId)
      .slice(0, current.maxPlayers === null ? undefined : current.maxPlayers - 1);
    if (going.length) {
      await tx
        .update(sessionParticipant)
        .set({ status: "going" })
        .where(
          and(
            eq(sessionParticipant.sessionId, sessionId),
            inArray(sessionParticipant.userId, going),
          ),
        );
    }
    return { ...current, startsAt: slot.startsAt };
  });
  await notifyParticipants(row, "session_confirmed", { startsAt: row.startsAt.toISOString() });
  await refresh(sessionId);
}

export async function answerSession(
  userId: string,
  sessionId: string,
  status: "going" | "declined",
): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await lockSession(tx, userId, sessionId);
    if (row.hostId === userId) throw fail(400, "host_cannot_leave");
    if (row.status === "cancelled") throw fail(409, "session_cancelled");
    if (status === "going" && row.maxPlayers !== null) {
      const going = await tx
        .select({ userId: sessionParticipant.userId })
        .from(sessionParticipant)
        .where(
          and(
            eq(sessionParticipant.sessionId, sessionId),
            eq(sessionParticipant.status, "going"),
            ne(sessionParticipant.userId, userId),
          ),
        );
      if (going.length >= row.maxPlayers) throw fail(409, "session_full");
    }
    await tx
      .update(sessionParticipant)
      .set({ status })
      .where(
        and(eq(sessionParticipant.sessionId, sessionId), eq(sessionParticipant.userId, userId)),
      );
  });
  await refresh(sessionId);
}

export async function cancelSession(hostId: string, sessionId: string): Promise<void> {
  const row = await db.transaction(async (tx) => {
    const current = await lockSession(tx, hostId, sessionId, true);
    if (current.status === "cancelled") throw fail(409, "session_cancelled");
    await tx
      .update(session)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(eq(session.id, sessionId));
    return current;
  });
  await notifyParticipants(row, "session_cancelled");
  await refresh(sessionId);
}

/** Tâche du worker, chaque minute : rappel unique, 30 minutes avant */
export async function sendReminders(): Promise<void> {
  const now = new Date();
  const rows = await db
    .update(session)
    .set({ reminderSentAt: now })
    .where(
      and(
        eq(session.status, "confirmed"),
        isNull(session.reminderSentAt),
        communityOpen(session.communityId),
        gt(session.startsAt, now),
        lte(session.startsAt, new Date(now.getTime() + REMINDER_MINUTES * 60_000)),
      ),
    )
    .returning();
  for (const row of rows) {
    await notify({
      userIds: await participantIds(row.id, ["going"]),
      type: "session_reminder",
      data: { sessionId: row.id, title: row.title, startsAt: row.startsAt!.toISOString() },
    });
  }
}

const icsDate = (date: Date) => date.toISOString().replaceAll(/[-:]|\.\d{3}/g, "");
const icsText = (value: string) =>
  value
    .replaceAll("\\", "\\\\")
    .replaceAll(";", "\\;")
    .replaceAll(",", "\\,")
    .replaceAll(/\r?\n/g, "\\n");

/** Coupe les lignes à 75 octets, comme l'exige la norme iCalendar */
function foldLine(line: string): string {
  const parts: string[] = [];
  let current = "";
  for (const char of line) {
    if (Buffer.byteLength(current + char) > 73) {
      parts.push(current);
      current = "";
    }
    current += char;
  }
  return [...parts, current].join("\r\n ");
}

export function toIcs(dto: SessionDTO): string {
  if (!dto.startsAt) throw fail(409, "not_confirmed");
  const start = new Date(dto.startsAt);
  const url = `${baseUrl()}/sessions/${dto.id}`;
  return `${[
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Calltoarms//FR",
    "BEGIN:VEVENT",
    `UID:${dto.id}@calltoarms`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(new Date(start.getTime() + dto.durationMinutes * 60_000))}`,
    `SUMMARY:${icsText(dto.title === dto.game.name ? dto.title : `${dto.title} (${dto.game.name})`)}`,
    `DESCRIPTION:${icsText([dto.description, url].filter(Boolean).join("\n"))}`,
    `URL:${url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .map(foldLine)
    .join("\r\n")}\r\n`;
}
