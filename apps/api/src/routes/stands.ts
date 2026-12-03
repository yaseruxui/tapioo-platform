import { requireRoom } from "../lib/plan.js";
import { inOrder } from "../lib/in-order.js";
import { randomInt } from "node:crypto";
import { standBodySchema, toChannel, type StandBody } from "@tapioo/shared";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import type { Db } from "../db/client.js";
import { customers, shareLinks, standClicks, stands, surveys, users } from "../db/schema.js";
import { actorOf, allowedIds, requirePermission, visibleIds } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";
import { newPubId } from "./surveys.js";

const uuid = z.uuid();
const DAY = 86_400_000;

/** 7 characters without look-alikes: short enough to type, ~10^10 combinations. */
export function newCode() {
  const abc = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: 7 }, () => abc[randomInt(abc.length)]).join("");
}

/** Link previews and crawlers fetch the link without a person behind it; their reads are not counted. */
const BOT = /bot|crawl|spider|preview|facebookexternalhit|whatsapp|telegram|slack|discord|curl|wget/i;

async function checkRefs(c: Context<AppEnv>, b: StandBody) {
  const s = c.get("session")!;
  const db = c.get("db");
  if (b.destinationType === "survey" && b.surveyId) {
    const [sv] = await db.select({ id: surveys.id }).from(surveys).where(and(eq(surveys.id, b.surveyId), eq(surveys.customerId, s.customer.id)));
    if (!sv) throw new HttpError(422, "validation_error", "invalid_input", "استبيان غير موجود", "surveyId");
  }
  if (b.holderId) {
    const [u] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, b.holderId), eq(users.customerId, s.customer.id)));
    if (!u) throw new HttpError(422, "validation_error", "invalid_input", "الموظف غير موجود في فريقك", "holderId");
  }
}

const columns = (b: StandBody) => ({
  name: b.name,
  type: b.type,
  destinationType: b.destinationType,
  surveyId: b.destinationType === "survey" ? b.surveyId : null,
  destinationUrl: b.destinationType === "url" ? b.destinationUrl : null,
  location: b.location || null,
  holderId: b.holderId,
});

async function loadStand(c: Context<AppEnv>) {
  const s = c.get("session")!;
  const db = c.get("db");
  const id = c.req.param("id")!;
  if (!uuid.safeParse(id).success) throw notFound("الاستاند");
  const [st] = await db.select().from(stands).where(and(eq(stands.id, id), eq(stands.customerId, s.customer.id)));
  if (!st) throw notFound("الاستاند");
  const actor = await actorOf(db, s);
  const visible = visibleIds(actor, "stand");
  if (visible !== "ALL" && !visible.has(st.id)) throw notFound("الاستاند");
  return { s, db, st, actor };
}

/** Day keys (YYYY-MM-DD) from `from` to `to` in a time zone, oldest first. */
function days(from: Date, to: Date, tz: string) {
  const key = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  const out: string[] = [];
  const last = key(to);
  for (let cur = new Date(`${key(from)}T12:00:00Z`), i = 0; i < 400; i++, cur = new Date(cur.getTime() + DAY)) {
    const k = cur.toISOString().slice(0, 10);
    out.push(k);
    if (k >= last) break;
  }
  return out;
}

const rangeQuery = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
});

