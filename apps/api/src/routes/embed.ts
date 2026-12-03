import { requireFeature } from "../lib/plan.js";
import { inOrder } from "../lib/in-order.js";
import { randomBytes } from "node:crypto";
import { allQuestions, embedItems, embedSettingsSchema, type EmbedSettings, type SurveyContent } from "@tapioo/shared";
import { and, avg, count, desc, eq, isNotNull } from "drizzle-orm";
import { Hono } from "hono";
import { brandThemes, customers, embedWidgets, results, surveys } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { DEFAULT_BRAND_COLORS } from "./account.js";
import { requireAuth } from "./auth.js";
import { loadSurvey } from "./surveys.js";

const newToken = () => randomBytes(18).toString("base64url");

const settingsOf = (w: typeof embedWidgets.$inferSelect): EmbedSettings => ({
  textQuestionId: w.textQuestionId,
  nameQuestionId: w.nameQuestionId,
  minStars: w.minStars,
  minLength: w.minLength,
  maxItems: w.maxItems,
  showDate: w.showDate,
  active: w.active,
});

const view = (w: typeof embedWidgets.$inferSelect) => ({ token: w.token, ...settingsOf(w), updatedAt: w.updatedAt });

/** The questions a widget can draw from: a free-text answer, and optionally a name field. */
function checkQuestions(content: SurveyContent, s: EmbedSettings) {
  const qs = allQuestions(content);
  if (!qs.some((q) => q.id === s.textQuestionId && q.type === "TEXT"))
    throw new HttpError(422, "validation_error", "bad_text_question", "اختر سؤالًا نصيًا من الاستبيان", "textQuestionId");
  if (s.nameQuestionId && !qs.some((q) => q.id === s.nameQuestionId && q.type === "PERSONAL_DATA" && q.fields?.some((f) => f.type === "text")))
    throw new HttpError(422, "validation_error", "bad_name_question", "سؤال الاسم غير صحيح", "nameQuestionId");
}

/** Only the owner manages widgets: a widget publishes customers' words on another website. */
export const embedRoutes = new Hono<AppEnv>()
  .use("/surveys/:id/embed", requireAuth)
  .use("/surveys/:id/embed/*", requireAuth)

  .get("/surveys/:id/embed", async (c) => {
    const s = c.get("session")!;
    if (s.user.role !== "owner") throw forbidden();
    const survey = await loadSurvey(c.get("db"), s.customer.id, c.req.param("id"));
    const [w] = await c.get("db").select().from(embedWidgets).where(eq(embedWidgets.surveyId, survey.id));
    return c.json({ widget: w ? view(w) : null });
  })

  .put("/surveys/:id/embed", async (c) => {
    const s = c.get("session")!;
    if (s.user.role !== "owner") throw forbidden();
    const db = c.get("db");
    const survey = await loadSurvey(db, s.customer.id, c.req.param("id"));
    requireFeature(c, "widget");
    const body = embedSettingsSchema.parse(await c.req.json());
    checkQuestions(survey.content, body);
    const [existing] = await db.select().from(embedWidgets).where(eq(embedWidgets.surveyId, survey.id));
    const [w] = existing
      ? await db.update(embedWidgets).set({ ...body, updatedAt: new Date() }).where(eq(embedWidgets.id, existing.id)).returning()
      : await db.insert(embedWidgets).values({ ...body, surveyId: survey.id, customerId: s.customer.id, token: newToken() }).returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: existing ? "embed.updated" : "embed.created", target: survey.id });
    return c.json({ widget: view(w!) }, existing ? 200 : 201);
  })

  /** A new token stops every copy of the old embed code from working. */
  .post("/surveys/:id/embed/token", async (c) => {
    const s = c.get("session")!;
    if (s.user.role !== "owner") throw forbidden();
    const db = c.get("db");
    const survey = await loadSurvey(db, s.customer.id, c.req.param("id"));
    const [w] = await db.update(embedWidgets).set({ token: newToken(), updatedAt: new Date() }).where(eq(embedWidgets.surveyId, survey.id)).returning();
    if (!w) throw notFound("الودجت");
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "embed.token_reset", target: survey.id });
    return c.json({ widget: view(w) });
  })

  /**
   * Public: what a website shows. Only redacted text, stars, a first name and a date leave the server
   * (Mojarib bug #2 sent phone numbers to the page). The average covers every rated response, not only the shown ones.
   */
  .get("/embed/:token", async (c) => {
    const token = c.req.param("token");
    if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) throw notFound("الودجت");
    const db = c.get("db");
    const [row] = await db
      .select({ w: embedWidgets, survey: surveys, customer: customers, brand: brandThemes })
      .from(embedWidgets)
      .innerJoin(surveys, eq(surveys.id, embedWidgets.surveyId))
      .innerJoin(customers, eq(customers.id, embedWidgets.customerId))
      .leftJoin(brandThemes, eq(brandThemes.customerId, customers.id))
      .where(eq(embedWidgets.token, token))
      .limit(1);
    if (!row || !row.w.active || row.survey.status === "DRAFT" || row.customer.suspendedAt) throw notFound("الودجت");
    const settings = settingsOf(row.w);
    const scored = and(eq(results.surveyId, row.survey.id), isNotNull(results.score));
    const [[summary], rows] = await inOrder([
      db.select({ n: count(), avg: avg(results.score) }).from(results).where(scored),
      db
        .select({ pubId: results.pubId, score: results.score, submittedAt: results.submittedAt, answers: results.answers })
        .from(results)
        .where(scored)
        .orderBy(desc(results.submittedAt))
        .limit(300),
    ]);
    c.header("cache-control", "public, max-age=300");
    return c.json({
      org: { nameAr: row.customer.orgNameAr, nameEn: row.customer.orgNameEn },
      brand: {
        fontAr: row.brand?.fontAr ?? "IBM Plex Sans Arabic",
        fontEn: row.brand?.fontEn ?? "IBM Plex Sans Arabic",
        colors: { ...DEFAULT_BRAND_COLORS, ...(row.brand?.colors ?? {}) },
        logoUrl: row.brand?.logoUrl ?? null,
      },
      language: row.survey.content.language,
      summary: { count: summary?.n ?? 0, average: summary?.avg == null ? null : Math.round(Number(summary.avg) * 10) / 10 },
      items: embedItems(row.survey.content, settings, rows),
    });
  });
