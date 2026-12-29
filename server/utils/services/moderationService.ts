import { alias } from "drizzle-orm/pg-core";
import { and, desc, eq, sql } from "drizzle-orm";
import { auditLog, report, user } from "../../database/schema";
import { db } from "../drizzle";
import { fail } from "../errors";
import { toPlayerCard } from "./visibilityService";

export type ReportReason = (typeof report.$inferInsert)["reason"];

export async function createReport(
  reporterId: string,
  input: { targetUserId: string; reason: ReportReason; details: string | null },
): Promise<void> {
  if (input.targetUserId === reporterId) throw fail(400, "self_request");
  const [target] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, input.targetUserId));
  if (!target) throw fail(404, "player_not_found");
  const [open] = await db
    .select({ id: report.id })
    .from(report)
    .where(
      and(
        eq(report.reporterId, reporterId),
        eq(report.targetUserId, input.targetUserId),
        eq(report.status, "open"),
      ),
    );
  if (!open) await db.insert(report).values({ reporterId, ...input });
}

export async function listReports() {
  const reporter = alias(user, "reporter");
  const rows = await db
    .select({ report, target: user, reporter })
    .from(report)
    .innerJoin(user, eq(user.id, report.targetUserId))
    .leftJoin(reporter, eq(reporter.id, report.reporterId))
    .orderBy(sql`${report.status} = 'open' desc`, desc(report.createdAt))
    .limit(100);
  return rows.map((row) => ({
    id: row.report.id,
    reason: row.report.reason,
    details: row.report.details,
    status: row.report.status,
    createdAt: row.report.createdAt.toISOString(),
    target: { ...toPlayerCard(row.target), suspended: row.target.suspendedAt !== null },
    reporter: row.reporter ? toPlayerCard(row.reporter) : null,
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
