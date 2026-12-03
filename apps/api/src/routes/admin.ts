import type { GoogleConfig } from "../lib/google.js";
import type { PaymobConfig } from "../lib/paymob.js";
import { emailConfig, trySend } from "../lib/email.js";
import { adminCount, audit, isPlatformAdmin } from "../lib/admin.js";
import { platformSettingsSchema, STORE_PRODUCTS, storeProductUpdateSchema } from "@tapioo/shared";
import { getSettings, saveSettings } from "../lib/settings.js";
import { storeCatalog } from "./store.js";
import { planUpdateSchema } from "@tapioo/shared";
import { entitlementsOf, usageOf } from "../lib/plan.js";
import { inOrder } from "../lib/in-order.js";
import { STAND_TYPES } from "@tapioo/shared";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { adminAudit, alertLogs, customers, googleLocations, notifications, storeProducts, orders, results, sessions, standClicks, stands, surveys, users } from "../db/schema.js";
import type { AppEnv } from "../lib/env.js";
import { HttpError, notFound } from "../lib/errors.js";
import { newCode } from "./stands.js";
import { newPubId } from "./surveys.js";

const DAY = 86_400_000;
const PAGE = 25;
const uuid = z.uuid();

/** Non-admins get a plain 404, so the admin area doesn't advertise itself. */
const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const s = c.get("session");
  if (!s || !isPlatformAdmin(s.user.email)) throw notFound("المسار");
  await next();
});

const adminOf = (c: Context<AppEnv>) => {
  const s = c.get("session")!;
  return { id: s.user.id, email: s.user.email, customerId: s.customer.id };
};

const idParam = (c: Context<AppEnv>, what: string) => {
  const id = c.req.param("id") ?? "";
  if (!uuid.safeParse(id).success) throw notFound(what);
  return id;
};

