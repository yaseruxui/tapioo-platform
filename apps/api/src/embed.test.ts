import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { grants, users } from "./db/schema.js";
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

async function launched() {
  const s = await (await call("POST", "/surveys", { type: "GMB_STANDARD", name: "رضا العملاء" })).json();
  const content = s.content;
  content.google.reviewUrl = "https://g.page/r/example";
  expect((await call("PUT", `/surveys/${s.id}`, { name: s.name, content })).status).toBe(200);
  const launch = await call("POST", `/surveys/${s.id}/launch`);
  expect(launch.status).toBe(200);
  const { shareCode } = await launch.json();
  const [rating, text, pd] = content.sections[0].questions as { id: string; fields?: { id: string; type: string }[] }[];
  const nameF = pd!.fields!.find((f) => f.type === "text")!.id;
  const phoneF = pd!.fields!.find((f) => f.type === "phone")!.id;
  const answer = (stars: number, comment: string) =>
    call("POST", `/p/${shareCode}/submit`, { language: "ar", answers: { [rating!.id]: stars, [text!.id]: comment, [pd!.id]: { [nameF]: "منى سامي", [phoneF]: "01011112222" } }, consent: true }, "");
  return { id: s.id as string, text: text!.id, pd: pd!.id, answer };
}

describe("embed widget", () => {
  it("shows only good, long comments with no contact details", async () => {
    const sv = await launched();
    expect((await sv.answer(5, "خدمة ممتازة، كلموني على 01099998888 للطلب")).status).toBe(201);
    expect((await sv.answer(2, "تجربة سيئة جدًا ولن أعود مرة أخرى")).status).toBe(201);
    expect((await sv.answer(5, "تمام")).status).toBe(201);
    const put = await call("PUT", `/surveys/${sv.id}/embed`, { textQuestionId: sv.text, nameQuestionId: sv.pd });
    expect(put.status).toBe(201);
    const { widget } = await put.json();
    expect(widget.token).toMatch(/^[A-Za-z0-9_-]{24}$/);
    const pub = await call("GET", `/embed/${widget.token}`, undefined, "");
    expect(pub.status).toBe(200);
    const body = await pub.json();
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).toMatchObject({ name: "منى س.", stars: 5, text: "خدمة ممتازة، كلموني على ••• للطلب" });
    expect(body.summary.count).toBe(3);
    const raw = JSON.stringify(body);
    expect(raw).not.toContain("01011112222");
    expect(raw).not.toContain("01099998888");
    expect(raw).not.toContain("سامي");
  });

  it("a new token or switching off stops the old embed", async () => {
    const sv = await launched();
    const { widget } = await (await call("PUT", `/surveys/${sv.id}/embed`, { textQuestionId: sv.text })).json();
    const { widget: fresh } = await (await call("POST", `/surveys/${sv.id}/embed/token`)).json();
    expect(fresh.token).not.toBe(widget.token);
    expect((await call("GET", `/embed/${widget.token}`, undefined, "")).status).toBe(404);
    expect((await call("GET", `/embed/${fresh.token}`, undefined, "")).status).toBe(200);
    await call("PUT", `/surveys/${sv.id}/embed`, { textQuestionId: sv.text, active: false });
    expect((await call("GET", `/embed/${fresh.token}`, undefined, "")).status).toBe(404);
  });

  it("rejects a non-text question and non-owners", async () => {
    const sv = await launched();
    expect((await call("PUT", `/surveys/${sv.id}/embed`, { textQuestionId: sv.pd })).status).toBe(422);
    const [owner] = await db.select().from(users);
    const [u] = await db.insert(users).values({ customerId: owner!.customerId, name: "موظف", email: "staff@example.com", status: "active", passwordHash: owner!.passwordHash }).returning();
    await db.insert(grants).values({ userId: u!.id, resourceType: "survey", resourceId: null, permissions: ["survey.results.view"] });
    const staff = cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: "very-secret-1" }, ""));
    expect((await call("PUT", `/surveys/${sv.id}/embed`, { textQuestionId: sv.text }, staff)).status).toBe(403);
    expect((await call("GET", `/embed/not-a-token`, undefined, "")).status).toBe(404);
  });
});
