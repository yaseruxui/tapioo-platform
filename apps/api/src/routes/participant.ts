import {
  checkSubmission,
  middlePageOf,
  opensComplaint,
  saleRefSchema,
  scoreResponse,
  submitBodySchema,
  toScoringQuestions,
  type AnswerValue,
  type SaleRef,
} from "@tapioo/shared";
import { and, count, eq, isNull } from "drizzle-orm";
import { Hono } from "hono";
import { RateLimiter } from "../auth/rate-limit.js";
import type { Db } from "../db/client.js";
import {
  brandThemes,
  customers,
  posInvoices,
  results,
  shareLinks,
  surveys,
} from "../db/schema.js";
import type { AppEnv } from "../lib/env.js";
import { HttpError, notFound } from "../lib/errors.js";
import { DEFAULT_BRAND_COLORS } from "./account.js";
import { alertOnResponse } from "../lib/alerts.js";
import { openComplaint } from "./complaints.js";
import { newPubId } from "./surveys.js";

const SOURCES = new Set([
  "LINK",
  "QR",
  "NFC",
  "EMBED",
  "EMAIL",
  "POS",
  "WHATSAPP",
]);

async function resolve(db: Db, code: string) {
  if (!/^[a-z0-9]{4,12}$/.test(code)) throw notFound("الاستبيان");
  const [row] = await db
    .select({ survey: surveys, customer: customers, brand: brandThemes })
    .from(shareLinks)
    .innerJoin(surveys, eq(surveys.id, shareLinks.surveyId))
    .innerJoin(customers, eq(customers.id, surveys.customerId))
    .leftJoin(brandThemes, eq(brandThemes.customerId, customers.id))
    .where(eq(shareLinks.code, code))
    .limit(1);
  if (!row || row.customer.suspendedAt) throw notFound("الاستبيان");
  return row;
}

/** Why a survey can't take answers right now, or null when it can. */
async function closedReason(db: Db, s: typeof surveys.$inferSelect) {
  if (s.status === "DRAFT") return "not_launched";
  if (s.status === "COMPLETE") return "complete";
  if (s.endDate && s.endDate.getTime() < Date.now()) return "ended";
  if (s.maxResults) {
    const [r] = await db
      .select({ n: count() })
      .from(results)
      .where(eq(results.surveyId, s.id));
    if ((r?.n ?? 0) >= s.maxResults) return "full";
  }
  return null;
}

