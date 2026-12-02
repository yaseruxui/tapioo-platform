import { randomInt } from "node:crypto";
import {
  CREATABLE_SURVEY_TYPES,
  maxAchievableScore,
  scoreResponse,
  structureChanges,
  surveyContentSchema,
  surveyTemplate,
  SURVEY_TYPES,
  toScoringQuestions,
  validateForLaunch,
  type SurveyContent,
} from "@tapioo/shared";
import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { results, shareLinks, surveys } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";

const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
export const newCode = (len = 7) => Array.from({ length: len }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join("");
export const newPubId = (prefix: string) => `${prefix}-${randomInt(100000, 1000000)}`;

const createBody = z.object({
  type: z.enum(SURVEY_TYPES, { error: "نوع الاستبيان غير صحيح" }),
  name: z.string().trim().min(2, { error: "اكتب اسم الاستبيان" }).max(120),
});

const updateBody = z.object({
  name: z.string().trim().min(2, { error: "اكتب اسم الاستبيان" }).max(120),
  content: surveyContentSchema,
  endDate: z.iso.datetime({ offset: true }).nullable().optional(),
  maxResults: z.number().int().min(1).max(1_000_000).nullable().optional(),
});

/** Employees get survey access through grants (phase 5); until then only the owner manages surveys. */
function ownerOnly(role: string) {
  if (role !== "owner") throw forbidden();
}

async function loadSurvey(db: Db, customerId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw notFound("الاستبيان");
  const [row] = await db.select().from(surveys).where(and(eq(surveys.id, id), eq(surveys.customerId, customerId)));
  if (!row) throw notFound("الاستبيان");
  return row;
}

async function insertWithUniquePubId<T>(fn: (pubId: string) => Promise<T>, prefix: string): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn(newPubId(prefix));
    } catch (e) {
      const code = (e as { code?: string; cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
      if (code !== "23505" || i >= 4) throw e;
    }
  }
}

