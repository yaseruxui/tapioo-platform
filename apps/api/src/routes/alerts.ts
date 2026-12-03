import { timingSafeEqual } from "node:crypto";
import { ALERT_EVENTS, alertBodySchema, type AlertBody } from "@tapioo/shared";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { alertLogs, smartAlerts, surveys, users } from "../db/schema.js";
import { actorOf, requirePermission, visibleIds } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import { runScheduledAlerts } from "../lib/alerts.js";
import type { Ai } from "../lib/ai.js";
import { syncAllGoogle } from "../lib/google-sync.js";
import type { GoogleConfig } from "../lib/google.js";
import type { AppEnv } from "../lib/env.js";
import { HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";
import { newPubId } from "./surveys.js";

const uuid = z.uuid();

/** Recipients must be members of this organization, and scoped surveys must be its own. */
async function checkRefs(c: Context<AppEnv>, body: AlertBody) {
  const s = c.get("session")!;
  const db = c.get("db");
  const members = await db.select({ id: users.id }).from(users).where(and(eq(users.customerId, s.customer.id), inArray(users.id, body.recipients)));
  if (members.length !== new Set(body.recipients).size) throw new HttpError(422, "validation_error", "invalid_input", "مستلم غير موجود في فريقك", "recipients");
  if (body.scope.length) {
    const own = await db.select({ id: surveys.id }).from(surveys).where(and(eq(surveys.customerId, s.customer.id), inArray(surveys.id, body.scope)));
    if (own.length !== new Set(body.scope).size) throw new HttpError(422, "validation_error", "invalid_input", "استبيان غير موجود", "scope");
  }
}

const columns = (b: AlertBody) => ({
  name: b.name,
  target: ALERT_EVENTS[b.event].target,
  event: b.event,
  params: ALERT_EVENTS[b.event].param === "stars" ? { stars: b.params.stars } : ALERT_EVENTS[b.event].param === "days" ? { days: b.params.days } : {},
  frequency: b.frequency,
  weekday: b.frequency === "weekly" ? b.weekday : null,
  scope: [...new Set(b.scope)],
  recipients: [...new Set(b.recipients)],
});

async function loadAlert(c: Context<AppEnv>, perm: "alert.view" | "alert.edit") {
  const s = c.get("session")!;
  const db = c.get("db");
  const id = c.req.param("id")!;
  if (!uuid.safeParse(id).success) throw notFound("التنبيه");
  const [a] = await db.select().from(smartAlerts).where(and(eq(smartAlerts.id, id), eq(smartAlerts.customerId, s.customer.id)));
  if (!a) throw notFound("التنبيه");
  const actor = await actorOf(db, s);
  const visible = visibleIds(actor, "alert");
  if (visible !== "ALL" && !visible.has(a.id)) throw notFound("التنبيه");
  requirePermission(actor, perm, "alert", a.id);
  return { s, db, a, actor };
}

const view = (a: typeof smartAlerts.$inferSelect) => ({
  id: a.id,
  pubId: a.pubId,
  name: a.name,
  target: a.target,
  event: a.event,
  params: a.params,
  frequency: a.frequency,
  weekday: a.weekday,
  scope: a.scope,
  recipients: a.recipients,
  active: a.active,
  lastRunAt: a.lastRunAt,
  createdAt: a.createdAt,
  updatedAt: a.updatedAt,
});

export const alertRoutes = new Hono<AppEnv>()
  .use("/smart-alerts", requireAuth)
  .use("/smart-alerts/*", requireAuth)

  .get("/smart-alerts", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const visible = visibleIds(await actorOf(db, s), "alert");
    if (visible !== "ALL" && visible.size === 0) return c.json({ alerts: [] });
    const rows = await db
      .select({
        a: smartAlerts,
        sends: sql<number>`(select count(*)::int from ${alertLogs} l where l.alert_id = ${smartAlerts}.id)`,
        lastSentAt: sql<string | null>`(select max(l.created_at) from ${alertLogs} l where l.alert_id = ${smartAlerts}.id)`,
      })
      .from(smartAlerts)
      .where(and(eq(smartAlerts.customerId, s.customer.id), visible === "ALL" ? undefined : inArray(smartAlerts.id, [...visible])))
      .orderBy(desc(smartAlerts.createdAt));
    return c.json({ alerts: rows.map((r) => ({ ...view(r.a), sends: r.sends, lastSentAt: r.lastSentAt })) });
  })

  .post("/smart-alerts", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    // Creating needs the permission on ALL alerts: a new alert has no id to be granted on yet.
    requirePermission(await actorOf(db, s), "alert.create", "alert", "new");
    const body = alertBodySchema.parse(await c.req.json());
    await checkRefs(c, body);
    const [a] = await db
      .insert(smartAlerts)
      .values({ ...columns(body), pubId: newPubId("ALR"), customerId: s.customer.id, createdBy: s.user.id })
      .returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "alert.created", target: a!.id });
    return c.json({ alert: view(a!) }, 201);
  })

  .get("/smart-alerts/:id", async (c) => {
    const { db, a } = await loadAlert(c, "alert.view");
    const logs = await db.select().from(alertLogs).where(eq(alertLogs.alertId, a.id)).orderBy(desc(alertLogs.createdAt)).limit(50);
    return c.json({
      alert: view(a),
      logs: logs.map((l) => ({ id: l.id, at: l.createdAt, status: l.status, recipients: l.recipients.length, emailSent: l.emailSent, summary: l.summary })),
    });
  })

  .put("/smart-alerts/:id", async (c) => {
    const { s, db, a } = await loadAlert(c, "alert.edit");
    const body = alertBodySchema.parse(await c.req.json());
    await checkRefs(c, body);
    const [u] = await db
      .update(smartAlerts)
      .set({ ...columns(body), updatedAt: new Date() })
      .where(eq(smartAlerts.id, a.id))
      .returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "alert.updated", target: a.id });
    return c.json({ alert: view(u!) });
  })

  .patch("/smart-alerts/:id/status", async (c) => {
    const { s, db, a } = await loadAlert(c, "alert.edit");
    const { active } = z.object({ active: z.boolean() }).parse(await c.req.json());
    await db.update(smartAlerts).set({ active, updatedAt: new Date() }).where(eq(smartAlerts.id, a.id));
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: active ? "alert.enabled" : "alert.disabled", target: a.id });
    return c.json({ active });
  })

  .delete("/smart-alerts/:id", async (c) => {
    const { s, db, a } = await loadAlert(c, "alert.edit");
    await db.delete(smartAlerts).where(eq(smartAlerts.id, a.id));
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "alert.deleted", target: a.id, details: { name: a.name } });
    return c.body(null, 204);
  });

/**
 * Daily run of scheduled alerts, called by Vercel Cron with
 * `Authorization: Bearer <CRON_SECRET>`. Without a secret configured it stays off.
 */
export const cronRoutes = (secret: string | undefined, googleCfg?: GoogleConfig, ai?: Ai) =>
  new Hono<AppEnv>().get("/cron/alerts", async (c) => {
    if (!secret) throw new HttpError(503, "server_error", "cron_off", "التشغيل المجدول غير مفعّل");
    const got = Buffer.from(c.req.header("authorization") ?? "");
    const want = Buffer.from(`Bearer ${secret}`);
    if (got.length !== want.length || !timingSafeEqual(got, want)) throw new HttpError(401, "auth_error", "unauthorized", "غير مصرح");
    const alerts = await runScheduledAlerts(c.get("db"));
    // Google reviews ride on the same schedule: pull new ones, then auto-reply where the owner allowed it.
    const google = await syncAllGoogle(c.get("db"), googleCfg, ai).catch((e) => (console.error("google cron", e), { customers: 0 }));
    return c.json({ ...alerts, google });
  });