const pageQuery = z.object({
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

const like = (q: string) => `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;

/** Orders an admin may move by hand. Payment states only ever come from Paymob. */
const ORDER_MOVES: Record<string, string[]> = {
  paid: ["shipped", "cancelled"],
  awaiting_payment: ["cancelled"],
  failed: ["cancelled"],
};

export interface AdminOptions {
  google?: GoogleConfig;
  paymob?: PaymobConfig;
  cronSecret?: string;
}

const userStatusBody = z.object({ status: z.enum(["active", "disabled"]) });
const announcementBody = z.object({
  title: z.string().trim().min(3, { error: "اكتب عنوانًا للإعلان" }).max(80),
  body: z.string().trim().min(3, { error: "اكتب نص الإعلان" }).max(500),
  /** null = every account. */
  customerId: z.uuid().nullable().default(null),
});

export const adminRoutes = (opts: AdminOptions = {}) => new Hono<AppEnv>()
  .use("/admin/*", requireAdmin)

  .get("/admin/stats", async (c) => {
    const db = c.get("db");
    const d30 = new Date(Date.now() - 30 * DAY);
    const d7 = new Date(Date.now() - 7 * DAY);
    // Raw sql params must be strings: postgres-js won't serialise a Date it can't type.
    const t30 = sql`${d30.toISOString()}::timestamptz`;
    const t7 = sql`${d7.toISOString()}::timestamptz`;
    const [[cust], [usr], [srv], [res], [ord], [std]] = await inOrder([
      db
        .select({
          total: count(),
          new7: sql<number>`count(*) filter (where ${customers.createdAt} >= ${t7})`.mapWith(Number),
          new30: sql<number>`count(*) filter (where ${customers.createdAt} >= ${t30})`.mapWith(Number),
          suspended: sql<number>`count(*) filter (where ${customers.suspendedAt} is not null)`.mapWith(Number),
        })
        .from(customers),
      db.select({ total: count() }).from(users),
      db
        .select({ total: count(), live: sql<number>`count(*) filter (where ${surveys.status} = 'LAUNCHING')`.mapWith(Number) })
        .from(surveys),
      db
        .select({ total: count(), last30: sql<number>`count(*) filter (where ${results.submittedAt} >= ${t30})`.mapWith(Number) })
        .from(results),
      db
        .select({
          paid: sql<number>`count(*) filter (where ${orders.status} in ('paid','shipped'))`.mapWith(Number),
          toShip: sql<number>`count(*) filter (where ${orders.status} = 'paid')`.mapWith(Number),
          revenue: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.status} in ('paid','shipped')), 0)`.mapWith(Number),
          revenue30: sql<number>`coalesce(sum(${orders.total}) filter (where ${orders.status} in ('paid','shipped') and ${orders.paidAt} >= ${t30}), 0)`.mapWith(Number),
        })
        .from(orders),
      db.select({ total: count(), active: sql<number>`count(*) filter (where ${stands.active})`.mapWith(Number) }).from(stands),
    ]);
    // Sign-ups per day for the last 30 days (UTC days are close enough for a trend line).
    const signups = await db
      .select({ day: sql<string>`to_char(${customers.createdAt} at time zone 'Africa/Cairo', 'YYYY-MM-DD')`, n: count() })
      .from(customers)
      .where(gte(customers.createdAt, d30))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    const cairoDay = (col: unknown) => sql<string>`to_char(${col} at time zone 'Africa/Cairo', 'YYYY-MM-DD')`;
    const responsesByDay = await db
      .select({ day: cairoDay(results.submittedAt), n: count() })
      .from(results)
      .where(gte(results.submittedAt, d30))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    const revenueByDay = await db
      .select({ day: cairoDay(orders.paidAt), n: sql<number>`coalesce(sum(${orders.total}), 0)`.mapWith(Number) })
      .from(orders)
      .where(and(gte(orders.paidAt, d30), inArray(orders.status, ["paid", "shipped"])))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    const topAccounts = await db
      .select({ id: customers.id, name: customers.orgNameAr, n: count() })
      .from(results)
      .innerJoin(customers, eq(customers.id, results.customerId))
      .where(gte(results.submittedAt, d30))
      .groupBy(customers.id, customers.orgNameAr)
      .orderBy(desc(count()))
      .limit(5);
    return c.json({
      responsesByDay,
      revenueByDay,
      topAccounts,
      customers: cust,
      users: usr!.total,
      surveys: srv,
      responses: res,
      orders: ord,
      stands: std,
      signups,
    });
  })

  .get("/admin/customers", async (c) => {
    const db = c.get("db");
    const { q, page, status } = pageQuery.extend({ status: z.enum(["all", "active", "suspended"]).default("all") }).parse(c.req.query());
    const where: SQL[] = [];
    if (q) {
      const owners = db.select({ id: users.customerId }).from(users).where(ilike(users.email, like(q)));
      where.push(or(ilike(customers.orgNameAr, like(q)), ilike(customers.orgNameEn, like(q)), inArray(customers.id, owners))!);
    }
    if (status === "suspended") where.push(isNotNull(customers.suspendedAt));
    if (status === "active") where.push(isNull(customers.suspendedAt));
    const cond = where.length ? and(...where) : undefined;
    const [[total], rows] = await inOrder([
      db.select({ n: count() }).from(customers).where(cond),
      db
        .select({
          id: customers.id,
          orgNameAr: customers.orgNameAr,
          orgNameEn: customers.orgNameEn,
          plan: customers.plan,
          city: customers.city,
          createdAt: customers.createdAt,
          suspendedAt: customers.suspendedAt,
          // Written out by hand: drizzle drops table names in a one-table select, which breaks correlated subqueries.
          ownerEmail: sql<string | null>`(select u.email from users u where u.customer_id = "customers"."id" and u.role = 'owner' order by u.created_at limit 1)`,
          users: sql<number>`(select count(*) from users u where u.customer_id = "customers"."id")`.mapWith(Number),
          surveys: sql<number>`(select count(*) from surveys s where s.customer_id = "customers"."id")`.mapWith(Number),
          responses: sql<number>`(select count(*) from results r where r.customer_id = "customers"."id")`.mapWith(Number),
        })
        .from(customers)
        .where(cond)
        .orderBy(desc(customers.createdAt))
        .limit(PAGE)
        .offset((page - 1) * PAGE),
    ]);
    return c.json({ customers: rows, total: total!.n, page, pageSize: PAGE });
  })

  .get("/admin/customers/:id", async (c) => {
    const db = c.get("db");
    const id = idParam(c, "الحساب");
    const [cust] = await db.select().from(customers).where(eq(customers.id, id));
    if (!cust) throw notFound("الحساب");
    const [members, srv, ord, std, [res]] = await inOrder([
      db
        .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, role: users.role, status: users.status, createdAt: users.createdAt })
        .from(users)
        .where(eq(users.customerId, id))
        .orderBy(users.createdAt),
      db
        .select({ id: surveys.id, pubId: surveys.pubId, name: surveys.name, status: surveys.status, createdAt: surveys.createdAt })
        .from(surveys)
        .where(eq(surveys.customerId, id))
        .orderBy(desc(surveys.createdAt))
        .limit(50),
      db
        .select({ id: orders.id, pubId: orders.pubId, status: orders.status, total: orders.total, createdAt: orders.createdAt })
        .from(orders)
        .where(eq(orders.customerId, id))
        .orderBy(desc(orders.createdAt))
        .limit(50),
      db
        .select({ id: stands.id, code: stands.code, name: stands.name, type: stands.type, active: stands.active })
        .from(stands)
        .where(eq(stands.customerId, id))
        .orderBy(desc(stands.createdAt))
        .limit(100),
      db
        .select({ total: count(), last: sql<string | null>`max(${results.submittedAt})` })
        .from(results)
        .where(eq(results.customerId, id)),
    ]);
    return c.json({
      customer: {
        id: cust.id,
        orgNameAr: cust.orgNameAr,
        orgNameEn: cust.orgNameEn,
        sector: cust.sector,
        city: cust.city,
        country: cust.country,
        plan: cust.plan,
        createdAt: cust.createdAt,
        suspendedAt: cust.suspendedAt,
        suspendReason: cust.suspendReason,
      },
      // The admin's overrides as stored, what they add up to, and how much is in use.
      overrides: { features: cust.featureFlags, limits: cust.limits },
      entitlements: entitlementsOf(cust),
      usage: await usageOf(db, id),
      members,
      surveys: srv,
      orders: ord,
      stands: std,
      responses: { total: res!.total, last: res!.last },
    });
  })

  .post("/admin/customers/:id/suspend", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "الحساب");
    const { reason } = z.object({ reason: z.string().trim().min(3, { error: "اكتب سبب الإيقاف" }).max(300) }).parse(await c.req.json());
    if (id === admin.customerId)
      throw new HttpError(409, "conflict", "own_account", "لا يمكنك إيقاف حساب منشأتك أنت");
    const [row] = await db
      .update(customers)
      .set({ suspendedAt: new Date(), suspendReason: reason, updatedAt: new Date() })
      .where(and(eq(customers.id, id), isNull(customers.suspendedAt)))
      .returning({ id: customers.id, name: customers.orgNameAr });
    if (!row) {
      const [exists] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, id));
      if (!exists) throw notFound("الحساب");
      throw new HttpError(409, "conflict", "already_suspended", "الحساب موقوف أصلًا");
    }
    // Sign everyone in that organisation out now, not when their session expires.
    await db.delete(sessions).where(inArray(sessions.userId, db.select({ id: users.id }).from(users).where(eq(users.customerId, id))));
    await audit(db, c, admin, { action: "customer.suspended", targetType: "customer", targetId: id, details: { name: row.name, reason } });
    return c.json({ ok: true });
  })

  .put("/admin/customers/:id/plan", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "الحساب");
    const body = planUpdateSchema.parse(await c.req.json());
    const [before] = await db.select().from(customers).where(eq(customers.id, id));
    if (!before) throw notFound("الحساب");
    await db
      .update(customers)
      .set({ plan: body.plan, featureFlags: body.features, limits: body.limits, updatedAt: new Date() })
      .where(eq(customers.id, id));
    await audit(db, c, admin, {
      action: "customer.plan_changed",
      targetType: "customer",
      targetId: id,
      details: { name: before.orgNameAr, from: before.plan, to: body.plan, features: body.features, limits: body.limits },
    });
    return c.json({ ok: true });
  })

  .post("/admin/customers/:id/reactivate", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "الحساب");
    const [row] = await db
      .update(customers)
      .set({ suspendedAt: null, suspendReason: null, updatedAt: new Date() })
      .where(and(eq(customers.id, id), isNotNull(customers.suspendedAt)))
      .returning({ id: customers.id, name: customers.orgNameAr });
    if (!row) {
      const [exists] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, id));
      if (!exists) throw notFound("الحساب");
      throw new HttpError(409, "conflict", "not_suspended", "الحساب غير موقوف");
    }
    await audit(db, c, admin, { action: "customer.reactivated", targetType: "customer", targetId: id, details: { name: row.name } });
    return c.json({ ok: true });
  })

  .get("/admin/orders", async (c) => {
    const db = c.get("db");
    const { q, page, status } = pageQuery
      .extend({ status: z.enum(["all", "awaiting_payment", "paid", "failed", "shipped", "cancelled"]).default("all") })
      .parse(c.req.query());
    const where: SQL[] = [];
    if (status !== "all") where.push(eq(orders.status, status));
    if (q) where.push(or(ilike(orders.pubId, like(q)), ilike(customers.orgNameAr, like(q)), sql`${orders.shipping}->>'phone' ilike ${like(q)}`)!);
    const cond = where.length ? and(...where) : undefined;
    const [[total], rows] = await inOrder([
      db.select({ n: count() }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(cond),
      db
        .select({
          id: orders.id,
          pubId: orders.pubId,
          customerId: orders.customerId,
          customer: customers.orgNameAr,
          items: orders.items,
          customDesign: orders.customDesign,
          googleUrl: orders.googleUrl,
          shipping: orders.shipping,
          total: orders.total,
          currency: orders.currency,
          status: orders.status,
          paidAt: orders.paidAt,
          createdAt: orders.createdAt,
        })
        .from(orders)
        .innerJoin(customers, eq(customers.id, orders.customerId))
        .where(cond)
        .orderBy(desc(orders.createdAt))
        .limit(PAGE)
        .offset((page - 1) * PAGE),
    ]);
    return c.json({ orders: rows, total: total!.n, page, pageSize: PAGE });
  })

  .patch("/admin/orders/:id", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "الطلب");
    const { status } = z.object({ status: z.enum(["shipped", "cancelled"]) }).parse(await c.req.json());
    const [o] = await db.select().from(orders).where(eq(orders.id, id));
    if (!o) throw notFound("الطلب");
    if (!ORDER_MOVES[o.status]?.includes(status))
      throw new HttpError(409, "conflict", "bad_transition", "لا يمكن نقل الطلب لهذه الحالة من حالته الحالية");
    // The status check in WHERE stops two admins moving the same order at once.
    const [row] = await db
      .update(orders)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(orders.id, id), eq(orders.status, o.status)))
      .returning({ id: orders.id });
    if (!row) throw new HttpError(409, "conflict", "changed", "تغيّرت حالة الطلب، حدّث الصفحة");
    await audit(db, c, admin, { action: `order.${status}`, targetType: "order", targetId: id, details: { pubId: o.pubId, from: o.status } });
    let emailed = false;
    if (status === "shipped" && o.createdBy) {
      const [u] = await db.select({ email: users.email, name: users.name }).from(users).where(eq(users.id, o.createdBy));
      if (u)
        emailed = await trySend({
          to: u.email,
          subject: `طلبك ${o.pubId} اتشحن`,
          text: `أهلًا ${u.name}،\n\nطلبك رقم ${o.pubId} من متجر تابيو اتشحن وفي الطريق لعنوان ${o.shipping.city}.\n\nهيتواصل معاك المندوب على ${o.shipping.phone} قبل التوصيل.`,
        });
    }
    return c.json({ ok: true, emailed });
  })

  .get("/admin/stands", async (c) => {
    const db = c.get("db");
    const { q, page } = pageQuery.parse(c.req.query());
    const cond = q ? or(ilike(stands.code, like(q)), ilike(stands.name, like(q)), ilike(customers.orgNameAr, like(q))) : undefined;
    const reads = db
      .select({ standId: standClicks.standId, n: count().as("n") })
      .from(standClicks)
      .groupBy(standClicks.standId)
      .as("reads");
    const [[total], rows] = await inOrder([
      db.select({ n: count() }).from(stands).innerJoin(customers, eq(customers.id, stands.customerId)).where(cond),
      db
        .select({
          id: stands.id,
          code: stands.code,
          name: stands.name,
          type: stands.type,
          active: stands.active,
          customerId: stands.customerId,
          customer: customers.orgNameAr,
          reads: sql<number>`coalesce(${reads.n}, 0)`.mapWith(Number),
          createdAt: stands.createdAt,
        })
        .from(stands)
        .innerJoin(customers, eq(customers.id, stands.customerId))
        .leftJoin(reads, eq(reads.standId, stands.id))
        .where(cond)
        .orderBy(desc(stands.createdAt))
        .limit(PAGE)
        .offset((page - 1) * PAGE),
    ]);
    return c.json({ stands: rows, total: total!.n, page, pageSize: PAGE });
  })

  /**
   * Makes stand codes for an account, e.g. for stands printed and shipped with an order.
   * They start with no destination; the account picks a survey for each one on its stands page.
   */
  .post("/admin/stands", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const body = z
      .object({
        customerId: z.uuid({ error: "اختر الحساب" }),
        type: z.enum(STAND_TYPES, { error: "اختر نوع الاستاند" }),
        name: z.string().trim().min(1, { error: "اكتب اسمًا للاستاند" }).max(60),
        quantity: z.number().int().min(1).max(50).default(1),
      })
      .parse(await c.req.json());
    const [cust] = await db.select({ id: customers.id, name: customers.orgNameAr }).from(customers).where(eq(customers.id, body.customerId));
    if (!cust) throw new HttpError(422, "validation_error", "invalid_input", "الحساب غير موجود", "customerId");
    const made: { id: string; code: string; name: string }[] = [];
    for (let n = 1; n <= body.quantity; n++) {
      const name = body.quantity > 1 ? `${body.name} ${n}` : body.name;
      for (let i = 0; ; i++) {
        try {
          const [row] = await db
            .insert(stands)
            .values({ pubId: newPubId("STD"), code: newCode(), customerId: cust.id, name, type: body.type, destinationType: "survey" })
            .returning({ id: stands.id, code: stands.code, name: stands.name });
          made.push(row!);
          break;
        } catch (e) {
          const code = (e as { cause?: { code?: string } }).cause?.code ?? (e as { code?: string }).code;
          if (code !== "23505" || i >= 4) throw e;
        }
      }
    }
    await audit(db, c, admin, {
      action: "stand.created",
      targetType: "customer",
      targetId: cust.id,
      details: { name: cust.name, codes: made.map((m) => m.code), type: body.type },
    });
    return c.json({ stands: made }, 201);
  })

  /** Moves a stand to another account. Its code stays, so the printed stand keeps working. */
  .patch("/admin/stands/:id", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "الاستاند");
    const body = z.object({ customerId: z.uuid().optional(), active: z.boolean().optional() }).parse(await c.req.json());
    const [st] = await db.select().from(stands).where(eq(stands.id, id));
    if (!st) throw notFound("الاستاند");
    const set: Partial<typeof stands.$inferInsert> = { updatedAt: new Date() };
    if (body.customerId && body.customerId !== st.customerId) {
      const [cust] = await db.select({ id: customers.id }).from(customers).where(eq(customers.id, body.customerId));
      if (!cust) throw new HttpError(422, "validation_error", "invalid_input", "الحساب غير موجود", "customerId");
      // The old account's survey, holder and link mean nothing to the new one.
      Object.assign(set, { customerId: cust.id, surveyId: null, holderId: null, destinationType: "survey", destinationUrl: null, assignedAt: new Date() });
    }
    if (body.active !== undefined) set.active = body.active;
    await db.update(stands).set(set).where(eq(stands.id, id));
    await audit(db, c, admin, {
      action: set.customerId ? "stand.reassigned" : "stand.updated",
      targetType: "stand",
      targetId: id,
      details: { code: st.code, from: st.customerId, ...body },
    });
    return c.json({ ok: true });
  })

  .get("/admin/store/products", async (c) => {
    const { products } = await storeCatalog(c.get("db"));
    return c.json({ products });
  })

  .put("/admin/store/products/:productId", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const productId = c.req.param("productId");
    const product = STORE_PRODUCTS.find((p) => p.id === productId);
    if (!product) throw notFound("المنتج");
    const body = storeProductUpdateSchema.parse(await c.req.json());
    const { products } = await storeCatalog(db);
    const before = products.find((p) => p.id === productId)!;
    await db
      .insert(storeProducts)
      .values({ productId, price: body.price, active: body.active })
      .onConflictDoUpdate({ target: storeProducts.productId, set: { price: body.price, active: body.active, updatedAt: new Date() } });
    await audit(db, c, admin, {
      action: "store.product_updated",
      targetType: "product",
      targetId: productId,
      details: { productId, from: { price: before.price, active: before.active }, to: body },
    });
    return c.json({ ok: true });
  })

  .get("/admin/audit", async (c) => {
    const { page } = pageQuery.parse(c.req.query());
    const rows = await c
      .get("db")
      .select()
      .from(adminAudit)
      .orderBy(desc(adminAudit.at))
      .limit(50)
      .offset((page - 1) * 50);
    return c.json({ entries: rows, page });
  })
  .get("/admin/settings", async (c) => c.json(await getSettings(c.get("db"))))

  .put("/admin/settings", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const body = platformSettingsSchema.parse(await c.req.json());
    const before = await getSettings(db);
    await saveSettings(db, body);
    // Only what changed goes in the log.
    const changed = (Object.keys(body) as (keyof typeof body)[]).filter((k) => JSON.stringify(body[k]) !== JSON.stringify(before[k]));
    await audit(db, c, admin, {
      action: "settings.updated",
      targetType: "platform",
      details: Object.fromEntries(changed.map((k) => [k, { from: before[k], to: body[k] }])),
    });
    return c.json(body);
  })

  .get("/admin/users", async (c) => {
    const db = c.get("db");
    const { q, page } = pageQuery.parse(c.req.query());
    const cond = q ? or(ilike(users.email, like(q)), ilike(users.name, like(q)), ilike(customers.orgNameAr, like(q))) : undefined;
    const [[total], rows] = await inOrder([
      db.select({ n: count() }).from(users).innerJoin(customers, eq(customers.id, users.customerId)).where(cond),
      db
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          status: users.status,
          customerId: users.customerId,
          customer: customers.orgNameAr,
          createdAt: users.createdAt,
          lastSeen: sql<string | null>`(select max(s.created_at) from sessions s where s.user_id = "users"."id")`,
        })
        .from(users)
        .innerJoin(customers, eq(customers.id, users.customerId))
        .where(cond)
        .orderBy(desc(users.createdAt))
        .limit(PAGE)
        .offset((page - 1) * PAGE),
    ]);
    return c.json({ users: rows, total: total!.n, page, pageSize: PAGE });
  })

  .patch("/admin/users/:id", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "المستخدم");
    const { status } = userStatusBody.parse(await c.req.json());
    if (id === admin.id) throw new HttpError(409, "conflict", "own_user", "لا يمكنك إيقاف حسابك أنت");
    const [u] = await db.update(users).set({ status, updatedAt: new Date() }).where(eq(users.id, id)).returning({ email: users.email });
    if (!u) throw notFound("المستخدم");
    if (status === "disabled") await db.delete(sessions).where(eq(sessions.userId, id));
    await audit(db, c, admin, { action: `user.${status === "disabled" ? "disabled" : "enabled"}`, targetType: "user", targetId: id, details: { email: u.email } });
    return c.json({ ok: true });
  })

  .post("/admin/users/:id/sign-out", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const id = idParam(c, "المستخدم");
    const [u] = await db.select({ email: users.email }).from(users).where(eq(users.id, id));
    if (!u) throw notFound("المستخدم");
    const gone = await db.delete(sessions).where(eq(sessions.userId, id)).returning({ id: sessions.id });
    await audit(db, c, admin, { action: "user.signed_out", targetType: "user", targetId: id, details: { email: u.email, sessions: gone.length } });
    return c.json({ ok: true, sessions: gone.length });
  })

  /** Which integrations have their keys, and whether the database answers. Never returns a key. */
  .get("/admin/system", async (c) => {
    const db = c.get("db");
    const t0 = Date.now();
    let dbOk = true;
    try {
      await db.execute(sql`select 1`);
    } catch {
      dbOk = false;
    }
    const dbMs = Date.now() - t0;
    const [lastAlert] = await db.select({ at: sql<string | null>`max(${alertLogs.createdAt})` }).from(alertLogs);
    const [lastSync] = await db.select({ at: sql<string | null>`max(${googleLocations.lastSyncAt})` }).from(googleLocations);
    return c.json({
      integrations: {
        ai: !!c.get("ai"),
        email: !!emailConfig().mailer,
        google: !!opts.google,
        paymob: !!opts.paymob,
        cron: !!opts.cronSecret,
      },
      database: { ok: dbOk, ms: dbMs },
      lastAlertAt: lastAlert?.at ?? null,
      lastGoogleSyncAt: lastSync?.at ?? null,
      admins: adminCount(),
    });
  })

  /** In-app notice to every user of one account or of all accounts. No email is sent. */
  .post("/admin/announcements", async (c) => {
    const db = c.get("db");
    const admin = adminOf(c);
    const body = announcementBody.parse(await c.req.json());
    const target = db
      .select({ id: users.id })
      .from(users)
      .innerJoin(customers, eq(customers.id, users.customerId))
      .where(and(eq(users.status, "active"), isNull(customers.suspendedAt), body.customerId ? eq(users.customerId, body.customerId) : undefined));
    const people = await target;
    if (!people.length) throw new HttpError(422, "validation_error", "no_recipients", "لا يوجد مستخدمون نشطون في هذا الاختيار");
    for (let i = 0; i < people.length; i += 500)
      await db.insert(notifications).values(
        people.slice(i, i + 500).map((p) => ({ userId: p.id, type: "announcement", payload: { title: body.title, body: body.body } })),
      );
    await audit(db, c, admin, {
      action: "announcement.sent",
      targetType: body.customerId ? "customer" : "platform",
      targetId: body.customerId ?? undefined,
      details: { title: body.title, recipients: people.length },
    });
    return c.json({ ok: true, recipients: people.length }, 201);
  });
