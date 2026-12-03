import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import type { Ai, AiRequest } from "./lib/ai.js";
import { createTestDb } from "./test-db.js";
import { results } from "./db/schema.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;
let calls: AiRequest<unknown>[];
let answer: (req: AiRequest<unknown>) => unknown;

const fakeAi: Ai = {
  async json<T>(req: AiRequest<T>) {
    calls.push(req as AiRequest<unknown>);
    return req.schema.parse(answer(req as AiRequest<unknown>));
  },
};

function call(method: string, path: string, body?: unknown, c: string = cookie) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, ...(c ? { cookie: c } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

async function setup(ai?: Ai) {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN, participantLimiter: new RateLimiter(1000, 60_000), ai });
  cookie = cookieOf(await call("POST", "/customers/register", { orgNameAr: "مطعم تجريبي", name: "مالك", email: "owner@example.com", password: "very-secret-1", acceptTerms: true }, ""));
}

beforeEach(() => {
  calls = [];
  answer = () => ({});
});

async function launched() {
  const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
  const { shareCode } = await (await call("POST", `/surveys/${s.id}/launch`)).json();
  const [rating, nps, text] = s.content.sections[0].questions.map((q: { id: string }) => q.id);
  const submit = (r: number, t: string) => call("POST", `/p/${shareCode}/submit`, { language: "ar", answers: { [rating]: r, [nps]: 8, [text]: t } }, "");
  return { s, submit };
}

describe("AI features", () => {
  it("say they are not connected without a key", async () => {
    await setup();
    expect(await (await call("GET", "/ai/status")).json()).toEqual({ enabled: false });
    const { s } = await launched();
    const res = await call("POST", `/surveys/${s.id}/ai-reports`, {});
    expect(res.status).toBe(503);
    expect((await res.json()).error.code).toBe("ai_not_configured");
  });

  it("translates only empty texts and saves nothing", async () => {
    await setup(fakeAi);
    const s = await (await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })).json();
    const content = { ...s.content, language: "both" };
    content.sections[0].questions[2].text.en = "";
    answer = (req) => ({ items: (JSON.parse(req.prompt.replace(/<\/?texts>/g, "")) as { key: string }[]).map((i) => ({ key: i.key, text: `EN:${i.key}` })) });
    const res = await call("POST", `/surveys/${s.id}/translate`, { content, from: "ar", to: "en" });
    expect(res.status).toBe(200);
    const out = await res.json();
    expect(out.translated).toBe(2);
    expect(out.content.title.en).toBe("EN:title");
    expect(out.content.sections[0].questions[2].text.en).toBe("EN:sections.0.questions.2.text");
    expect(out.content.sections[0].questions[0].text.en).toBe(s.content.sections[0].questions[0].text.en);
    const again = await (await call("GET", `/surveys/${s.id}`)).json();
    expect(again.content.title.en).toBe("");
  });

  it("builds a report from redacted comments and keeps it", async () => {
    await setup(fakeAi);
    const { s, submit } = await launched();
    await submit(5, "الأكل ممتاز والخدمة سريعة");
    await submit(2, "تأخير كبير، رقمي 01012345678");
    expect((await call("POST", `/surveys/${s.id}/ai-reports`, {})).status).toBe(422);
    await submit(4, "المكان نظيف");
    answer = () => ({ summary: "ملخص", strengths: ["الأكل"], issues: ["التأخير"], topics: [{ name: "السرعة", sentiment: "negative", mentions: 1, quote: "تأخير كبير" }], actions: ["زيادة موظف"] });
    const res = await call("POST", `/surveys/${s.id}/ai-reports`, {});
    expect(res.status).toBe(201);
    const { report } = await res.json();
    expect(report).toMatchObject({ responses: 3, comments: 3, report: { summary: "ملخص" } });
    expect(calls.at(-1)!.prompt).not.toContain("01012345678");
    expect(calls.at(-1)!.prompt).toContain("<comments>");
    const list = await (await call("GET", `/surveys/${s.id}/ai-reports`)).json();
    expect(list.reports).toHaveLength(1);
  });

  it("suggests a complaint reply without sending anything", async () => {
    await setup(fakeAi);
    const { s, submit } = await launched();
    await submit(1, "الطلب وصل بارد");
    const [r] = await db.select().from(results);
    const complaint = await (await call("POST", `/complaints/by-result/${r!.id}/open`)).json();
    answer = () => ({ reply: "  نعتذر عن التجربة  " });
    const res = await call("POST", `/complaints/${complaint.id}/suggest-reply`, {});
    expect(await res.json()).toEqual({ reply: "نعتذر عن التجربة" });
    expect(calls.at(-1)!.prompt).toContain("الطلب وصل بارد");
  });
});
