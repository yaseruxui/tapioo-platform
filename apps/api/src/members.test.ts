import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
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

describe("members", () => {
  it("adds an employee who can sign in with the one-time password", async () => {
    const res = await call("POST", "/organization/members", { name: "سارة", email: "Sara@Example.com" });
    expect(res.status).toBe(201);
    const { member, tempPassword } = await res.json();
    expect(member).toMatchObject({ email: "sara@example.com", role: "employee", status: "active" });
    expect(tempPassword).toHaveLength(12);
    expect((await call("POST", "/auth/session", { email: "sara@example.com", password: tempPassword }, "")).status).toBe(200);
    expect((await call("POST", "/organization/members", { name: "سارة", email: "sara@example.com" })).status).toBe(409);
  });

  it("grants surveys and checks the permissions fit the type", async () => {
    const { member, tempPassword } = await (await call("POST", "/organization/members", { name: "سارة", email: "sara@example.com" })).json();
    const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
    const bad = await call("PUT", `/organization/members/${member.id}/grants`, { grants: [{ resourceType: "survey", resourceId: null, permissions: ["complaint.close"] }] });
    expect(bad.status).toBe(422);
    const ok = await call("PUT", `/organization/members/${member.id}/grants`, { grants: [{ resourceType: "survey", resourceId: s.id, permissions: ["survey.results.view", "survey.analytics.view"] }] });
    expect(ok.status).toBe(200);
    const staff = cookieOf(await call("POST", "/auth/session", { email: "sara@example.com", password: tempPassword }, ""));
    expect((await (await call("GET", "/surveys", undefined, staff)).json()).surveys).toHaveLength(1);
    expect((await call("GET", `/surveys/${s.id}/analytics`, undefined, staff)).status).toBe(200);
    expect((await call("PUT", `/organization/members/${member.id}/grants`, { grants: [] }, staff)).status).toBe(403);
  });

  it("disabling signs the employee out; the owner can't be changed", async () => {
    const { member, tempPassword } = await (await call("POST", "/organization/members", { name: "سارة", email: "sara@example.com" })).json();
    const staff = cookieOf(await call("POST", "/auth/session", { email: "sara@example.com", password: tempPassword }, ""));
    expect((await call("PATCH", `/organization/members/${member.id}`, { status: "disabled" })).status).toBe(200);
    expect((await call("GET", "/auth/me", undefined, staff)).status).toBe(401);
    const owner = (await (await call("GET", "/organization/members")).json()).members.find((m: { role: string }) => m.role === "owner");
    expect((await call("DELETE", `/organization/members/${owner.id}`)).status).toBe(409);
    expect((await call("DELETE", `/organization/members/${member.id}`)).status).toBe(204);
  });
});
