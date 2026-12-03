import { canMoveComplaint, COMPLAINT_STATUSES, complaintMovePermission, type ComplaintStatus } from "@tapioo/shared";
import { and, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { complaintComments, complaintEvents, complaintThreads, notifications, results, surveys, users } from "../db/schema.js";
import { actorOf, allowedIds, requirePermission } from "../lib/access.js";
import { alertOnComplaint } from "../lib/alerts.js";
import type { AppEnv } from "../lib/env.js";
import { HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";
import { newPubId } from "./surveys.js";

const uuid = z.uuid();

/** In-app notifications to several users at once (never to the actor themself). */
export async function notify(db: Db, userIds: (string | null | undefined)[], type: string, payload: Record<string, string | number | null>, except?: string) {
  const ids = [...new Set(userIds.filter((x): x is string => !!x && x !== except))];
  if (ids.length) await db.insert(notifications).values(ids.map((userId) => ({ userId, type, payload })));
}

const ownersOf = async (db: Db, customerId: string) =>
  (await db.select({ id: users.id }).from(users).where(and(eq(users.customerId, customerId), eq(users.role, "owner")))).map((u) => u.id);

/**
 * Opens a complaint for a result (manually, or automatically from a low score).
 * A result has at most one complaint: opening again returns the existing one.
 */
export async function openComplaint(db: Db, r: { id: string; surveyId: string; customerId: string; score: number | null; pubId: string }, openedBy: string | null) {
  const [existing] = await db.select().from(complaintThreads).where(eq(complaintThreads.resultId, r.id));
  if (existing) return { thread: existing, created: false };
  for (let i = 0; ; i++) {
    try {
      const [thread] = await db
        .insert(complaintThreads)
        .values({ pubId: newPubId("CMP"), customerId: r.customerId, surveyId: r.surveyId, resultId: r.id, openedBy })
        .returning();
      await db.insert(complaintEvents).values({ threadId: thread!.id, userId: openedBy, type: "opened", toValue: "open" });
      const [s] = await db.select({ name: surveys.name }).from(surveys).where(eq(surveys.id, r.surveyId));
      await alertOnComplaint(db, "complaint.new", thread!);
      await notify(db, await ownersOf(db, r.customerId), "complaint.opened", { threadId: thread!.id, pubId: thread!.pubId, survey: s?.name ?? "", score: r.score, auto: openedBy ? 0 : 1 }, openedBy ?? undefined);
      return { thread: thread!, created: true };
    } catch (e) {
      const code = (e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
      if (code !== "23505" || i >= 4) throw e;
      // Lost a race on the same result: return the winner.
      const [again] = await db.select().from(complaintThreads).where(eq(complaintThreads.resultId, r.id));
      if (again) return { thread: again, created: false };
    }
  }
}

export async function loadThread(c: Context<AppEnv>, id: string) {
  const s = c.get("session")!;
  if (!uuid.safeParse(id).success) throw notFound("الشكوى");
  const db = c.get("db");
  const [t] = await db
    .select()
    .from(complaintThreads)
    .where(and(eq(complaintThreads.id, id), eq(complaintThreads.customerId, s.customer.id)));
  if (!t) throw notFound("الشكوى");
  const actor = await actorOf(db, s);
  return { s, db, t, actor };
}

const userName = (rows: { id: string; name: string }[], id: string | null) => (id ? (rows.find((u) => u.id === id)?.name ?? null) : null);

export const complaintRoutes = new Hono<AppEnv>()
  .use("/complaints", requireAuth)
  .use("/complaints/*", requireAuth)
  .use("/notifications", requireAuth)
  .use("/notifications/*", requireAuth)

  /** Board: every complaint the user may see, newest first, with its result score. */
  .get("/complaints", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const actor = await actorOf(db, s);
    const allowed = allowedIds(actor, "complaint.view", "complaintSurvey");
    const surveyId = c.req.query("surveyId");
    const where = [eq(complaintThreads.customerId, s.customer.id)];
    if (surveyId && uuid.safeParse(surveyId).success) where.push(eq(complaintThreads.surveyId, surveyId));
    if (allowed !== "ALL") {
      if (allowed.size === 0) return c.json({ complaints: [], members: [] });
      where.push(inArray(complaintThreads.surveyId, [...allowed]));
    }
    const rows = await db
      .select({
        t: complaintThreads,
        survey: surveys.name,
        score: results.score,
        resultPubId: results.pubId,
        submittedAt: results.submittedAt,
        comments: sql<number>`(select count(*)::int from ${complaintComments} cc where cc.thread_id = ${complaintThreads}.id)`,
      })
      .from(complaintThreads)
      .innerJoin(surveys, eq(surveys.id, complaintThreads.surveyId))
      .innerJoin(results, eq(results.id, complaintThreads.resultId))
      .where(and(...where))
      .orderBy(desc(complaintThreads.updatedAt))
      .limit(500);
    const members = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.customerId, s.customer.id));
    return c.json({
      complaints: rows.map((r) => ({
        id: r.t.id,
        pubId: r.t.pubId,
        status: r.t.status,
        surveyId: r.t.surveyId,
        survey: r.survey,
        resultId: r.t.resultId,
        resultPubId: r.resultPubId,
        score: r.score,
        submittedAt: r.submittedAt,
        assignee: r.t.assigneeId ? { id: r.t.assigneeId, name: userName(members, r.t.assigneeId) } : null,
        auto: r.t.openedBy === null,
        comments: r.comments,
        createdAt: r.t.createdAt,
        updatedAt: r.t.updatedAt,
      })),
      members,
    });
  })

  .post("/complaints/by-result/:rid/open", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const rid = c.req.param("rid");
    if (!uuid.safeParse(rid).success) throw notFound("الرد");
    const [r] = await db.select().from(results).where(and(eq(results.id, rid), eq(results.customerId, s.customer.id)));
    if (!r) throw notFound("الرد");
    requirePermission(await actorOf(db, s), "complaint.open", "complaintSurvey", r.surveyId);
    const { thread, created } = await openComplaint(db, r, s.user.id);
    return c.json({ id: thread.id, pubId: thread.pubId, status: thread.status }, created ? 201 : 200);
  })

  .get("/complaints/by-result/:rid", async (c) => {
    const s = c.get("session")!;
    const rid = c.req.param("rid");
    if (!uuid.safeParse(rid).success) throw notFound("الرد");
    const [t] = await c
      .get("db")
      .select({ id: complaintThreads.id, pubId: complaintThreads.pubId, status: complaintThreads.status })
      .from(complaintThreads)
      .where(and(eq(complaintThreads.resultId, rid), eq(complaintThreads.customerId, s.customer.id)));
    return c.json({ complaint: t ?? null });
  })

  .get("/complaints/:id", async (c) => {
    const { s, db, t, actor } = await loadThread(c, c.req.param("id"));
    requirePermission(actor, "complaint.view", "complaintSurvey", t.surveyId);
    const [survey] = await db.select({ name: surveys.name, content: surveys.content }).from(surveys).where(eq(surveys.id, t.surveyId));
    const [result] = await db.select().from(results).where(eq(results.id, t.resultId));
    const members = await db.select({ id: users.id, name: users.name }).from(users).where(eq(users.customerId, s.customer.id));
    const comments = await db.select().from(complaintComments).where(eq(complaintComments.threadId, t.id)).orderBy(complaintComments.createdAt);
    const events = await db.select().from(complaintEvents).where(eq(complaintEvents.threadId, t.id)).orderBy(complaintEvents.createdAt);
    const revealPersonal = actor.role === "owner" || actor.grants.some((g) => g.resourceType === "survey" && (g.resourceId === "ALL" || g.resourceId === t.surveyId) && g.permissions.includes("survey.results.revealPersonalData"));
    const personal = new Set(survey!.content.sections.flatMap((x) => x.questions).filter((q) => q.type === "PERSONAL_DATA").map((q) => q.id));
    const answers = Object.fromEntries(
      Object.entries(result!.answers).map(([k, v]) => (!revealPersonal && personal.has(k) && v && typeof v === "object" ? [k, Object.fromEntries(Object.entries(v).map(([f, x]) => [f, String(x).trim() ? "•••" : ""]))] : [k, v])),
    );
    return c.json({
      id: t.id,
      pubId: t.pubId,
      status: t.status,
      surveyId: t.surveyId,
      survey: survey!.name,
      content: survey!.content,
      result: { id: result!.id, pubId: result!.pubId, score: result!.score, submittedAt: result!.submittedAt, source: result!.source, answers },
      assignee: t.assigneeId ? { id: t.assigneeId, name: userName(members, t.assigneeId) } : null,
      auto: t.openedBy === null,
      createdAt: t.createdAt,
      members,
      comments: comments.map((x) => ({ id: x.id, body: x.body, mentions: x.mentions, createdAt: x.createdAt, editedAt: x.editedAt, user: x.userId ? { id: x.userId, name: userName(members, x.userId) } : null, mine: x.userId === s.user.id })),
      events: events.map((e) => ({ id: e.id, type: e.type, from: e.fromValue, to: e.toValue, createdAt: e.createdAt, user: e.userId ? { id: e.userId, name: userName(members, e.userId) } : null })),
    });
  })

  .patch("/complaints/:id/transition", async (c) => {
    const { s, db, t, actor } = await loadThread(c, c.req.param("id"));
    const { to } = z.object({ to: z.enum(COMPLAINT_STATUSES, { error: "حالة غير صحيحة" }) }).parse(await c.req.json());
    const from = t.status as ComplaintStatus;
    if (from === to) return c.json({ status: to });
    if (!canMoveComplaint(from, to)) throw new HttpError(409, "conflict", "invalid_transition", "لا يمكن نقل الشكوى إلى هذه الحالة مباشرة");
    requirePermission(actor, complaintMovePermission(from, to), "complaintSurvey", t.surveyId);
    const now = new Date();
    await db
      .update(complaintThreads)
      .set({
        status: to,
        updatedAt: now,
        resolvedAt: to === "resolved" ? now : to === "open" ? null : t.resolvedAt,
        closedAt: to === "closed" ? now : to === "open" ? null : t.closedAt,
      })
      .where(eq(complaintThreads.id, t.id));
    await db.insert(complaintEvents).values({ threadId: t.id, userId: s.user.id, type: "status", fromValue: from, toValue: to });
    await notify(db, [t.assigneeId, ...(await ownersOf(db, s.customer.id))], "complaint.status", { threadId: t.id, pubId: t.pubId, to }, s.user.id);
    if (to === "closed") await alertOnComplaint(db, "complaint.closed", t);
    return c.json({ status: to });
  })

  .patch("/complaints/:id/assign", async (c) => {
    const { s, db, t, actor } = await loadThread(c, c.req.param("id"));
    requirePermission(actor, "complaint.status.update", "complaintSurvey", t.surveyId);
    const { userId } = z.object({ userId: z.uuid().nullable() }).parse(await c.req.json());
    if (userId) {
      const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.customerId, s.customer.id)));
      if (!u) throw new HttpError(422, "validation_error", "invalid_input", "الموظف غير موجود", "userId");
    }
    await db.update(complaintThreads).set({ assigneeId: userId, updatedAt: new Date() }).where(eq(complaintThreads.id, t.id));
    await db.insert(complaintEvents).values({ threadId: t.id, userId: s.user.id, type: "assigned", fromValue: t.assigneeId, toValue: userId });
    await notify(db, [userId], "complaint.assigned", { threadId: t.id, pubId: t.pubId, by: s.user.name }, s.user.id);
    return c.json({ assigneeId: userId });
  })

  .post("/complaints/:id/comments", async (c) => {
    const { s, db, t, actor } = await loadThread(c, c.req.param("id"));
    requirePermission(actor, "complaint.comment.text", "complaintSurvey", t.surveyId);
    const body = z
      .object({
        body: z.string().trim().min(1, { error: "اكتب التعليق" }).max(4000, { error: "التعليق طويل جدًا" }),
        mentions: z.array(z.uuid()).max(20).default([]),
      })
      .parse(await c.req.json());
    // Only colleagues in the same organization can be mentioned.
    const valid = body.mentions.length
      ? (await db.select({ id: users.id }).from(users).where(and(eq(users.customerId, s.customer.id), inArray(users.id, body.mentions)))).map((u) => u.id)
      : [];
    const [row] = await db.insert(complaintComments).values({ threadId: t.id, userId: s.user.id, body: body.body, mentions: valid }).returning();
    await db.update(complaintThreads).set({ updatedAt: new Date() }).where(eq(complaintThreads.id, t.id));
    await db.insert(complaintEvents).values({ threadId: t.id, userId: s.user.id, type: "comment" });
    await notify(db, valid, "complaint.mention", { threadId: t.id, pubId: t.pubId, by: s.user.name }, s.user.id);
    return c.json({ id: row!.id }, 201);
  })

  .delete("/complaints/:id/comments/:cid", async (c) => {
    const { s, db, t } = await loadThread(c, c.req.param("id"));
    const cid = c.req.param("cid");
    if (!uuid.safeParse(cid).success) throw notFound("التعليق");
    const [row] = await db.select().from(complaintComments).where(and(eq(complaintComments.id, cid), eq(complaintComments.threadId, t.id)));
    if (!row) throw notFound("التعليق");
    if (row.userId !== s.user.id && s.user.role !== "owner") throw new HttpError(403, "permission_error", "forbidden", "يمكنك حذف تعليقاتك فقط");
    await db.delete(complaintComments).where(eq(complaintComments.id, cid));
    return c.body(null, 204);
  })

  // ---------- notifications ----------
  .get("/notifications", async (c) => {
    const s = c.get("session")!;
    const filter = c.req.query("filter");
    const where = [eq(notifications.userId, s.user.id)];
    if (filter === "unread") where.push(isNull(notifications.readAt));
    if (filter === "read") where.push(sql`${notifications.readAt} is not null`);
    const rows = await c.get("db").select().from(notifications).where(and(...where)).orderBy(desc(notifications.createdAt)).limit(100);
    return c.json({ notifications: rows.map((n) => ({ id: n.id, type: n.type, payload: n.payload, read: !!n.readAt, createdAt: n.createdAt })) });
  })
  .get("/notifications/unread-count", async (c) => {
    const s = c.get("session")!;
    const [r] = await c.get("db").select({ n: count() }).from(notifications).where(and(eq(notifications.userId, s.user.id), isNull(notifications.readAt)));
    return c.json({ count: r?.n ?? 0 });
  })
  .patch("/notifications/:nid/read", async (c) => {
    const s = c.get("session")!;
    const nid = c.req.param("nid");
    if (!uuid.safeParse(nid).success) throw notFound("الإشعار");
    await c.get("db").update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.id, nid), eq(notifications.userId, s.user.id)));
    return c.json({ ok: true });
  })
  .post("/notifications/mark-all-read", async (c) => {
    const s = c.get("session")!;
    await c.get("db").update(notifications).set({ readAt: new Date() }).where(and(eq(notifications.userId, s.user.id), isNull(notifications.readAt)));
    return c.json({ ok: true });
  });
