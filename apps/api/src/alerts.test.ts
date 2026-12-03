import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { alertLogs, grants, users } from "./db/schema.js";
import { runScheduledAlerts } from "./lib/alerts.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;
let ownerId: string;

function call(method: string, path: string, body?: unknown, c: string = cookie, headers: Record<string, string> = {}) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, ...(c ? { cookie: c } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN, participantLimiter: new RateLimiter(1000, 60_000), cronSecret: "s3cret" });
  cookie = cookieOf(await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email: "owner@example.com", password: "very-secret-1", acceptTerms: true }, ""));
  ownerId = (await db.select().from(users))[0]!.id;
});

async function launched() {
  const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
  const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`)).json();
  const [rating, nps] = s.content.sections[0].questions.map((q: { id: string }) => q.id);
  const answer = (r: number, n: number) => call("POST", `/p/${shareCode}/submit`, { language: "ar", answers: { [rating]: r, [nps]: n } }, "");
  return { id: s.id as string, answer };
}

const create = (body: Record<string, unknown>, c?: string) => call("POST", "/smart-alerts", { name: "تنبيه تجريبي", recipients: [ownerId], ...body }, c);

describe("smart alerts", () => {
  it("fires instantly on a low rating, in scope only, and logs the send", async () => {
    const s = await launched();
    const res = await create({ event: "response.low", params: { stars: 2 }, frequency: "instant", scope: [s.id] });
    expect(res.status).toBe(201);
    const { alert } = await res.json();
    expect(alert.pubId).toMatch(/^ALR-\d{6}$/);
    await s.answer(5, 10);
    await s.answer(1, 0);
    const detail = await (await call("GET", `/smart-alerts/${alert.id}`)).json();
    expect(detail.logs).toHaveLength(1);
    expect(detail.logs[0]).toMatchObject({ status: "delivered", recipients: 1, emailSent: false });
    const list = await (await call("GET", "/notifications")).json();
    expect(list.notifications.filter((n: { type: string }) => n.type === "alert")).toHaveLength(1);
  });

  it("does not fire when paused", async () => {
    const s = await launched();
    const { alert } = await (await create({ event: "response.new", frequency: "instant" })).json();
    expect((await call("PATCH", `/smart-alerts/${alert.id}/status`, { active: false })).status).toBe(200);
    await s.answer(4, 9);
    expect(await db.select().from(alertLogs)).toHaveLength(0);
  });

  it("validates events, recipients and scope", async () => {
    expect((await create({ event: "response.none", params: { days: 3 }, frequency: "instant" })).status).toBe(422);
    expect((await create({ event: "response.new", frequency: "instant", recipients: ["0b1c2d3e-4f50-4a6b-8c7d-8e9f0a1b2c3d"] })).status).toBe(422);
    expect((await create({ event: "response.new", frequency: "instant", scope: ["0b1c2d3e-4f50-4a6b-8c7d-8e9f0a1b2c3d"] })).status).toBe(422);
  });

  it("sends a daily digest once per local day", async () => {
    const s = await launched();
    await create({ event: "response.new", frequency: "daily" });
    await s.answer(4, 9);
    await s.answer(2, 3);
    const now = new Date(Date.now() + 60_000);
    expect(await runScheduledAlerts(db, now)).toEqual({ checked: 1, sent: 1 });
    expect((await db.select().from(alertLogs))[0]!.summary).toMatchObject({ count: 2 });
    expect((await runScheduledAlerts(db, new Date(now.getTime() + 1000))).sent).toBe(0);
  });

  it("warns when a survey gets no responses for X days", async () => {
    await launched();
    await create({ event: "response.none", params: { days: 3 }, frequency: "daily" });
    expect((await runScheduledAlerts(db)).sent).toBe(1);
  });

  it("cron route needs the secret", async () => {
    expect((await call("GET", "/cron/alerts", undefined, "")).status).toBe(401);
    expect((await call("GET", "/cron/alerts", undefined, "", { authorization: "Bearer nope!!" })).status).toBe(401);
    expect((await call("GET", "/cron/alerts", undefined, "", { authorization: "Bearer s3cret" })).status).toBe(200);
  });

  it("employees need alert grants", async () => {
    await create({ event: "complaint.new", frequency: "instant" });
    const [owner] = await db.select().from(users);
    const [u] = await db.insert(users).values({ customerId: owner!.customerId, name: "موظف", email: "staff@example.com", status: "active", passwordHash: owner!.passwordHash }).returning();
    const staff = cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: "very-secret-1" }, ""));
    expect((await (await call("GET", "/smart-alerts", undefined, staff)).json()).alerts).toHaveLength(0);
    expect((await create({ event: "complaint.new", frequency: "instant", recipients: [u!.id] }, staff)).status).toBe(403);
    await db.insert(grants).values({ userId: u!.id, resourceType: "alert", resourceId: null, permissions: ["alert.view", "alert.create"] });
    expect((await (await call("GET", "/smart-alerts", undefined, staff)).json()).alerts).toHaveLength(1);
    expect((await create({ event: "complaint.new", frequency: "instant", recipients: [u!.id] }, staff)).status).toBe(201);
  });
});
