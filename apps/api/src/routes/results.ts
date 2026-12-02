import {
  allQuestions,
  can,
  dayKey,
  matchesAnswerFilters,
  matchesStars,
  surveyAnalytics,
  textHasWord,
  type Actor,
  type AnswerFilter,
  type Permission,
  type SurveyContent,
  type SurveyQuestion,
} from "@tapioo/shared";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { grants, results } from "../db/schema.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";
import { loadSurvey } from "./surveys.js";

/** Most results analytics reads in one go. Enough for a dev build; move to SQL aggregation before large customers. */
const MAX_ROWS = 50_000;
const MASK = "•••";

async function actorOf(db: Db, session: NonNullable<AppEnv["Variables"]["session"]>): Promise<Actor> {
  if (session.user.role === "owner") return { role: "owner", grants: [] };
  const rows = await db.select().from(grants).where(eq(grants.userId, session.user.id));
  return {
    role: "employee",
    grants: rows.map((g) => ({ resourceType: g.resourceType, resourceId: g.resourceId ?? "ALL", permissions: g.permissions as Permission[] })),
  };
}

async function guard(c: Context<AppEnv>, permission: Permission) {
  const s = c.get("session")!;
  const db = c.get("db");
  const survey = await loadSurvey(db, s.customer.id, c.req.param("id")!);
  const actor = await actorOf(db, s);
  const res = { type: "survey" as const, id: survey.id };
  if (!can(actor, permission, res)) throw forbidden();
  return { s, db, survey, revealPersonal: can(actor, "survey.results.revealPersonalData", res) };
}

const csvList = (v: string | undefined) => (v ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);
const query = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  stars: z.string().optional(),
  q: z.string().max(100).optional(),
  viewed: z.enum(["yes", "no"]).optional(),
  filters: z.string().max(4000).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
});

function parseFilters(raw: string | undefined): AnswerFilter[] {
  if (!raw) return [];
  const parsed = z
    .array(z.object({ questionId: z.string().max(40), values: z.array(z.union([z.string().max(60), z.number()])).max(20) }))
    .max(10)
    .safeParse(JSON.parse(raw || "[]"));
  if (!parsed.success) throw new HttpError(422, "validation_error", "invalid_input", "فلاتر الإجابات غير صحيحة", "filters");
  return parsed.data;
}

/** Results of a survey in a date range, newest first, then the in-memory filters. */
async function loadRows(db: Db, surveyId: string, opts: { from?: Date; to?: Date }) {
  const where = [eq(results.surveyId, surveyId)];
  if (opts.from) where.push(gte(results.submittedAt, opts.from));
  if (opts.to) where.push(lte(results.submittedAt, opts.to));
  return db
    .select()
    .from(results)
    .where(and(...where))
    .orderBy(desc(results.submittedAt))
    .limit(MAX_ROWS);
}
type Row = Awaited<ReturnType<typeof loadRows>>[number];

function applyFilters(rows: Row[], content: SurveyContent, q: z.infer<typeof query>) {
  const stars = csvList(q.stars).map(Number).filter((n) => n >= 1 && n <= 5);
  const filters = parseFilters(q.filters);
  const needle = q.q?.trim().toLowerCase();
  const textQs = allQuestions(content).filter((x) => x.type === "TEXT").map((x) => x.id);
  return rows.filter(
    (r) =>
      matchesStars(r.score, stars) &&
      matchesAnswerFilters(r, filters) &&
      (q.viewed === undefined || r.viewed === (q.viewed === "yes")) &&
      (!needle || r.pubId.toLowerCase().includes(needle) || textQs.some((id) => String(r.answers[id] ?? "").toLowerCase().includes(needle))),
  );
}

/** Personal-data answers are hidden unless the user may see them. */
function maskAnswers(answers: Record<string, unknown>, content: SurveyContent, reveal: boolean) {
  if (reveal) return answers;
  const personal = new Set(allQuestions(content).filter((q) => q.type === "PERSONAL_DATA").map((q) => q.id));
  return Object.fromEntries(
    Object.entries(answers).map(([k, v]) =>
      personal.has(k) && v && typeof v === "object" ? [k, Object.fromEntries(Object.entries(v).map(([f, x]) => [f, String(x).trim() ? MASK : ""]))] : [k, v],
    ),
  );
}

