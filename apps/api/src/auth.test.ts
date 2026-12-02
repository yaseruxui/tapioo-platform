import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { hashPassword, verifyPassword } from "./auth/password.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { activityLog, brandThemes, sessions, users } from "./db/schema.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";

const demo = {
  orgNameAr: "مطعم تجريبي",
  name: "مستخدم تجريبي",
  email: "Owner@Example.com",
  phone: "+966500000001",
  password: "very-secret-1",
  acceptTerms: true,
};

let db: Db;
let app: ReturnType<typeof createApp>;

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN, limiter: new RateLimiter(3, 60_000) });
});

function post(path: string, body: unknown, cookie?: string) {
  return app.request(`/api${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: ORIGIN, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify(body),
  });
}

const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

describe("password hashing", () => {
  it("verifies the right password only", async () => {
    const h = await hashPassword("كلمة-سر-عربية");
    expect(h).toMatch(/^scrypt\$/);
    expect(await verifyPassword("كلمة-سر-عربية", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
});

describe("register", () => {
  it("creates the business, owner, brand theme and a session", async () => {
    const res = await post("/customers/register", demo);
    expect(res.status).toBe(201);
    const me = await res.json();
    expect(me.user).toMatchObject({ email: "owner@example.com", role: "owner", status: "active" });
    expect(me.user.passwordHash).toBeUndefined();
    expect(me.customer.orgNameAr).toBe("مطعم تجريبي");

    const cookie = res.headers.get("set-cookie")!;
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");

    expect(await db.select().from(brandThemes)).toHaveLength(1);
    const log = await db.select().from(activityLog);
    expect(log.map((l) => l.action)).toEqual(["account.registered"]);
  });

  it("stores only a hash of the session token", async () => {
    const res = await post("/customers/register", demo);
    const token = cookieOf(res).split("=")[1]!;
    const [row] = await db.select().from(sessions);
    expect(row!.id).not.toBe(token);
    expect(row!.id).toHaveLength(64);
  });

  it("rejects a duplicate email regardless of case", async () => {
    await post("/customers/register", demo);
    const res = await post("/customers/register", { ...demo, email: "OWNER@example.com" });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toMatchObject({ code: "email_taken", param: "email" });
  });

  it("requires accepting the terms, in Arabic", async () => {
    const res = await post("/customers/register", { ...demo, acceptTerms: false });
    expect(res.status).toBe(422);
    const { error } = await res.json();
    expect(error.param).toBe("acceptTerms");
    expect(error.message).toBe("لازم توافق على الشروط وسياسة الخصوصية");
  });

  it("rejects a short password", async () => {
    const res = await post("/customers/register", { ...demo, password: "123" });
    expect((await res.json()).error.message).toBe("كلمة المرور لازم تكون 8 أحرف على الأقل");
  });
});

describe("sign in / me / sign out", () => {
  beforeEach(async () => {
    await post("/customers/register", demo);
  });

  it("signs in and reads /auth/me", async () => {
    const res = await post("/auth/session", { email: "owner@example.com", password: demo.password });
    expect(res.status).toBe(200);
    const me = await app.request("/api/auth/me", { headers: { cookie: cookieOf(res) } });
    expect(me.status).toBe(200);
    expect((await me.json()).user.name).toBe("مستخدم تجريبي");
  });

  it("gives the same message for a wrong password and an unknown email", async () => {
    const a = await post("/auth/session", { email: "owner@example.com", password: "nope-nope" });
    const b = await post("/auth/session", { email: "nobody@example.com", password: "nope-nope" });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect((await a.json()).error.message).toBe((await b.json()).error.message);
  });

  it("locks out after too many attempts", async () => {
    for (let i = 0; i < 3; i++) await post("/auth/session", { email: "owner@example.com", password: "nope-nope" });
    const res = await post("/auth/session", { email: "owner@example.com", password: demo.password });
    expect(res.status).toBe(429);
    expect(res.headers.get("retry-after")).toBeTruthy();
  });

  it("refuses a disabled user", async () => {
    await db.update(users).set({ status: "disabled" }).where(eq(users.email, "owner@example.com"));
    const res = await post("/auth/session", { email: "owner@example.com", password: demo.password });
    expect(res.status).toBe(403);
  });

  it("sign-out ends the session", async () => {
    const res = await post("/auth/session", { email: "owner@example.com", password: demo.password });
    const cookie = cookieOf(res);
    expect((await post("/auth/sign-out", {}, cookie)).status).toBe(204);
    const me = await app.request("/api/auth/me", { headers: { cookie } });
    expect(me.status).toBe(401);
    const actions = (await db.select().from(activityLog)).map((l) => l.action);
    expect(actions).toEqual(["account.registered", "auth.signed_in", "auth.signed_out"]);
  });

  it("/auth/me without a session is 401 in Arabic", async () => {
    const res = await app.request("/api/auth/me");
    expect(res.status).toBe(401);
    expect((await res.json()).error.message).toBe("لازم تسجّل دخولك أول");
  });
});

describe("CSRF", () => {
  it("allows a same-host request (dashboard and API on one deployment)", async () => {
    const res = await app.request("http://tapioo.example.com/api/customers/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://tapioo.example.com", host: "tapioo.example.com" },
      body: JSON.stringify(demo),
    });
    expect(res.status).toBe(201);
  });

  it("blocks a data-changing request from another origin", async () => {
    const res = await app.request("/api/customers/register", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://evil.example.com" },
      body: JSON.stringify(demo),
    });
    expect(res.status).toBe(403);
    expect(await db.select().from(users)).toHaveLength(0);
  });
});
