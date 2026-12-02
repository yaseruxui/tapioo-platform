import { checkoutSchema, quote, STORE_PRODUCTS, STORE_RULES } from "@tapioo/shared";
import { and, desc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { orders } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { createIntention, verifyTransactionHmac, type PaymobConfig } from "../lib/paymob.js";
import { requireAuth } from "./auth.js";
import { newPubId } from "./surveys.js";

const view = (o: typeof orders.$inferSelect) => ({
  id: o.id,
  pubId: o.pubId,
  items: o.items,
  customDesign: o.customDesign,
  googleUrl: o.googleUrl,
  shipping: o.shipping,
  subtotal: o.subtotal,
  discount: o.discount,
  designFee: o.designFee,
  shippingFee: o.shippingFee,
  total: o.total,
  currency: o.currency,
  status: o.status,
  paidAt: o.paidAt,
  createdAt: o.createdAt,
});

export const storeRoutes = (paymob: PaymobConfig | undefined, fetchImpl: typeof fetch = fetch) =>
  new Hono<AppEnv>()
    .use("/store/catalog", requireAuth)
    .use("/store/orders", requireAuth)
    .use("/store/orders/*", requireAuth)

    .get("/store/catalog", (c) => c.json({ products: STORE_PRODUCTS, rules: STORE_RULES, currency: "EGP", paymentsEnabled: !!paymob }))

    .get("/store/orders", async (c) => {
      const s = c.get("session")!;
      if (s.user.role !== "owner") throw forbidden();
      const rows = await c.get("db").select().from(orders).where(eq(orders.customerId, s.customer.id)).orderBy(desc(orders.createdAt)).limit(100);
      return c.json({ orders: rows.map(view) });
    })

    .get("/store/orders/:id", async (c) => {
      const s = c.get("session")!;
      if (s.user.role !== "owner") throw forbidden();
      const id = c.req.param("id");
      if (!z.uuid().safeParse(id).success) throw notFound("الطلب");
      const [o] = await c.get("db").select().from(orders).where(and(eq(orders.id, id), eq(orders.customerId, s.customer.id)));
      if (!o) throw notFound("الطلب");
      return c.json({ order: view(o) });
    })

    /** Creates the order at the server's own prices, then opens Paymob's checkout. */
    .post("/store/orders", async (c) => {
      const s = c.get("session")!;
      if (s.user.role !== "owner") throw forbidden();
      const db = c.get("db");
      const body = checkoutSchema.parse(await c.req.json());
      const q = quote(body.items, body.customDesign);
      const [o] = await db
        .insert(orders)
        .values({
          pubId: newPubId("ORD"),
          customerId: s.customer.id,
          createdBy: s.user.id,
          items: q.lines,
          customDesign: body.customDesign,
          googleUrl: body.googleUrl,
          shipping: body.shipping,
          subtotal: q.subtotal,
          discount: q.discount,
          designFee: q.designFee,
          shippingFee: q.shipping,
          total: q.total,
        })
        .returning();
      await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "order.created", target: o!.id });
      if (!paymob) return c.json({ order: view(o!), checkoutUrl: null, paymentsEnabled: false }, 201);

      const origin = new URL(c.req.url).origin;
      const [first, ...rest] = body.shipping.name.split(/\s+/);
      // Paymob checks that the item amounts add up to the total, so fees and discount go in as lines too.
      const lines = [
        ...q.lines.map((l) => ({ name: l.productId, amount: l.unit, quantity: l.qty })),
        ...(q.designFee ? [{ name: "custom_design", amount: q.designFee, quantity: 1 }] : []),
        ...(q.shipping ? [{ name: "shipping", amount: q.shipping, quantity: 1 }] : []),
      ];
      const items = q.discount ? [{ name: `order ${o!.pubId}`, amount: q.total, quantity: 1 }] : lines;
      try {
        const intent = await createIntention(
          paymob,
          {
            amountCents: q.total,
            items,
            billing: {
              first_name: first || "NA",
              last_name: rest.join(" ") || "NA",
              phone_number: body.shipping.phone,
              email: s.user.email,
              city: body.shipping.city,
              street: body.shipping.address,
              country: "EG",
            },
            specialReference: o!.id,
            redirectionUrl: `${origin}/store?order=${o!.id}`,
            notificationUrl: `${origin}/api/store/paymob/webhook`,
          },
          fetchImpl,
        );
        await db.update(orders).set({ paymobIntentionId: intent.intentionId, updatedAt: new Date() }).where(eq(orders.id, o!.id));
        return c.json({ order: view(o!), checkoutUrl: intent.checkoutUrl, paymentsEnabled: true }, 201);
      } catch (e) {
        console.error("paymob intention", e);
        throw new HttpError(502, "server_error", "payment_unavailable", "تعذّر بدء الدفع الآن. طلبك محفوظ، حاول مرة أخرى بعد قليل.");
      }
    })

    /**
     * Paymob's server-to-server callback. Trusted only with a valid HMAC, and
     * only when the paid amount matches the order. Safe to receive twice.
     */
    .post("/store/paymob/webhook", async (c) => {
      if (!paymob) return c.json({ ok: false }, 503);
      const hmac = c.req.query("hmac") ?? "";
      const payload = (await c.req.json().catch(() => null)) as { type?: string; obj?: Record<string, unknown> } | null;
      const obj = payload?.obj;
      if (!obj || !hmac || !verifyTransactionHmac(obj, hmac, paymob.hmacSecret)) return c.json({ ok: false }, 401);
      const ref = (obj.order as { merchant_order_id?: string } | undefined)?.merchant_order_id ?? "";
      if (!z.uuid().safeParse(ref).success) return c.json({ ok: true });
      const db = c.get("db");
      const [o] = await db.select().from(orders).where(eq(orders.id, ref));
      if (!o || o.status !== "awaiting_payment") return c.json({ ok: true });
      const success = obj.success === true && obj.pending === false && Number(obj.amount_cents) === o.total && obj.currency === o.currency;
      const failed = obj.success === false && obj.pending === false;
      if (success)
        await db.update(orders).set({ status: "paid", paidAt: new Date(), paymobTransactionId: String(obj.id ?? ""), updatedAt: new Date() }).where(eq(orders.id, o.id));
      else if (failed) await db.update(orders).set({ status: "failed", paymobTransactionId: String(obj.id ?? ""), updatedAt: new Date() }).where(eq(orders.id, o.id));
      return c.json({ ok: true });
    });