const view = (r: Row, content: SurveyContent, reveal: boolean) => ({
  id: r.id,
  pubId: r.pubId,
  score: r.score,
  language: r.language,
  source: r.source,
  submittedAt: r.submittedAt,
  viewed: r.viewed,
  answers: maskAnswers(r.answers as Record<string, unknown>, content, reveal),
});

/** Plain text of one answer for the spreadsheet. */
function cellText(q: SurveyQuestion, v: unknown, reveal: boolean): string {
  if (v === undefined || v === null || v === "") return "";
  if (v === "NA") return "لا ينطبق";
  const label = (id: string) => {
    if (id.startsWith("other:")) return id.slice(6);
    const o = q.options?.find((x) => x.id === id);
    return o ? o.label.ar || o.label.en : id;
  };
  if (Array.isArray(v)) return v.map((x) => label(String(x))).join("، ");
  if (typeof v === "object") {
    return Object.entries(v as Record<string, unknown>)
      .filter(([, x]) => String(x).trim())
      .map(([fid, x]) => `${q.fields?.find((f) => f.id === fid)?.label.ar ?? fid}: ${reveal ? String(x) : MASK}`)
      .join(" | ");
  }
  if (typeof v === "string" && q.options) return label(v);
  return String(v);
}

/** CSV cell, safe from spreadsheet formula injection. */
function csvCell(v: string | number | null): string {
  let s = v === null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const SOURCE_AR: Record<string, string> = { LINK: "رابط", QR: "QR", NFC: "NFC", EMBED: "تضمين", EMAIL: "بريد" };

export const resultRoutes = new Hono<AppEnv>()
  .use("/surveys/:id/results", requireAuth)
  .use("/surveys/:id/results/*", requireAuth)
  .use("/surveys/:id/analytics", requireAuth)
  .use("/surveys/:id/analytics/*", requireAuth)

  .get("/surveys/:id/results", async (c) => {
    const { db, survey, revealPersonal } = await guard(c, "survey.results.view");
    const q = query.parse(c.req.query());
    const all = await loadRows(db, survey.id, { from: q.from ? new Date(q.from) : undefined, to: q.to ? new Date(q.to) : undefined });
    const rows = applyFilters(all, survey.content, q);
    const scores = rows.map((r) => r.score).filter((x): x is number => x !== null);
    const start = (q.page - 1) * q.pageSize;
    return c.json({
      total: rows.length,
      unviewed: all.filter((r) => !r.viewed).length,
      avgScore: scores.length ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100 : null,
      page: q.page,
      pageSize: q.pageSize,
      revealPersonal,
      results: rows.slice(start, start + q.pageSize).map((r) => view(r, survey.content, revealPersonal)),
    });
  })

  .get("/surveys/:id/results/export", async (c) => {
    const { s, db, survey, revealPersonal } = await guard(c, "survey.results.view");
    const q = query.parse(c.req.query());
    const rows = applyFilters(await loadRows(db, survey.id, { from: q.from ? new Date(q.from) : undefined, to: q.to ? new Date(q.to) : undefined }), survey.content, q);
    const qs = allQuestions(survey.content);
    const tz = s.customer.timezone;
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: tz, dateStyle: "short", timeStyle: "short" });
    // Each column comes from its own question id, so nothing shifts between columns (Mojarib bug #7).
    const header = ["رقم الرد", `التاريخ (${tz})`, "اللغة", "المصدر", "التقييم", ...qs.map((x, i) => `${i + 1}. ${x.text.ar || x.text.en}`)];
    const lines = [header, ...rows.map((r) => [r.pubId, when.format(r.submittedAt), r.language, SOURCE_AR[r.source] ?? r.source, r.score, ...qs.map((x) => cellText(x, (r.answers as Record<string, unknown>)[x.id], revealPersonal))])];
    // BOM so Excel opens Arabic text as UTF-8.
    const csv = "﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n");
    const name = `${survey.pubId}-${dayKey(new Date(), tz)}.csv`;
    return c.body(csv, 200, { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` });
  })

  .get("/surveys/:id/results/:rid", async (c) => {
    const { db, survey, revealPersonal } = await guard(c, "survey.results.view");
    const rid = c.req.param("rid");
    if (!z.uuid().safeParse(rid).success) throw notFound("الرد");
    const [r] = await db.select().from(results).where(and(eq(results.id, rid), eq(results.surveyId, survey.id)));
    if (!r) throw notFound("الرد");
    return c.json(view(r, survey.content, revealPersonal));
  })

  .patch("/surveys/:id/results/:rid/view", async (c) => {
    const { db, survey } = await guard(c, "survey.results.view");
    const rid = c.req.param("rid");
    if (!z.uuid().safeParse(rid).success) throw notFound("الرد");
    const body = z.object({ viewed: z.boolean().default(true) }).parse(await c.req.json().catch(() => ({})));
    const [r] = await db
      .update(results)
      .set({ viewed: body.viewed })
      .where(and(eq(results.id, rid), eq(results.surveyId, survey.id)))
      .returning({ id: results.id, viewed: results.viewed });
    if (!r) throw notFound("الرد");
    return c.json(r);
  })

  .get("/surveys/:id/analytics", async (c) => {
    const { s, db, survey } = await guard(c, "survey.analytics.view");
    const q = query.parse(c.req.query());
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 29 * 86_400_000);
    if (from > to) throw new HttpError(422, "validation_error", "invalid_input", "تاريخ البداية بعد تاريخ النهاية", "from");
    if (to.getTime() - from.getTime() > 366 * 86_400_000) throw new HttpError(422, "validation_error", "invalid_input", "الفترة يجب ألا تزيد عن سنة", "from");
    const rows = applyFilters(await loadRows(db, survey.id, { from, to }), survey.content, q);
    // Same length of time just before, for the comparison on the overview.
    const span = to.getTime() - from.getTime();
    const prev = applyFilters(await loadRows(db, survey.id, { from: new Date(from.getTime() - span), to: new Date(from.getTime() - 1) }), survey.content, q);
    const prevScores = prev.map((r) => r.score).filter((x): x is number => x !== null);
    return c.json({
      from,
      to,
      ...surveyAnalytics(survey.content, rows, { timeZone: s.customer.timezone, from, to }),
      previous: {
        total: prev.length,
        avgScore: prevScores.length ? Math.round((prevScores.reduce((a, b) => a + b, 0) / prevScores.length) * 100) / 100 : null,
      },
      latest: rows.slice(0, 5).map((r) => ({ id: r.id, pubId: r.pubId, score: r.score, submittedAt: r.submittedAt, source: r.source })),
    });
  })

  .get("/surveys/:id/analytics/words/:qid", async (c) => {
    const { db, survey } = await guard(c, "survey.analytics.view");
    const qid = c.req.param("qid");
    const question = allQuestions(survey.content).find((x) => x.id === qid && x.type === "TEXT");
    if (!question) throw notFound("السؤال");
    const word = z.string().min(1).max(60).parse(c.req.query("word"));
    const q = query.parse(c.req.query());
    const rows = applyFilters(await loadRows(db, survey.id, { from: q.from ? new Date(q.from) : undefined, to: q.to ? new Date(q.to) : undefined }), survey.content, q);
    const hits = rows.filter((r) => typeof (r.answers as Record<string, unknown>)[qid] === "string" && textHasWord((r.answers as Record<string, string>)[qid]!, word));
    return c.json({
      total: hits.length,
      results: hits.slice(0, 50).map((r) => ({ id: r.id, pubId: r.pubId, score: r.score, submittedAt: r.submittedAt, text: (r.answers as Record<string, string>)[qid] })),
    });
  });

