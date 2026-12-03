import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { grants, standClicks, users } from "./db/schema.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;

function call(method: string, path: string, body?: unknown, c: string = cookie, headers: Record<string, string> = {}) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, "user-agent": "Mozilla/5.0 (iPhone)", ...(c ? { cookie: c } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN, participantLimiter: new RateLimiter(1000, 60_000) });
  cookie = cookieOf(await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email: "owner@example.com", password: "very-secret-1", acceptTerms: true }, ""));
});

async function launchedSurvey() {
  const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
  const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`)).json();
  return { id: s.id as string, shareCode: shareCode as string };
}

describe("stands", () => {
  it("redirects to the survey, counts the read and keeps the link when the destination changes", async () => {
    const sv = await launchedSurvey();
    const res = await call("POST", "/stands", { name: "طاولة 1", type: "table_stand", destinationType: "survey", surveyId: sv.id, location: "الصالة" });
    expect(res.status).toBe(201);
    const { stand } = await res.json();
    expect(stand.code).toMatch(/^[a-z2-9]{7}$/);
    const go = await call("GET", `/t/${stand.code}?c=nfc`, undefined, "");
    expect(go.status).toBe(302);
    expect(go.headers.get("location")).toBe(`/s/${sv.shareCode}?source=NFC`);
    // Move it to a Google link without reprinting.
    expect((await call("PUT", `/stands/${stand.id}`, { name: "طاولة 1", type: "table_stand", destinationType: "url", destinationUrl: "https://g.page/r/example" })).status).toBe(200);
    const again = await call("GET", `/t/${stand.code}?c=qr`, undefined, "");
    expect(again.headers.get("location")).toBe("https://g.page/r/example");
    const list = await (await call("GET", "/stands")).json();
    expect(list.stands[0]).toMatchObject({ reads: 2, reads30: 2, code: stand.code });
  });

  it("does not count link previews, and a disabled stand goes nowhere", async () => {
    const sv = await launchedSurvey();
    const { stand } = await (await call("POST", "/stands", { name: "ستيكر", type: "sticker", destinationType: "survey", surveyId: sv.id })).json();
    await call("GET", `/t/${stand.code}`, undefined, "", { "user-agent": "WhatsApp/2.23" });
    expect(await db.select().from(standClicks)).toHaveLength(0);
    await call("PATCH", `/stands/${stand.id}/status`, { active: false });
    const off = await call("GET", `/t/${stand.code}`, undefined, "");
    expect(off.headers.get("location")).toBe("/stand-off");
    expect((await call("GET", "/t/nope-!!", undefined, "")).headers.get("location")).toBe("/stand-off");
  });

  it("rejects unsafe links and other organizations' surveys", async () => {
    expect((await call("POST", "/stands", { name: "x1", type: "sticker", destinationType: "url", destinationUrl: "javascript:alert(1)" })).status).toBe(422);
    expect((await call("POST", "/stands", { name: "x1", type: "sticker", destinationType: "survey", surveyId: "0b1c2d3e-4f50-4a6b-8c7d-8e9f0a1b2c3d" })).status).toBe(422);
  });

  it("analytics counts reads by day, stand and channel", async () => {
    const sv = await launchedSurvey();
    const a = (await (await call("POST", "/stands", { name: "باب أ", type: "nfc_card", destinationType: "survey", surveyId: sv.id })).json()).stand;
    const b = (await (await call("POST", "/stands", { name: "باب ب", type: "wall_sign", destinationType: "survey", surveyId: sv.id })).json()).stand;
    for (const [code, ch] of [[a.code, "nfc"], [a.code, "qr"], [a.code, "nfc"], [b.code, "qr"]]) await call("GET", `/t/${code}?c=${ch}`, undefined, "");
    const r = await (await call("GET", "/stands-analytics")).json();
    expect(r).toMatchObject({ total: 4, activeStands: 2, standsCount: 2, channels: { nfc: 2, qr: 2 } });
    expect(r.top.name).toBe("باب أ");
    expect(r.timeline).toHaveLength(30);
    expect(r.timeline.at(-1).count).toBe(4);
  });

  it("employees see only granted stands and cannot create or delete", async () => {
    const sv = await launchedSurvey();
    const { stand } = await (await call("POST", "/stands", { name: "باب أ", type: "nfc_card", destinationType: "survey", surveyId: sv.id })).json();
    await call("POST", "/stands", { name: "باب ب", type: "nfc_card", destinationType: "survey", surveyId: sv.id });
    const [owner] = await db.select().from(users);
    const [u] = await db.insert(users).values({ customerId: owner!.customerId, name: "موظف", email: "staff@example.com", status: "active", passwordHash: owner!.passwordHash }).returning();
    await db.insert(grants).values({ userId: u!.id, resourceType: "stand", resourceId: stand.id, permissions: ["stand.view"] });
    const staff = cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: "very-secret-1" }, ""));
    expect((await (await call("GET", "/stands", undefined, staff)).json()).stands).toHaveLength(1);
    expect((await call("PATCH", `/stands/${stand.id}/status`, { active: false }, staff)).status).toBe(403);
    expect((await call("DELETE", `/stands/${stand.id}`, undefined, staff)).status).toBe(403);
    expect((await call("POST", "/stands", { name: "باب ج", type: "nfc_card", destinationType: "survey", surveyId: sv.id }, staff)).status).toBe(403);
    expect((await (await call("GET", "/stands-analytics", undefined, staff)).json()).total).toBe(0);
  });
});
