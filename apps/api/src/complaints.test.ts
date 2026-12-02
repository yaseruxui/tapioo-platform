import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { complaintThreads, grants, results, users } from "./db/schema.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;

function call(method: string, path: string, body?: unknown, c: string = cookie) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, ...(c ? { cookie: c } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN, participantLimiter: new RateLimiter(1000, 60_000) });
  cookie = cookieOf(await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email: "owner@example.com", password: "very-secret-1", acceptTerms: true }, ""));
});

async function launchedWithThreshold(threshold: number | null) {
  const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
  const content = structuredClone(s.content);
  content.settings.complaintThreshold = threshold;
  await call("PUT", `/surveys/${s.id}`, { name: s.name, content });
  const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`)).json();
  const [rating, nps] = content.sections[0].questions.map((q: { id: string }) => q.id);
  const answer = (r: number, n: number) => call("POST", `/p/${shareCode}/submit`, { language: "ar", answers: { [rating]: r, [nps]: n } }, "");
  return { id: s.id as string, answer };
}

async function staff(perms: string[]) {
  const [owner] = await db.select().from(users);
  const [u] = await db.insert(users).values({ customerId: owner!.customerId, name: "موظف", email: "staff@example.com", status: "active", passwordHash: owner!.passwordHash }).returning();
  if (perms.length) await db.insert(grants).values({ userId: u!.id, resourceType: "complaintSurvey", resourceId: null, permissions: perms });
  return { id: u!.id, cookie: cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: "very-secret-1" }, "")) };
}

describe("complaints", () => {
  it("opens automatically at or below the threshold and notifies the owner", async () => {
    const { answer } = await launchedWithThreshold(2);
    await answer(5, 10);
    await answer(1, 1);
    const board = await (await call("GET", "/complaints")).json();
    expect(board.complaints).toHaveLength(1);
    expect(board.complaints[0]).toMatchObject({ status: "open", auto: true });
    expect(board.complaints[0].pubId).toMatch(/^CMP-\d{6}$/);
    expect((await (await call("GET", "/notifications/unread-count")).json()).count).toBe(1);
  });

  it("does nothing when complaints are off", async () => {
    const { answer } = await launchedWithThreshold(null);
    await answer(1, 0);
    expect(await db.select().from(complaintThreads)).toHaveLength(0);
  });

  it("opens manually once per result, moves along the board and keeps a log", async () => {
    const { answer } = await launchedWithThreshold(null);
    await answer(3, 5);
    const [r] = await db.select().from(results);
    const first = await call("POST", `/complaints/by-result/${r!.id}/open`);
    expect(first.status).toBe(201);
    const { id } = await first.json();
    expect((await call("POST", `/complaints/by-result/${r!.id}/open`)).status).toBe(200);
    expect((await call("PATCH", `/complaints/${id}/transition`, { to: "resolved" })).status).toBe(200);
    expect((await call("PATCH", `/complaints/${id}/transition`, { to: "pending" })).status).toBe(409);
    expect((await call("PATCH", `/complaints/${id}/transition`, { to: "closed" })).status).toBe(200);
    expect((await call("PATCH", `/complaints/${id}/transition`, { to: "open" })).status).toBe(200);
    const detail = await (await call("GET", `/complaints/${id}`)).json();
    expect(detail.events.map((e: { type: string; to: string }) => `${e.type}:${e.to}`)).toEqual(["opened:open", "status:resolved", "status:closed", "status:open"]);
  });

  it("mentions notify the colleague; employees need grants", async () => {
    const { answer } = await launchedWithThreshold(2);
    await answer(1, 1);
    const [t] = await db.select().from(complaintThreads);
    const none = await staff([]);
    expect((await (await call("GET", "/complaints", undefined, none.cookie)).json()).complaints).toHaveLength(0);
    expect((await call("GET", `/complaints/${t!.id}`, undefined, none.cookie)).status).toBe(403);

    expect((await call("POST", `/complaints/${t!.id}/comments`, { body: "تواصلنا مع العميل", mentions: [none.id] })).status).toBe(201);
    const notes = await (await call("GET", "/notifications", undefined, none.cookie)).json();
    expect(notes.notifications.map((n: { type: string }) => n.type)).toEqual(["complaint.mention"]);
    await call("POST", "/notifications/mark-all-read", {}, none.cookie);
    expect((await (await call("GET", "/notifications/unread-count", undefined, none.cookie)).json()).count).toBe(0);
  });

  it("an employee who can update status still cannot close", async () => {
    const { answer } = await launchedWithThreshold(2);
    await answer(1, 1);
    const [t] = await db.select().from(complaintThreads);
    const emp = await staff(["complaint.view", "complaint.status.update"]);
    expect((await call("PATCH", `/complaints/${t!.id}/transition`, { to: "pending" }, emp.cookie)).status).toBe(200);
    expect((await call("PATCH", `/complaints/${t!.id}/transition`, { to: "closed" }, emp.cookie)).status).toBe(403);
    const detail = await (await call("GET", `/complaints/${t!.id}`, undefined, emp.cookie)).json();
    expect(detail.status).toBe("pending");
  });
});
