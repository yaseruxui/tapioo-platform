import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { eq } from "drizzle-orm";
import { activityLog, grants, results, users } from "./db/schema.js";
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
const register = async (email: string) =>
  cookieOf(
    await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email, password: "very-secret-1", acceptTerms: true }, ""),
  );

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN, participantLimiter: new RateLimiter(100, 60_000) });
  cookie = await register("owner@example.com");
});

async function createSurvey(type = "BASIC", name = "رضا العملاء") {
  const res = await call("POST", "/surveys", { type, name });
  expect(res.status).toBe(201);
  return res.json();
}

describe("surveys", () => {
  it("creates from a template with a public number", async () => {
    const s = await createSurvey();
    expect(s.pubId).toMatch(/^SVR-\d{6}$/);
    expect(s.status).toBe("DRAFT");
    expect(s.content.sections[0].questions).toHaveLength(3);
    const list = await (await call("GET", "/surveys")).json();
    expect(list.surveys).toHaveLength(1);
    expect(list.stats.responsesThisMonth).toBe(0);
  });

  it("refuses types that need Google or email for now", async () => {
    const res = await call("POST", "/surveys", { type: "EMAIL", name: "بريد" });
    expect(res.status).toBe(422);
    expect((await res.json()).error.code).toBe("type_unavailable");
  });

  it("does not show another organization's survey", async () => {
    const s = await createSurvey();
    const other = await register("other@example.com");
    expect((await call("GET", `/surveys/${s.id}`, undefined, other)).status).toBe(404);
    expect((await call("GET", "/surveys", undefined, other).then((r) => r.json())).surveys).toHaveLength(0);
  });

  it("validates before launch, then locks the structure", async () => {
    const s = await createSurvey();
    const content = structuredClone(s.content);
    content.sections[0].questions[0].text.ar = "";
    await call("PUT", `/surveys/${s.id}`, { name: s.name, content });
    const bad = await call("POST", `/surveys/${s.id}/launch`);
    expect(bad.status).toBe(422);
    expect((await bad.json()).error.message).toBe("اكتب نص السؤال 1");

    content.sections[0].questions[0].text.ar = "كيف كانت تجربتك؟";
    await call("PUT", `/surveys/${s.id}`, { name: s.name, content });
    const ok = await call("POST", `/surveys/${s.id}/launch`);
    expect(ok.status).toBe(200);
    const launched = await ok.json();
    expect(launched.status).toBe("LAUNCHING");
    expect(launched.shareCode).toMatch(/^[a-z0-9]{7}$/);

    // Text edits are fine after launch; removing a question is not.
    content.sections[0].questions[0].text.ar = "نص معدّل";
    expect((await call("PUT", `/surveys/${s.id}`, { name: s.name, content })).status).toBe(200);
    content.sections[0].questions.pop();
    const locked = await call("PUT", `/surveys/${s.id}`, { name: s.name, content });
    expect(locked.status).toBe(409);
    expect((await locked.json()).error.code).toBe("structure_locked");
  });

  it("employees can read but not change surveys", async () => {
    const s = await createSurvey();
    const [owner] = await db.select().from(users);
    await db.insert(users).values({ customerId: owner!.customerId, name: "موظف", email: "staff@example.com", status: "active", passwordHash: owner!.passwordHash });
    const staff = cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: "very-secret-1" }, ""));
    // Without a grant the survey is invisible to them.
    expect((await call("GET", `/surveys/${s.id}`, undefined, staff)).status).toBe(404);
    expect((await (await call("GET", "/surveys", undefined, staff)).json()).surveys).toHaveLength(0);
    const [emp] = await db.select().from(users).where(eq(users.email, "staff@example.com"));
    await db.insert(grants).values({ userId: emp!.id, resourceType: "survey", resourceId: s.id, permissions: ["survey.results.view"] });
    expect((await call("GET", `/surveys/${s.id}`, undefined, staff)).status).toBe(200);
    expect((await call("POST", `/surveys/${s.id}/launch`, undefined, staff)).status).toBe(403);
    expect((await call("DELETE", `/surveys/${s.id}`, undefined, staff)).status).toBe(403);
  });

  it("pins only one survey", async () => {
    const a = await createSurvey("BASIC", "أ أ");
    const b = await createSurvey("BASIC", "ب ب");
    await call("PATCH", `/surveys/${a.id}/pin`);
    await call("PATCH", `/surveys/${b.id}/pin`);
    const list = (await (await call("GET", "/surveys")).json()).surveys;
    expect(list.filter((x: { pinned: boolean }) => x.pinned).map((x: { id: string }) => x.id)).toEqual([b.id]);
  });

  it("logs create, launch and complete", async () => {
    const s = await createSurvey();
    await call("POST", `/surveys/${s.id}/launch`);
    await call("POST", `/surveys/${s.id}/complete`);
    const actions = (await db.select().from(activityLog)).map((l) => l.action);
    expect(actions).toEqual(["account.registered", "survey.created", "survey.launched", "survey.completed"]);
  });
});

