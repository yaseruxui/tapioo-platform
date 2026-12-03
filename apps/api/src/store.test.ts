import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import type { Db } from "./db/client.js";
import { orders } from "./db/schema.js";
import { transactionHmac, type PaymobConfig } from "./lib/paymob.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
const PAYMOB: PaymobConfig = { secretKey: "sk_test", publicKey: "pk_test", integrationIds: [111], hmacSecret: "hmac_test", baseUrl: "https://paymob.test" };
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;
let sent: { url: string; body: Record<string, unknown> }[];

function call(method: string, path: string, body?: unknown, c: string = cookie) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, ...(c ? { cookie: c } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";
const fakeFetch = (async (url: string, init: RequestInit) => {
  sent.push({ url, body: JSON.parse(String(init.body)) });
  return new Response(JSON.stringify({ id: "pi_1", client_secret: "cs_1" }), { status: 201 });
}) as unknown as typeof fetch;

async function setup(paymob?: PaymobConfig) {
  db = await createTestDb();
  sent = [];
  app = createApp({ db, appOrigin: ORIGIN, paymob, paymobFetch: fakeFetch });
  cookie = cookieOf(await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email: "owner@example.com", password: "very-secret-1", acceptTerms: true }, ""));
}

const checkout = {
  items: [{ productId: "table_stand", color: "black", size: "A5", qty: 2 }],
  customDesign: true,
  googleUrl: "https://maps.app.goo.gl/example",
  shipping: { name: "سارة أحمد", phone: "+201001234567", city: "القاهرة", address: "شارع 9، المعادي" },
};

function paymobCallback(orderId: string, overrides: Record<string, unknown> = {}) {
  const obj = {
    id: 9001, amount_cents: 111000, created_at: "2026-12-02T21:00:00", currency: "EGP", error_occured: false, has_parent_transaction: false,
    integration_id: 111, is_3d_secure: true, is_auth: false, is_capture: false, is_refunded: false, is_standalone_payment: true, is_voided: false,
    order: { id: 77, merchant_order_id: orderId }, owner: 5, pending: false, source_data: { pan: "2346", sub_type: "MasterCard", type: "card" }, success: true,
    ...overrides,
  };
  return { obj, hmac: transactionHmac(obj, PAYMOB.hmacSecret) };
}

describe("store", () => {
  beforeEach(() => setup(PAYMOB));

  it("prices on the server and opens Paymob checkout", async () => {
    // A client-side price is ignored: the server computes 2×450 + 150 design + 60 shipping.
    const res = await call("POST", "/store/orders", { ...checkout, total: 1 });
    expect(res.status).toBe(201);
    const r = await res.json();
    expect(r.order).toMatchObject({ subtotal: 90000, designFee: 15000, shippingFee: 6000, total: 111000, status: "awaiting_payment" });
    expect(r.checkoutUrl).toBe("https://paymob.test/unifiedcheckout/?publicKey=pk_test&clientSecret=cs_1");
    expect(sent[0]!.body).toMatchObject({ amount: 111000, currency: "EGP", payment_methods: [111], special_reference: r.order.id });
    const items = sent[0]!.body.items as { amount: number; quantity: number }[];
    expect(items.reduce((a, i) => a + i.amount * i.quantity, 0)).toBe(111000);
  });

  it("marks paid only with a valid HMAC and the right amount, once", async () => {
    const { order } = await (await call("POST", "/store/orders", checkout)).json();
    const forged = paymobCallback(order.id);
    expect((await call("POST", `/store/paymob/webhook?hmac=${"0".repeat(128)}`, { type: "TRANSACTION", obj: forged.obj }, "")).status).toBe(401);
    const cheap = paymobCallback(order.id, { amount_cents: 100 });
    await call("POST", `/store/paymob/webhook?hmac=${cheap.hmac}`, { type: "TRANSACTION", obj: cheap.obj }, "");
    expect((await db.select().from(orders))[0]!.status).toBe("awaiting_payment");
    const ok = paymobCallback(order.id);
    expect((await call("POST", `/store/paymob/webhook?hmac=${ok.hmac}`, { type: "TRANSACTION", obj: ok.obj }, "")).status).toBe(200);
    const after = await (await call("GET", `/store/orders/${order.id}`)).json();
    expect(after.order.status).toBe("paid");
    // A late failure callback does not undo a payment.
    const late = paymobCallback(order.id, { success: false });
    await call("POST", `/store/paymob/webhook?hmac=${late.hmac}`, { type: "TRANSACTION", obj: late.obj }, "");
    expect((await db.select().from(orders))[0]!.status).toBe("paid");
  });

  it("requires a Google link", async () => {
    expect((await call("POST", "/store/orders", { ...checkout, googleUrl: "https://example.com" })).status).toBe(422);
  });
});

describe("store without Paymob keys", () => {
  beforeEach(() => setup(undefined));
  it("keeps the order and says payments are off", async () => {
    expect((await (await call("GET", "/store/catalog")).json()).paymentsEnabled).toBe(false);
    const r = await (await call("POST", "/store/orders", checkout)).json();
    expect(r).toMatchObject({ checkoutUrl: null, paymentsEnabled: false });
    expect(sent).toHaveLength(0);
  });
});
