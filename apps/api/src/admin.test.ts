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
});
