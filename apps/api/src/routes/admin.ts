import { inOrder } from "../lib/in-order.js";
import { STAND_TYPES } from "@tapioo/shared";
import { and, count, desc, eq, gte, ilike, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { adminAudit, customers, orders, results, sessions, standClicks, stands, surveys, users } from "../db/schema.js";
import { audit, isPlatformAdmin } from "../lib/admin.js";
import { trySend } from "../lib/email.js";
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

export const adminRoutes = new Hono<AppEnv>()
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
    return c.json({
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
  });
