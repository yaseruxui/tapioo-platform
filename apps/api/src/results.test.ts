import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { grants, results, users } from "./db/schema.js";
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
  cookie = cookieOf(
    await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email: "owner@example.com", password: "very-secret-1", acceptTerms: true }, ""),
  );
});

/** A launched survey (rating, NPS, text, personal data) with a few answers. */
async function seeded() {
  const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
  const content = structuredClone(s.content);
  const personal = { id: "qp", type: "PERSONAL_DATA", text: { ar: "بيانات التواصل", en: "" }, optional: true, showNA: false, isClassification: false, weight: 0, fields: [{ id: "f1", type: "phone", label: { ar: "الجوال", en: "" }, optional: true }] };
  content.sections[0].questions.push(personal);
  await call("PUT", `/surveys/${s.id}`, { name: s.name, content });
  const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`)).json();
  const [rating, nps, text] = content.sections[0].questions.map((q: { id: string }) => q.id);
  const answer = (r: number, n: number, t: string, phone = "") =>
    call("POST", `/p/${shareCode}/submit`, { language: "ar", answers: { [rating]: r, [nps]: n, [text]: t, qp: { f1: phone } }, consent: !!phone }, "");
  await answer(5, 10, "الخدمة ممتازة والأكل لذيذ", "+201000000001");
  await answer(1, 2, "الخدمة بطيئة جدا");
  await answer(4, 8, "=HYPERLINK(\"x\")");
  return { id: s.id as string, rating, nps, text };
}

describe("results", () => {
  it("filters by stars, answers and text, and pages", async () => {
    const { id, rating } = await seeded();
    const all = await (await call("GET", `/surveys/${id}/results`)).json();
    expect(all.total).toBe(3);
    expect(all.unviewed).toBe(3);
    const low = await (await call("GET", `/surveys/${id}/results?stars=1,2`)).json();
    expect(low.total).toBe(1);
    const filters = encodeURIComponent(JSON.stringify([{ questionId: rating, values: [5, 4] }]));
    expect((await (await call("GET", `/surveys/${id}/results?filters=${filters}`)).json()).total).toBe(2);
    expect((await (await call("GET", `/surveys/${id}/results?q=${encodeURIComponent("بطيئة")}`)).json()).total).toBe(1);
    const page = await (await call("GET", `/surveys/${id}/results?pageSize=5&page=1`)).json();
    expect(page.results).toHaveLength(3);
    expect(page.revealPersonal).toBe(true);
  });

  it("marks a result as viewed", async () => {
    const { id } = await seeded();
    const [r] = await db.select().from(results);
    expect((await call("PATCH", `/surveys/${id}/results/${r!.id}/view`, {})).status).toBe(200);
    expect((await (await call("GET", `/surveys/${id}/results?viewed=no`)).json()).total).toBe(2);
  });

  it("exports a spreadsheet with safe cells", async () => {
    const { id } = await seeded();
    const res = await call("GET", `/surveys/${id}/results/export`);
    expect(res.headers.get("content-type")).toContain("text/csv");
    const bytes = new Uint8Array(await res.arrayBuffer());
    // UTF-8 BOM so Excel reads Arabic correctly.
    expect([...bytes.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const csv = new TextDecoder().decode(bytes);
    const lines = csv.split("\r\n");
    expect(lines).toHaveLength(4);
    expect(lines[0]).toContain("رقم الرد");
    expect(csv).toContain("'=HYPERLINK");
    expect(csv).toContain("الجوال: +201000000001");
  });

  it("computes analytics on the server", async () => {
    const { id, nps, text } = await seeded();
    const a = await (await call("GET", `/surveys/${id}/analytics`)).json();
    expect(a.overview.total).toBe(3);
    expect(a.overview.timeline).toHaveLength(30);
    const npsCard = a.questions.find((q: { id: string }) => q.id === nps);
    expect(npsCard.nps).toMatchObject({ nps: 0, promoters: 1, passives: 1, detractors: 1 });
    const textCard = a.questions.find((q: { id: string }) => q.id === text);
    expect(textCard.words[0]).toEqual({ word: "خدمه", count: 2 });
    const personal = a.questions.find((q: { id: string }) => q.id === "qp");
    expect(JSON.stringify(personal)).not.toContain("201000000001");
    const words = await (await call("GET", `/surveys/${id}/analytics/words/${text}?word=${encodeURIComponent("خدمه")}`)).json();
    expect(words.total).toBe(2);
  });

  it("employees need a grant, and personal data stays hidden without one", async () => {
    const { id } = await seeded();
    const [owner] = await db.select().from(users);
    const [staff] = await db
      .insert(users)
      .values({ customerId: owner!.customerId, name: "موظف", email: "staff@example.com", status: "active", passwordHash: owner!.passwordHash })
      .returning();
    const c = cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: "very-secret-1" }, ""));
    expect((await call("GET", `/surveys/${id}/results`, undefined, c)).status).toBe(403);
    expect((await call("GET", `/surveys/${id}/analytics`, undefined, c)).status).toBe(403);
    await db.insert(grants).values({ userId: staff!.id, resourceType: "survey", resourceId: null, permissions: ["survey.results.view", "survey.analytics.view"] });
    const list = await (await call("GET", `/surveys/${id}/results`, undefined, c)).json();
    expect(list.revealPersonal).toBe(false);
    expect(JSON.stringify(list.results)).not.toContain("201000000001");
    expect(await (await call("GET", `/surveys/${id}/results/export`, undefined, c)).text()).not.toContain("201000000001");
  });
});
