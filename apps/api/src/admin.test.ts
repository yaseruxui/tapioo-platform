import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { orders } from "./db/schema.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;

function call(method: string, path: string, cookie: string, body?: unknown) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, cookie },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function register(email: string, org: string) {
  const res = await call("POST", "/customers/register", "", {
    orgNameAr: org,
    name: "مالك",
    email,
    password: "very-secret-1",
    acceptTerms: true,
  });
  return res.headers.get("set-cookie")!.split(";")[0]!;
}

let admin: string;
let shop: string;

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({
    db,
    appOrigin: ORIGIN,
    admins: ["Team@Example.com"],
    limiter: new RateLimiter(1000, 60_000),
    participantLimiter: new RateLimiter(1000, 60_000),
  });
  admin = await register("team@example.com", "فريق تابيو");
  shop = await register("shop@example.com", "كشري المعادي");
});

describe("admin panel", () => {
  it("is invisible to non-admins and marks admins in /auth/me", async () => {
    expect((await call("GET", "/admin/stats", shop)).status).toBe(404);
    expect((await call("GET", "/admin/stats", "")).status).toBe(404);
    expect((await (await call("GET", "/auth/me", shop)).json()).user.isAdmin).toBe(false);
    expect((await (await call("GET", "/auth/me", admin)).json()).user.isAdmin).toBe(true);
    const stats = await (await call("GET", "/admin/stats", admin)).json();
    expect(stats.customers.total).toBe(2);
    expect(stats.customers.new7).toBe(2);
  });

  it("lists and searches accounts, then suspends and reactivates one", async () => {
    const list = await (await call("GET", "/admin/customers?q=shop@", admin)).json();
    expect(list.total).toBe(1);
    const id = list.customers[0].id;
    expect(list.customers[0].ownerEmail).toBe("shop@example.com");

    const s = await (await call("POST", "/surveys", shop, { type: "BASIC", name: "تجربة" })).json();
    const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`, shop)).json();

    expect((await call("POST", `/admin/customers/${id}/suspend`, admin, { reason: "" })).status).toBe(422);
    expect((await call("POST", `/admin/customers/${id}/suspend`, admin, { reason: "عدم الدفع" })).status).toBe(200);
    // Signed out, can't sign back in, and public links stop answering.
    expect((await call("GET", "/auth/me", shop)).status).toBe(401);
    const signIn = await call("POST", "/auth/session", "", { email: "shop@example.com", password: "very-secret-1" });
    expect(signIn.status).toBe(403);
    expect((await signIn.json()).error.code).toBe("account_suspended");
    expect((await call("GET", `/p/${shareCode}`, "")).status).toBe(404);

    const me = await (await call("GET", "/auth/me", admin)).json();
    expect((await call("POST", `/admin/customers/${me.customer.id}/suspend`, admin, { reason: "تجربة" })).status).toBe(409);

    expect((await call("POST", `/admin/customers/${id}/reactivate`, admin)).status).toBe(200);
    expect((await call("GET", `/p/${shareCode}`, "")).status).toBe(200);
    const audit = await (await call("GET", "/admin/audit", admin)).json();
    expect(audit.entries.map((e: { action: string }) => e.action)).toEqual(["customer.reactivated", "customer.suspended"]);
    expect(audit.entries[1].adminEmail).toBe("team@example.com");
  });

  it("ships paid orders only", async () => {
    const list = await (await call("GET", "/admin/customers?q=كشري", admin)).json();
    const customerId = list.customers[0].id;
    const base = {
      customerId,
      items: [],
      googleUrl: "https://g.page/r/x",
      shipping: { name: "س", phone: "01000000000", city: "القاهرة", address: "شارع 9" },
      subtotal: 100,
      discount: 0,
      designFee: 0,
      shippingFee: 0,
      total: 100,
    };
    const [unpaid] = await db.insert(orders).values({ ...base, pubId: "ORD-1" }).returning();
    const [paid] = await db.insert(orders).values({ ...base, pubId: "ORD-2", status: "paid", paidAt: new Date() }).returning();
    expect((await call("PATCH", `/admin/orders/${unpaid!.id}`, admin, { status: "shipped" })).status).toBe(409);
    expect((await call("PATCH", `/admin/orders/${paid!.id}`, admin, { status: "shipped" })).status).toBe(200);
    const [row] = await db.select().from(orders).where(eq(orders.id, paid!.id));
    expect(row!.status).toBe("shipped");
    const toShip = await (await call("GET", "/admin/orders?status=paid", admin)).json();
    expect(toShip.total).toBe(0);
    const stats = await (await call("GET", "/admin/stats", admin)).json();
    expect(stats.orders.revenue).toBe(100);
  });

  it("creates stand codes for an account and moves a stand between accounts", async () => {
    const list = await (await call("GET", "/admin/customers", admin)).json();
    const shopId = list.customers.find((x: { ownerEmail: string }) => x.ownerEmail === "shop@example.com").id;
    const teamId = list.customers.find((x: { ownerEmail: string }) => x.ownerEmail === "team@example.com").id;
    const made = await (await call("POST", "/admin/stands", admin, { customerId: shopId, type: "table_stand", name: "طاولة", quantity: 3 })).json();
    expect(made.stands.map((s: { name: string }) => s.name)).toEqual(["طاولة 1", "طاولة 2", "طاولة 3"]);
    const own = await (await call("GET", "/stands", shop)).json();
    expect(own.stands).toHaveLength(3);

    expect((await call("PATCH", `/admin/stands/${made.stands[0].id}`, admin, { customerId: teamId })).status).toBe(200);
    expect((await (await call("GET", "/stands", shop)).json()).stands).toHaveLength(2);
    const all = await (await call("GET", `/admin/stands?q=${made.stands[0].code}`, admin)).json();
    expect(all.stands[0].customerId).toBe(teamId);
  });

  it("changes an account's plan, limits and features, and enforces them", async () => {
    const list = await (await call("GET", "/admin/customers?q=shop@", admin)).json();
    const id = list.customers[0].id;
    const detail = await (await call("GET", `/admin/customers/${id}`, admin)).json();
    expect(detail.entitlements.limits.surveys).toBe(10);
    expect(detail.usage.members).toBe(1);
    expect((await call("PUT", `/admin/customers/${id}/plan`, admin, { plan: "pro", features: { ai: false }, limits: { surveys: 1 } })).status).toBe(200);
    expect((await call("POST", "/surveys", shop, { type: "BASIC", name: "أول" })).status).toBe(201);
    const second = await call("POST", "/surveys", shop, { type: "BASIC", name: "تاني" });
    expect(second.status).toBe(403);
    expect((await second.json()).error.code).toBe("plan_limit");
    const me = await (await call("GET", "/auth/me", shop)).json();
    expect(me.customer.entitlements.features.ai).toBe(false);
    expect(me.customer.entitlements.limits.members).toBe(20);
    const audit = await (await call("GET", "/admin/audit", admin)).json();
    expect(audit.entries[0].action).toBe("customer.plan_changed");
  });

  it("sets store prices and fees that checkout then uses", async () => {
    expect((await call("PUT", "/admin/store/products/nfc_card", admin, { price: 30000, active: true })).status).toBe(200);
    expect((await call("PUT", "/admin/store/products/sticker", admin, { price: 15000, active: false })).status).toBe(200);
    const settings = await (await call("GET", "/admin/settings", admin)).json();
    expect((await call("PUT", "/admin/settings", admin, { ...settings, store: { ...settings.store, shipping: 9000 } })).status).toBe(200);
    const cat = await (await call("GET", "/store/catalog", shop)).json();
    expect(cat.products.find((p: { id: string }) => p.id === "nfc_card").price).toBe(30000);
    expect(cat.products.find((p: { id: string }) => p.id === "sticker")).toBeUndefined();
    expect(cat.rules.shipping).toBe(9000);
  });

  it("closes sign-ups and shows a banner from platform settings", async () => {
    const settings = await (await call("GET", "/admin/settings", admin)).json();
    await call("PUT", "/admin/settings", admin, { ...settings, signupsOpen: false, banner: { text: "صيانة الساعة 10", tone: "warning" } });
    const pub = await (await call("GET", "/meta/settings", "")).json();
    expect(pub.signupsOpen).toBe(false);
    expect(pub.banner.text).toBe("صيانة الساعة 10");
    const reg = await call("POST", "/customers/register", "", { orgNameAr: "جديد", name: "س", email: "new@example.com", password: "very-secret-1", acceptTerms: true });
    expect(reg.status).toBe(403);
  });

  it("edits plans once for the marketing site, the dashboard and the limits", async () => {
    const settings = await (await call("GET", "/admin/settings", admin)).json();
    const plans = { ...settings.plans, basic: { ...settings.plans.basic, monthly: 25000, limits: { ...settings.plans.basic.limits, surveys: 1 } }, business: { ...settings.plans.business, visible: false } };
    expect((await call("PUT", "/admin/settings", admin, { ...settings, plans })).status).toBe(200);
    const pub = await app.request("/api/public/plans", { headers: { origin: "https://tapioo.example" } });
    expect(pub.headers.get("access-control-allow-origin")).toBe("*");
    const body = await pub.json();
    expect(body.plans.map((p: { id: string }) => p.id)).toEqual(["basic", "pro"]);
    expect(body.plans[0].monthly).toBe(25000);
    expect((await call("POST", "/surveys", shop, { type: "BASIC", name: "أول" })).status).toBe(201);
    expect((await call("POST", "/surveys", shop, { type: "BASIC", name: "تاني" })).status).toBe(403);
    const mine = await (await call("GET", "/account/plan", shop)).json();
    expect(mine.usage.surveys).toBe(1);
    expect(mine.entitlements.limits.surveys).toBe(1);
    // Private routes still answer only the dashboard.
    const priv = await app.request("/api/auth/me", { headers: { origin: "https://tapioo.example" } });
    expect(priv.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });

  it("disables a user, signs them out, and sends announcements in-app", async () => {
    const found = await (await call("GET", "/admin/users?q=shop@", admin)).json();
    const uid = found.users[0].id;
    expect((await call("PATCH", `/admin/users/${uid}`, admin, { status: "disabled" })).status).toBe(200);
    expect((await call("GET", "/auth/me", shop)).status).toBe(401);
    await call("PATCH", `/admin/users/${uid}`, admin, { status: "active" });
    const again = await register2("shop@example.com");
    const sent = await (await call("POST", "/admin/announcements", admin, { title: "تحديث جديد", body: "أضفنا لوحة جديدة" })).json();
    expect(sent.recipients).toBe(2);
    const notes = await (await call("GET", "/notifications", again)).json();
    expect(JSON.stringify(notes)).toContain("تحديث جديد");
    const sys = await (await call("GET", "/admin/system", admin)).json();
    expect(sys.database.ok).toBe(true);
    expect(sys.integrations.email).toBe(false);
  });
});

async function register2(email: string) {
  const res = await call("POST", "/auth/session", "", { email, password: "very-secret-1" });
  return res.headers.get("set-cookie")!.split(";")[0]!;
}