export function participantRoutes(limiter = new RateLimiter(20, 10 * 60_000)) {
  return (
    new Hono<AppEnv>()
      .get("/p/:code", async (c) => {
        const db = c.get("db");
        const row = await resolve(db, c.req.param("code"));
        const brand = {
          fontAr: row.brand?.fontAr ?? "IBM Plex Sans Arabic",
          fontEn: row.brand?.fontEn ?? "IBM Plex Sans Arabic",
          colors: { ...DEFAULT_BRAND_COLORS, ...(row.brand?.colors ?? {}) },
          logoUrl: row.brand?.logoUrl ?? null,
        };
        const org = {
          nameAr: row.customer.orgNameAr,
          nameEn: row.customer.orgNameEn,
        };
        const closed = await closedReason(db, row.survey);
        // A closed survey still shows the business's own look (Mojarib bug #20 showed a bare error).
        if (closed) return c.json({ closed, org, brand });
        const content = row.survey.content;
        return c.json({
          closed: null,
          org,
          brand,
          survey: {
            title: content.title,
            language: content.language,
            sections: content.sections.map((s) => ({
              id: s.id,
              title: s.title,
              next: s.next,
              // Never send option scores or weights to the respondent.
              questions: s.questions.map(
                ({ weight: _w, isClassification: _c, ...q }) => ({
                  ...q,
                  options: q.options?.map(({ scorePercent: _s, ...o }) => o),
                }),
              ),
            })),
            // Surveys saved before the middle page existed get the default (off).
            pages: { ...content.pages, middle: middlePageOf(content) },
            google: content.google,
            settings: {
              progressBar: content.settings.progressBar,
              allowBack: content.settings.allowBack,
            },
          },
        });
      })

      /** Whether a POS invoice link was already used, so the page can say so before the customer starts. */
      .get("/p/:code/invoice/:token", async (c) => {
        const row = await resolve(c.get("db"), c.req.param("code"));
        const [inv] = await c
          .get("db")
          .select({ resultId: posInvoices.resultId })
          .from(posInvoices)
          .where(
            and(
              eq(posInvoices.token, c.req.param("token")),
              eq(posInvoices.surveyId, row.survey.id),
            ),
          );
        if (!inv) throw notFound("الفاتورة");
        return c.json({ used: !!inv.resultId });
      })

      .post("/p/:code/submit", async (c) => {
        const db = c.get("db");
        const code = c.req.param("code");
        const ip =
          c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
        const wait = limiter.hit(`${code}|${ip}`);
        if (wait > 0) {
          c.header("Retry-After", String(wait));
          throw new HttpError(
            429,
            "rate_limit_error",
            "too_many_attempts",
            "محاولات كثيرة، حاول بعد قليل",
          );
        }
        const row = await resolve(db, code);
        const closed = await closedReason(db, row.survey);
        if (closed)
          throw new HttpError(
            410,
            "conflict",
            "survey_closed",
            "هذا الاستبيان لا يستقبل ردودًا حاليًا",
          );

        const body = submitBodySchema.parse(await c.req.json());
        const content = row.survey.content;
        if (content.language !== "both" && body.language !== content.language) {
          throw new HttpError(
            422,
            "validation_error",
            "invalid_input",
            "لغة غير مدعومة",
            "language",
          );
        }
        const problem = checkSubmission(content, body.answers);
        if (problem)
          throw new HttpError(
            422,
            "validation_error",
            "invalid_answer",
            problem.message,
            problem.questionId,
          );
        const needsConsent = content.sections.some((s) =>
          s.questions.some(
            (q) =>
              q.type === "PERSONAL_DATA" &&
              q.consent &&
              body.answers[q.id] &&
              Object.values(body.answers[q.id] as object).some((v) =>
                String(v).trim(),
              ),
          ),
        );
        if (needsConsent && !body.consent) {
          throw new HttpError(
            422,
            "validation_error",
            "consent_required",
            "يجب الموافقة قبل إرسال بيانات التواصل",
            "consent",
          );
        }

        // Keep only answers to real questions; the score is always computed here, never trusted from the client.
        const known = new Set(
          content.sections.flatMap((s) => s.questions.map((q) => q.id)),
        );
        const answers = Object.fromEntries(
          Object.entries(body.answers).filter(([k]) => known.has(k)),
        );
        const { score } = scoreResponse(
          toScoringQuestions(content),
          answers as Record<string, AnswerValue>,
        );
        const sourceParam = (c.req.query("source") ?? "LINK").toUpperCase();
        let source = SOURCES.has(sourceParam) ? sourceParam : "LINK";

        // A POS invoice token is trusted and answers once; sale details typed into a link are kept but marked unverified.
        let sale: SaleRef | null = null;
        let invoiceId: string | null = null;
        if (body.invoice) {
          const [inv] = await db
            .select()
            .from(posInvoices)
            .where(
              and(
                eq(posInvoices.token, body.invoice),
                eq(posInvoices.surveyId, row.survey.id),
              ),
            );
          if (!inv) throw notFound("الفاتورة");
          if (inv.resultId)
            throw new HttpError(
              409,
              "conflict",
              "invoice_used",
              "تم تقييم هذه الفاتورة من قبل، شكرًا لك",
            );
          sale = { ...inv.sale, verified: true };
          invoiceId = inv.id;
          source = "POS";
        } else if (body.sale) {
          const parsed = saleRefSchema.safeParse(body.sale);
          if (
            parsed.success &&
            Object.values(parsed.data).some((v) => v !== undefined)
          )
            sale = { ...parsed.data, verified: false };
        }

        for (let i = 0; ; i++) {
          try {
            const [r] = await db
              .insert(results)
              .values({
                pubId: newPubId("RES"),
                surveyId: row.survey.id,
                customerId: row.customer.id,
                language: body.language,
                source,
                score,
                answers,
                sale,
              })
              .returning();
            if (invoiceId) {
              const claimed = await db
                .update(posInvoices)
                .set({ resultId: r!.id })
                .where(
                  and(
                    eq(posInvoices.id, invoiceId),
                    isNull(posInvoices.resultId),
                  ),
                )
                .returning({ id: posInvoices.id });
              if (!claimed.length) {
                await db.delete(results).where(eq(results.id, r!.id));
                throw new HttpError(
                  409,
                  "conflict",
                  "invoice_used",
                  "تم تقييم هذه الفاتورة من قبل، شكرًا لك",
                );
              }
            }
            // A low score opens a complaint on its own when the survey asks for it.
            if (opensComplaint(score, content.settings.complaintThreshold))
              await openComplaint(db, r!, null);
            await alertOnResponse(db, r!);
            return c.json({ ok: true, pubId: r!.pubId }, 201);
          } catch (e) {
            if (e instanceof HttpError || i >= 4) throw e;
          }
        }
      })
  );
}