export const standRoutes = new Hono<AppEnv>()
  .use("/stands", requireAuth)
  .use("/stands/*", requireAuth)

  .get("/stands", async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const visible = visibleIds(await actorOf(db, s), "stand");
    if (visible !== "ALL" && visible.size === 0) return c.json({ stands: [] });
    const since = new Date(Date.now() - 30 * DAY);
    const rows = await db
      .select({
        st: stands,
        surveyName: surveys.name,
        holderName: users.name,
        reads: sql<number>`(select count(*)::int from ${standClicks} k where k.stand_id = ${stands}.id)`,
        reads30: sql<number>`(select count(*)::int from ${standClicks} k where k.stand_id = ${stands}.id and k.at >= ${since.toISOString()})`,
        lastReadAt: sql<string | null>`(select max(k.at) from ${standClicks} k where k.stand_id = ${stands}.id)`,
      })
      .from(stands)
      .leftJoin(surveys, eq(surveys.id, stands.surveyId))
      .leftJoin(users, eq(users.id, stands.holderId))
      .where(and(eq(stands.customerId, s.customer.id), visible === "ALL" ? undefined : inArray(stands.id, [...visible])))
      .orderBy(asc(stands.createdAt));
    return c.json({
      stands: rows.map((r) => ({
        id: r.st.id,
        pubId: r.st.pubId,
        code: r.st.code,
        name: r.st.name,
        type: r.st.type,
        destinationType: r.st.destinationType,
        surveyId: r.st.surveyId,
        surveyName: r.surveyName,
        destinationUrl: r.st.destinationUrl,
        location: r.st.location,
        holderId: r.st.holderId,
        holderName: r.holderName,
        active: r.st.active,
        assignedAt: r.st.assignedAt,
        reads: r.reads,
        reads30: r.reads30,
        lastReadAt: r.lastReadAt,
      })),
    });
  })

  /** The owner registers a stand (assigning stands after a store purchase uses the same record). */
  .post("/stands", async (c) => {
    const s = c.get("session")!;
    if (s.user.role !== "owner") throw forbidden();
    const db = c.get("db");
    const body = standBodySchema.parse(await c.req.json());
    await checkRefs(c, body);
    await requireRoom(c, "stands");
    for (let i = 0; ; i++) {
      try {
        const [st] = await db
          .insert(stands)
          .values({ ...columns(body), pubId: newPubId("STD"), code: newCode(), customerId: s.customer.id })
          .returning();
        await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "stand.created", target: st!.id });
        return c.json({ stand: st }, 201);
      } catch (e) {
        const code = (e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
        if (code !== "23505" || i >= 4) throw e;
      }
    }
  })

  /** Editing a stand is mostly changing where it points: no reprint needed. */
  .put("/stands/:id", async (c) => {
    const { s, db, st, actor } = await loadStand(c);
    requirePermission(actor, "stand.url.edit", "stand", st.id);
    const body = standBodySchema.parse(await c.req.json());
    await checkRefs(c, body);
    const [u] = await db.update(stands).set({ ...columns(body), updatedAt: new Date() }).where(eq(stands.id, st.id)).returning();
    const moved = st.surveyId !== u!.surveyId || st.destinationUrl !== u!.destinationUrl;
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: moved ? "stand.destination" : "stand.updated", target: st.id });
    return c.json({ stand: u });
  })

  .patch("/stands/:id/status", async (c) => {
    const { s, db, st, actor } = await loadStand(c);
    requirePermission(actor, "stand.url.edit", "stand", st.id);
    const { active } = z.object({ active: z.boolean() }).parse(await c.req.json());
    await db.update(stands).set({ active, updatedAt: new Date() }).where(eq(stands.id, st.id));
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: active ? "stand.enabled" : "stand.disabled", target: st.id });
    return c.json({ active });
  })

  .delete("/stands/:id", async (c) => {
    const { s, db, st } = await loadStand(c);
    if (s.user.role !== "owner") throw forbidden();
    await db.delete(stands).where(eq(stands.id, st.id));
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "stand.deleted", target: st.id, details: { name: st.name, code: st.code } });
    return c.body(null, 204);
  })

  /** Reads over a period, by day (organization's time zone), by stand and by channel. */
  .get("/stands-analytics", requireAuth, async (c) => {
    const s = c.get("session")!;
    const db = c.get("db");
    const q = rangeQuery.parse(c.req.query());
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 29 * DAY);
    if (from > to || to.getTime() - from.getTime() > 366 * DAY) throw new HttpError(422, "validation_error", "invalid_input", "الفترة غير صحيحة", "from");
    const allowed = allowedIds(await actorOf(db, s), "stand.analytics.view", "stand");
    const own = await db
      .select({ id: stands.id, name: stands.name, code: stands.code, type: stands.type, active: stands.active, location: stands.location })
      .from(stands)
      .where(and(eq(stands.customerId, s.customer.id), allowed === "ALL" ? undefined : inArray(stands.id, allowed.size ? [...allowed] : ["00000000-0000-0000-0000-000000000000"])));
    const ids = own.map((x) => x.id);
    const tz = s.customer.timezone;
    const inRange = and(inArray(standClicks.standId, ids.length ? ids : ["00000000-0000-0000-0000-000000000000"]), gte(standClicks.at, from), lte(standClicks.at, to));
    const day = sql<string>`to_char(${standClicks.at} at time zone ${tz}, 'YYYY-MM-DD')`;
    const [byDay, byStand, byChannel] = await inOrder([
      db.select({ day, n: sql<number>`count(*)::int` }).from(standClicks).where(inRange).groupBy(sql`1`),
      db.select({ id: standClicks.standId, n: sql<number>`count(*)::int` }).from(standClicks).where(inRange).groupBy(standClicks.standId),
      db.select({ channel: standClicks.channel, n: sql<number>`count(*)::int` }).from(standClicks).where(inRange).groupBy(standClicks.channel),
    ]);
    const perDay = new Map(byDay.map((r) => [r.day, r.n]));
    const timeline = days(from, to, tz).map((d) => ({ date: d, count: perDay.get(d) ?? 0 }));
    const total = byStand.reduce((a, r) => a + r.n, 0);
    const perStand = new Map(byStand.map((r) => [r.id, r.n]));
    const ranking = own.map((x) => ({ ...x, reads: perStand.get(x.id) ?? 0 })).sort((a, b) => b.reads - a.reads || a.name.localeCompare(b.name));
    return c.json({
      total,
      activeStands: own.filter((x) => x.active).length,
      standsCount: own.length,
      avgPerDay: timeline.length ? Math.round((total / timeline.length) * 10) / 10 : 0,
      top: ranking[0]?.reads ? ranking[0] : null,
      timeline,
      ranking,
      channels: Object.fromEntries(byChannel.map((r) => [r.channel, r.n])),
    });
  });