describe("respondent flow", () => {
  async function launched() {
    const s = await createSurvey();
    const l = await (await call("POST", `/surveys/${s.id}/launch`)).json();
    return { s, code: l.shareCode as string, q: s.content.sections[0].questions as { id: string }[] };
  }

  it("shows a launched survey without weights or option scores", async () => {
    const { code } = await launched();
    const res = await call("GET", `/p/${code}`, undefined, "");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.closed).toBeNull();
    expect(body.org.nameAr).toBe("مطعم تجريبي");
    expect(JSON.stringify(body.survey)).not.toContain("weight");
    expect(JSON.stringify(body.survey)).not.toContain("scorePercent");
  });

  it("shows the Google survey's middle page once its Google link is set, and keeps it editable after launch", async () => {
    const s = await createSurvey("GMB_STANDARD", "تقييم الزيارة");
    const content = structuredClone(s.content);
    expect(content.pages.middle.enabled).toBe(true);
    const noLink = await call("POST", `/surveys/${s.id}/launch`);
    expect(noLink.status).toBe(422);
    expect((await noLink.json()).error.param).toBe("google.reviewUrl");
    content.google.reviewUrl = "https://g.page/r/example/review";
    await call("PUT", `/surveys/${s.id}`, { name: s.name, content });
    const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`)).json();
    // Labels, visibility and order are content, not structure: they change after launch.
    content.pages.middle.buttons.reverse();
    content.pages.middle.buttons[0].label.ar = "زر مخصص";
    expect((await call("PUT", `/surveys/${s.id}`, { name: s.name, content })).status).toBe(200);
    const body = await (await call("GET", `/p/${shareCode}`, undefined, "")).json();
    expect(body.survey.pages.middle.enabled).toBe(true);
    expect(body.survey.pages.middle.buttons.map((b: { kind: string }) => b.kind)).toEqual(["whatsapp", "survey", "google"]);
    expect(body.survey.google.reviewUrl).toBe("https://g.page/r/example/review");
  });

  it("scores on the server and stores the result", async () => {
    const { s, code, q } = await launched();
    const res = await call("POST", `/p/${code}/submit?source=qr`, { language: "ar", answers: { [q[0]!.id]: 4, [q[1]!.id]: 10, [q[2]!.id]: "ممتاز", junk: 1 }, score: 5 }, "");
    expect(res.status).toBe(201);
    expect((await res.json()).pubId).toMatch(/^RES-\d{6}$/);
    const [r] = await db.select().from(results);
    expect(r!.score).toBe(4.5);
    expect(r!.source).toBe("QR");
    expect(r!.answers).not.toHaveProperty("junk");
    const summary = await (await call("GET", `/surveys/${s.id}/results`)).json();
    expect(summary).toMatchObject({ total: 1, avgScore: 4.5 });
    const list = await (await call("GET", "/surveys")).json();
    expect(list.surveys[0]).toMatchObject({ results: 1, avgScore: 4.5 });
    expect(list.stats).toMatchObject({ responsesThisMonth: 1, avgScoreThisMonth: 4.5 });
  });

  it("rejects missing required answers and out-of-range values", async () => {
    const { code, q } = await launched();
    const missing = await call("POST", `/p/${code}/submit`, { language: "ar", answers: {} }, "");
    expect(missing.status).toBe(422);
    expect((await missing.json()).error.param).toBe(q[0]!.id);
    const range = await call("POST", `/p/${code}/submit`, { language: "ar", answers: { [q[0]!.id]: 9, [q[1]!.id]: 3 } }, "");
    expect(range.status).toBe(422);
  });

  it("a draft or completed survey takes no answers but keeps the business's look", async () => {
    const { s, code, q } = await launched();
    await call("POST", `/surveys/${s.id}/complete`);
    const view = await (await call("GET", `/p/${code}`, undefined, "")).json();
    expect(view).toMatchObject({ closed: "complete", org: { nameAr: "مطعم تجريبي" } });
    expect(view.brand.colors.primary).toBe("#2f6bfb");
    const res = await call("POST", `/p/${code}/submit`, { language: "ar", answers: { [q[0]!.id]: 5, [q[1]!.id]: 9 } }, "");
    expect(res.status).toBe(410);
  });

  it("stops at the maximum number of results", async () => {
    const { s, code, q } = await launched();
    const full = await (await call("GET", `/surveys/${s.id}`)).json();
    await call("PUT", `/surveys/${s.id}`, { name: full.name, content: full.content, maxResults: 1 });
    const answers = { [q[0]!.id]: 5, [q[1]!.id]: 9 };
    expect((await call("POST", `/p/${code}/submit`, { language: "ar", answers }, "")).status).toBe(201);
    expect((await call("POST", `/p/${code}/submit`, { language: "ar", answers }, "")).status).toBe(410);
  });

  it("unknown codes are 404", async () => {
    expect((await call("GET", "/p/zzzzzzz", undefined, "")).status).toBe(404);
    expect((await call("GET", "/p/../../x", undefined, "")).status).toBe(404);
  });
});
