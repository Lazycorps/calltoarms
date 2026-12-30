import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, isNull, ne, notExists, sql } from "drizzle-orm";
import type { ReportDTO } from "../../../shared/types/api";
import type { ReportReason, ReportSubject } from "../../../shared/utils/validation";
import {
  auditLog,
  community,
  communityMember,
  message,
  notification,
  report,
  user,
} from "../../database/schema";
import { db } from "../drizzle";
import { fail } from "../errors";
import { publish } from "../realtime";
import { findMessage, removeMessage } from "./chatService";
import { notify } from "./notificationService";
import { findCommunity, toPlayerCard } from "./visibilityService";

/** Ce qui est signalé, seulement si le joueur y a accès, avec une copie du texte */
async function resolveSubject(reporterId: string, subject: ReportSubject) {
  if (subject.kind === "user") {
    const [target] = await db
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, subject.targetUserId));
    if (!target) throw fail(404, "player_not_found");
    return {
      values: { kind: "user" as const, targetUserId: target.id },
      own: target.id === reporterId,
      same: and(eq(report.kind, "user"), eq(report.targetUserId, target.id)),
    };
  }
  if (subject.kind === "message") {
    const { row, channel } = await findMessage(reporterId, subject.messageId);
    return {
      values: {
        kind: "message" as const,
        targetUserId: row.authorId,
        messageId: row.id,
        communityId: channel.communityId,
        excerpt: row.content,
      },
      own: row.authorId === reporterId,
      same: eq(report.messageId, row.id),
    };
  }
  const { community: row, member } = await findCommunity(reporterId, subject.community);
  return {
    values: {
      kind: "community" as const,
      communityId: row.id,
      excerpt: [row.name, row.description].filter(Boolean).join("\n"),
    },
    own: member?.role === "owner",
    same: and(eq(report.kind, "community"), eq(report.communityId, row.id)),
  };
}

export async function createReport(
  reporterId: string,
  input: { subject: ReportSubject; reason: ReportReason; details: string | null },
): Promise<void> {
  const { values, own, same } = await resolveSubject(reporterId, input.subject);
  if (own) throw fail(400, "self_report");
  const [open] = await db
    .select({ id: report.id })
    .from(report)
    .where(and(eq(report.reporterId, reporterId), eq(report.status, "open"), same));
  if (open) return;
  await db
    .insert(report)
    .values({ reporterId, reason: input.reason, details: input.details, ...values });
  await alertAdmins(reporterId);
}

/** Une seule alerte à la fois : pas de nouvelle tant que la précédente n'est pas lue */
async function alertAdmins(reporterId: string): Promise<void> {
  const waiting = db
    .select({ id: notification.id })
    .from(notification)
    .where(
      and(
        eq(notification.userId, user.id),
        eq(notification.type, "report_received"),
        isNull(notification.readAt),
      ),
    );
  const admins = await db
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.role, "admin"), ne(user.id, reporterId), notExists(waiting)));
  await notify({ userIds: admins.map((row) => row.id), type: "report_received" });
}

export async function listReports(): Promise<ReportDTO[]> {
  const reporter = alias(user, "reporter");
  const rows = await db
    .select({
      report,
      target: user,
      reporter,
      message: { id: message.id, deletedAt: message.deletedAt },
      community: { id: community.id, name: community.name, suspendedAt: community.suspendedAt },
    })
    .from(report)
    .leftJoin(user, eq(user.id, report.targetUserId))
    .leftJoin(message, eq(message.id, report.messageId))
    .leftJoin(community, eq(community.id, report.communityId))
    .leftJoin(reporter, eq(reporter.id, report.reporterId))
    .orderBy(sql`${report.status} = 'open' desc`, desc(report.createdAt))
    .limit(100);
  return rows.map((row) => ({
    id: row.report.id,
    kind: row.report.kind,
    reason: row.report.reason,
    details: row.report.details,
    excerpt: row.report.excerpt,
    status: row.report.status,
    createdAt: row.report.createdAt.toISOString(),
    target: row.target && {
      ...toPlayerCard(row.target),
      suspended: row.target.suspendedAt !== null,
    },
    // Un message supprimé n'est plus à retirer
    messageId: row.message?.deletedAt === null ? row.message.id : null,
    community: row.community && {
      id: row.community.id,
      name: row.community.name,
      suspended: row.community.suspendedAt !== null,
    },
    reporter: row.reporter && toPlayerCard(row.reporter),
  }));
}

const audit = async (actorId: string, action: string, target: string) =>
  await db.insert(auditLog).values({ actorId, action, target });

export async function handleReport(
  adminId: string,
  reportId: string,
  status: "resolved" | "dismissed",
): Promise<void> {
  const rows = await db
    .update(report)
    .set({ status, handledBy: adminId, handledAt: new Date() })
    .where(eq(report.id, reportId))
    .returning({ id: report.id });
  if (!rows.length) throw fail(404, "not_found");
  await audit(adminId, `report.${status}`, reportId);
}

/** Suspendre coupe aussitôt les sessions ouvertes et rend le joueur invisible */
export async function setSuspended(
  adminId: string,
  userId: string,
  suspended: boolean,
): Promise<void> {
  const rows = await db
    .update(user)
    .set({
      suspendedAt: suspended ? new Date() : null,
      sessionEpoch: sql`${user.sessionEpoch} + 1`,
    })
    .where(and(eq(user.id, userId), eq(user.role, "user")))
    .returning({ id: user.id });
  if (!rows.length) throw fail(404, "player_not_found");
  await audit(adminId, suspended ? "user.suspend" : "user.restore", userId);
}

/** Une communauté suspendue devient introuvable, avec son chat, ses appels et ses sessions */
export async function setCommunitySuspended(
  adminId: string,
  communityId: string,
  suspended: boolean,
): Promise<void> {
  const rows = await db
    .update(community)
    .set({ suspendedAt: suspended ? new Date() : null })
    .where(eq(community.id, communityId))
    .returning({ id: community.id });
  if (!rows.length) throw fail(404, "community_not_found");
  await audit(adminId, suspended ? "community.suspend" : "community.restore", communityId);
  const members = await db
    .select({ userId: communityMember.userId })
    .from(communityMember)
    .where(eq(communityMember.communityId, communityId));
  const ids = members.map((member) => member.userId);
  await publish(ids, { type: "community", id: communityId });
  await publish(ids, { type: "call" });
  await publish(ids, { type: "session" });
}

/** Retire un message signalé, sans être membre de sa communauté */
export async function removeReportedMessage(adminId: string, messageId: number): Promise<void> {
  // Un administrateur ne lit pas les discussions : seul un message signalé est à sa portée
  const [reported] = await db
    .select({ communityId: report.communityId })
    .from(report)
    .where(eq(report.messageId, messageId))
    .limit(1);
  if (!reported?.communityId) throw fail(404, "message_not_found");
  await removeMessage(messageId, reported.communityId);
  await audit(adminId, "message.delete", String(messageId));
}