/**
 * Public: what an NFC tap or QR scan opens. Records the read, then sends the
 * visitor to the stand's current destination. Changing the destination never
 * changes this link, so printed stands keep working.
 */
export const standRedirect = (db: Db) =>
  new Hono().get("/t/:code", async (c) => {
    const code = c.req.param("code").toLowerCase();
    if (!/^[a-z0-9]{4,16}$/.test(code)) return c.redirect("/stand-off", 302);
    const [found] = await db
      .select({ st: stands, suspendedAt: customers.suspendedAt })
      .from(stands)
      .innerJoin(customers, eq(customers.id, stands.customerId))
      .where(eq(stands.code, code));
    const st = found?.st;
    if (!st || !st.active || found.suspendedAt) return c.redirect("/stand-off", 302);
    const channel = toChannel(c.req.query("c"));
    if (!BOT.test(c.req.header("user-agent") ?? "")) await db.insert(standClicks).values({ standId: st.id, channel });
    if (st.destinationType === "url" && st.destinationUrl) return c.redirect(st.destinationUrl, 302);
    if (st.surveyId) {
      const [link] = await db.select({ code: shareLinks.code }).from(shareLinks).where(eq(shareLinks.surveyId, st.surveyId)).orderBy(desc(shareLinks.createdAt)).limit(1);
      if (link) return c.redirect(`/s/${encodeURIComponent(link.code)}?source=${channel === "link" ? "LINK" : channel.toUpperCase()}`, 302);
    }
    return c.redirect("/stand-off", 302);
  });
