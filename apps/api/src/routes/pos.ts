import { featureOn, requireFeature, requireRoom } from "../lib/plan.js";
import { posInvoiceBodySchema } from "@tapioo/shared";
import { and, desc, eq } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { customers, posInvoices, posKeys, shareLinks, surveys } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
const unauthorized = () =>
  new HttpError(401, "auth_error", "bad_api_key", "مفتاح الربط غير صحيح");

async function ownSurvey(db: Db, customerId: string, id: string) {
  if (!id.startsWith("SUR-") && !UUID.test(id)) throw notFound("الاستبيان");
  const [s] = await db
    .select({ id: surveys.id, pubId: surveys.pubId, name: surveys.name })
    .from(surveys)
    .where(
      and(
        eq(surveys.customerId, customerId),
        id.startsWith("SUR-") ? eq(surveys.pubId, id) : eq(surveys.id, id),
      ),
    );
  if (!s) throw notFound("الاستبيان");
  return s;
}

const ownerOnly = (c: Context<AppEnv>) => {
  const s = c.get("session")!;
  if (s.user.role !== "owner") throw forbidden();
  return s;
};

const keyBody = z.object({
  name: z.string().trim().min(1).max(60),
  surveyId: z.string().min(1).max(64),
});

export const posRoutes = new Hono<AppEnv>()
  /**
   * Called by the point-of-sale system after each sale, with `Authorization: Bearer tpk_…`.
   * Returns the link to print on the receipt or send to the customer. The same order number returns the same link.
   */
  .post("/pos/invoices", async (c) => {
    const db = c.get("db");
    const m = /^Bearer (tpk_[A-Za-z0-9_-]{20,80})$/.exec(
      c.req.header("authorization") ?? "",
    );
    if (!m) throw unauthorized();
    const [found] = await db
      .select({ key: posKeys, suspendedAt: customers.suspendedAt, customer: customers })
      .from(posKeys)
      .innerJoin(customers, eq(customers.id, posKeys.customerId))
      .where(eq(posKeys.hash, hashKey(m[1]!)));
    if (!found || found.suspendedAt) throw unauthorized();
    if (!featureOn(found.customer, "pos"))
      throw new HttpError(403, "permission_error", "feature_off", "ميزة ربط الكاشير غير متاحة في باقة هذا الحساب");
    const key = found.key;
    const body = posInvoiceBodySchema.parse(
      await c.req.json().catch(() => ({})),
    );
    const survey = body.survey
      ? await ownSurvey(db, key.customerId, body.survey)
      : { id: key.surveyId };
    const [link] = await db
      .select({ code: shareLinks.code })
      .from(shareLinks)
      .where(eq(shareLinks.surveyId, survey.id))
      .limit(1);
    const [live] = await db
      .select({ status: surveys.status })
      .from(surveys)
      .where(eq(surveys.id, survey.id));
    if (!link || live?.status !== "LAUNCHING")
      throw new HttpError(
        409,
        "conflict",
        "survey_not_live",
        "الاستبيان غير منشور، انشره أولًا",
      );

    const { survey: _s, ...sale } = body;
    const token = randomBytes(12).toString("base64url");
    const [inv] = await db
      .insert(posInvoices)
      .values({
        customerId: key.customerId,
        surveyId: survey.id,
        keyId: key.id,
        token,
        sale,
        order: body.order,
      })
      .onConflictDoNothing()
      .returning();
    const row =
      inv ??
      (await db
        .select()
        .from(posInvoices)
        .where(
          and(
            eq(posInvoices.customerId, key.customerId),
            eq(posInvoices.surveyId, survey.id),
            eq(posInvoices.order, body.order),
          ),
        )
        .then((r) => r[0]!));
    if (!row)
      throw new HttpError(500, "server_error", "internal", "حدث خطأ غير متوقع");
    await db
      .update(posKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(posKeys.id, key.id));
    const url = `${new URL(c.req.url).origin}/s/${link.code}?invoice=${row.token}`;
    return c.json(
      { url, order: row.order, answered: !!row.resultId, created: !!inv },
      inv ? 201 : 200,
    );
  })

  .use("/pos/keys", requireAuth)
  .use("/pos/keys/*", requireAuth)

  .get("/pos/keys", async (c) => {
    const s = ownerOnly(c);
    const rows = await c
      .get("db")
      .select({
        id: posKeys.id,
        name: posKeys.name,
        prefix: posKeys.prefix,
        surveyId: posKeys.surveyId,
        survey: surveys.name,
        lastUsedAt: posKeys.lastUsedAt,
        createdAt: posKeys.createdAt,
      })
      .from(posKeys)
      .innerJoin(surveys, eq(surveys.id, posKeys.surveyId))
      .where(eq(posKeys.customerId, s.customer.id))
      .orderBy(desc(posKeys.createdAt));
    return c.json({ keys: rows });
  })

  /** The full key is returned only here, once. */
  .post("/pos/keys", async (c) => {
    const s = ownerOnly(c);
    const db = c.get("db");
    requireFeature(c, "pos");
    await requireRoom(c, "posKeys");
    const body = keyBody.parse(await c.req.json());
    const survey = await ownSurvey(db, s.customer.id, body.surveyId);
    const existing = await db
      .select({ id: posKeys.id })
      .from(posKeys)
      .where(eq(posKeys.customerId, s.customer.id));
    if (existing.length >= 20)
      throw new HttpError(
        409,
        "conflict",
        "too_many_keys",
        "وصلت للحد الأقصى من المفاتيح",
      );
    const key = `tpk_${randomBytes(24).toString("base64url")}`;
    const [row] = await db
      .insert(posKeys)
      .values({
        customerId: s.customer.id,
        surveyId: survey.id,
        name: body.name,
        prefix: key.slice(0, 10),
        hash: hashKey(key),
        createdBy: s.user.id,
      })
      .returning();
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: "pos.key_created",
      target: row!.id,
    });
    return c.json(
      { id: row!.id, name: row!.name, prefix: row!.prefix, key },
      201,
    );
  })

  .patch("/pos/keys/:id", async (c) => {
    const s = ownerOnly(c);
    const db = c.get("db");
    if (!UUID.test(c.req.param("id"))) throw notFound("المفتاح");
    const body = keyBody.partial().parse(await c.req.json());
    const survey = body.surveyId
      ? await ownSurvey(db, s.customer.id, body.surveyId)
      : null;
    const [row] = await db
      .update(posKeys)
      .set({
        ...(body.name ? { name: body.name } : {}),
        ...(survey ? { surveyId: survey.id } : {}),
      })
      .where(
        and(
          eq(posKeys.id, c.req.param("id")),
          eq(posKeys.customerId, s.customer.id),
        ),
      )
      .returning();
    if (!row) throw notFound("المفتاح");
    return c.json({ id: row.id });
  })

  .delete("/pos/keys/:id", async (c) => {
    const s = ownerOnly(c);
    const db = c.get("db");
    if (!UUID.test(c.req.param("id"))) throw notFound("المفتاح");
    const [row] = await db
      .delete(posKeys)
      .where(
        and(
          eq(posKeys.id, c.req.param("id")),
          eq(posKeys.customerId, s.customer.id),
        ),
      )
      .returning({ id: posKeys.id });
    if (!row) throw notFound("المفتاح");
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: "pos.key_deleted",
      target: row.id,
    });
    return c.body(null, 204);
  });