function surveyView(s: typeof surveys.$inferSelect) {
  return {
    id: s.id,
    pubId: s.pubId,
    type: s.type,
    status: s.status,
    name: s.name,
    pinned: s.pinned,
    endDate: s.endDate,
    maxResults: s.maxResults,
    launchedAt: s.launchedAt,
    completedAt: s.completedAt,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

async function ensureShareLink(db: Db, surveyId: string) {
  const [existing] = await db.select().from(shareLinks).where(eq(shareLinks.surveyId, surveyId)).limit(1);
  if (existing) return existing;
  for (let i = 0; ; i++) {
    try {
      const [row] = await db.insert(shareLinks).values({ surveyId, code: newCode() }).returning();
      return row!;
    } catch (e) {
      if (i >= 4) throw e;
    }
  }
}

export const surveyRoutes = new Hono<AppEnv>()
  .use("/surveys", requireAuth)
  .use("/surveys/*", requireAuth)

  .get("/surveys", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const rows = await db
      .select({
        survey: surveys,
        // Qualify columns by hand: drizzle drops table names inside a raw subquery, which made every count 0.
        results: sql<number>`(select count(*)::int from ${results} r where r.survey_id = ${surveys}.id)`,
        avgScore: sql<number | null>`(select round(avg(r.score)::numeric, 2)::float from ${results} r where r.survey_id = ${surveys}.id)`,
      })
      .from(surveys)
      .where(eq(surveys.customerId, s.customer.id))
      .orderBy(desc(surveys.pinned), desc(surveys.updatedAt));
    const [month] = await db
      .select({ n: count(), avg: sql<number | null>`round(avg(${results.score})::numeric, 2)::float` })
      .from(results)
      .where(and(eq(results.customerId, s.customer.id), gte(results.submittedAt, monthStart)));
    return c.json({
      surveys: rows.map((r) => ({ ...surveyView(r.survey), results: r.results, avgScore: r.avgScore })),
      stats: { responsesThisMonth: month?.n ?? 0, avgScoreThisMonth: month?.avg ?? null },
    });
  })

  .post("/surveys", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const body = createBody.parse(await c.req.json());
    if (!CREATABLE_SURVEY_TYPES.includes(body.type)) {
      throw new HttpError(422, "validation_error", "type_unavailable", "هذا النوع سيتوفر قريبًا", "type");
    }
    const db = c.get("db");
    const content = surveyContentSchema.parse(surveyTemplate(body.type, body.name));
    const row = await insertWithUniquePubId(
      async (pubId) =>
        (await db
          .insert(surveys)
          .values({ pubId, customerId: s.customer.id, type: body.type, name: body.name, content, createdBy: s.user.id })
          .returning())[0]!,
      "SVR",
    );
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "survey.created", target: row.pubId });
    return c.json({ ...surveyView(row), content: row.content }, 201);
  })

  .get("/surveys/:id", async (c) => {
    const s = c.get("session")!;
    const row = await loadSurvey(c.get("db"), s.customer.id, c.req.param("id"));
    const [link] = await c.get("db").select().from(shareLinks).where(eq(shareLinks.surveyId, row.id)).limit(1);
    return c.json({ ...surveyView(row), content: row.content, shareCode: link?.code ?? null });
  })

  .put("/surveys/:id", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    if (row.status === "COMPLETE") {
      throw new HttpError(409, "conflict", "survey_complete", "الاستبيان مكتمل، أعد إطلاقه لتعديله");
    }
    const body = updateBody.parse(await c.req.json());
    if (row.status === "LAUNCHING") {
      const changed = structureChanges(row.content, body.content);
      if (changed.length) {
        throw new HttpError(
          409,
          "conflict",
          "structure_locked",
          "بعد الإطلاق لا يمكن إضافة أو حذف الأسئلة أو تغيير أنواعها وخياراتها ولغاتها. يمكنك تعديل النصوص والأوزان.",
        );
      }
    }
    const [updated] = await db
      .update(surveys)
      .set({
        name: body.name,
        content: body.content,
        ...(body.endDate !== undefined ? { endDate: body.endDate ? new Date(body.endDate) : null } : {}),
        ...(body.maxResults !== undefined ? { maxResults: body.maxResults } : {}),
        updatedAt: new Date(),
      })
      .where(eq(surveys.id, row.id))
      .returning();
    return c.json({ ...surveyView(updated!), content: updated!.content });
  })

  .delete("/surveys/:id", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    await db.delete(surveys).where(eq(surveys.id, row.id));
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "survey.deleted", target: row.pubId });
    return c.body(null, 204);
  })

  .post("/surveys/:id/validate", async (c) => {
    const s = c.get("session")!;
    const row = await loadSurvey(c.get("db"), s.customer.id, c.req.param("id"));
    return c.json({ issues: validateForLaunch(row.content), maxScore: maxAchievableScore(toScoringQuestions(row.content)) });
  })

  .post("/surveys/:id/launch", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    if (row.status === "LAUNCHING") throw new HttpError(409, "conflict", "already_launched", "الاستبيان منطلق بالفعل");
    const issues = validateForLaunch(row.content);
    if (issues.length) {
      throw new HttpError(422, "validation_error", "not_ready", issues[0]!.message, issues[0]!.path);
    }
    const action = row.status === "COMPLETE" ? "survey.relaunched" : "survey.launched";
    const [updated] = await db
      .update(surveys)
      .set({ status: "LAUNCHING", launchedAt: row.launchedAt ?? new Date(), completedAt: null, updatedAt: new Date() })
      .where(eq(surveys.id, row.id))
      .returning();
    const link = await ensureShareLink(db, row.id);
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action, target: row.pubId });
    return c.json({ ...surveyView(updated!), content: updated!.content, shareCode: link.code });
  })

  .post("/surveys/:id/complete", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    if (row.status !== "LAUNCHING") throw new HttpError(409, "conflict", "not_launched", "الاستبيان ليس منطلقًا");
    const [updated] = await db
      .update(surveys)
      .set({ status: "COMPLETE", completedAt: new Date(), updatedAt: new Date() })
      .where(eq(surveys.id, row.id))
      .returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "survey.completed", target: row.pubId });
    return c.json({ ...surveyView(updated!), content: updated!.content });
  })

  .post("/surveys/:id/duplicate", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    const name = `${row.name} (نسخة)`.slice(0, 120);
    const copy = await insertWithUniquePubId(
      async (pubId) =>
        (await db
          .insert(surveys)
          .values({ pubId, customerId: s.customer.id, type: row.type, name, content: row.content, createdBy: s.user.id })
          .returning())[0]!,
      "SVR",
    );
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "survey.duplicated", target: copy.pubId });
    return c.json(surveyView(copy), 201);
  })

  .patch("/surveys/:id/pin", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    const pinned = !row.pinned;
    // Only one pinned survey: it becomes the first screen after sign-in.
    if (pinned) await db.update(surveys).set({ pinned: false }).where(eq(surveys.customerId, s.customer.id));
    await db.update(surveys).set({ pinned }).where(eq(surveys.id, row.id));
    return c.json({ pinned });
  })

  .get("/surveys/:id/results", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const row = await loadSurvey(db, s.customer.id, c.req.param("id"));
    const list = await db
      .select({ id: results.id, pubId: results.pubId, score: results.score, language: results.language, source: results.source, submittedAt: results.submittedAt, viewed: results.viewed, answers: results.answers })
      .from(results)
      .where(eq(results.surveyId, row.id))
      .orderBy(desc(results.submittedAt))
      .limit(100);
    const [agg] = await db
      .select({ n: count(), avg: sql<number | null>`round(avg(${results.score})::numeric, 2)::float` })
      .from(results)
      .where(eq(results.surveyId, row.id));
    return c.json({ total: agg?.n ?? 0, avgScore: agg?.avg ?? null, results: list });
  });

/** Score a stored result again with the current content (used by tests and future re-scoring). */
export const rescore = (content: SurveyContent, answers: Record<string, unknown>) =>
  scoreResponse(toScoringQuestions(content), answers as never).score;
