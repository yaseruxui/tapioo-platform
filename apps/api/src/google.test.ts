import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { googleReviews } from "./db/schema.js";
import type { Ai, AiRequest } from "./lib/ai.js";
import { readState, type GoogleConfig } from "./lib/google.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;
let googleCalls: { method: string; url: string; body?: string }[];
let replies: Record<string, string>;
let aiCalls: AiRequest<unknown>[];

const LOC = "accounts/1/locations/9";
const review = (
  id: string,
  stars: string,
  comment: string,
  reply?: string,
) => ({
  name: `${LOC}/reviews/${id}`,
  reviewer: { displayName: "Sara Ahmed" },
  starRating: stars,
  comment,
  createTime: new Date(Date.now() - 86_400_000).toISOString(),
  updateTime: new Date(Date.now() - 86_400_000).toISOString(),
  ...(reply
    ? { reviewReply: { comment: reply, updateTime: new Date().toISOString() } }
    : {}),
});

const fakeFetch = (async (
  input: string | URL | Request,
  init: RequestInit = {},
) => {
  const url = String(input);
  const method = init.method ?? "GET";
  googleCalls.push({
    method,
    url,
    body: init.body ? String(init.body) : undefined,
  });
  const json = (b: unknown, status = 200) =>
    new Response(JSON.stringify(b), {
      status,
      headers: { "content-type": "application/json" },
    });
  if (url.startsWith("https://oauth2.googleapis.com/token")) {
    const p = new URLSearchParams(String(init.body));
    if (p.get("grant_type") === "authorization_code")
      return json({
        access_token: "a",
        refresh_token: "refresh-secret",
        expires_in: 3600,
      });
    return json({ access_token: "a", expires_in: 3600 });
  }
  if (url.startsWith("https://mybusinessaccountmanagement"))
    return json({ accounts: [{ name: "accounts/1" }] });
  if (url.includes("mybusinessbusinessinformation"))
    return json({
      locations: [
        {
          name: "locations/9",
          title: "فرع المعادي",
          storefrontAddress: { locality: "القاهرة" },
        },
      ],
    });
  if (url.includes("/reviews?"))
    return json({
      reviews: [
        review("r1", "FIVE", "أكل ممتاز"),
        review("r2", "TWO", "الخدمة بطيئة"),
        review("r3", "FOUR", "حلو", "شكرًا"),
      ],
    });
  const m = url.match(/\/reviews\/(\w+)\/reply$/);
  if (m) {
    if (method === "DELETE") return new Response(null, { status: 204 });
    const { comment } = JSON.parse(String(init.body)) as { comment: string };
    replies[m[1]!] = comment;
    return json({ comment, updateTime: new Date().toISOString() });
  }
  return json({}, 404);
}) as typeof fetch;

const cfg: GoogleConfig = {
  clientId: "cid",
  clientSecret: "csecret",
  fetch: fakeFetch,
};
const fakeAi: Ai = {
  async json<T>(req: AiRequest<T>) {
    aiCalls.push(req as AiRequest<unknown>);
    return req.schema.parse({ reply: "شكرًا لزيارتك يا سارة" });
  },
};

function call(
  method: string,
  path: string,
  body?: unknown,
  c: string = cookie,
) {
  return app.request(`/api${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      origin: ORIGIN,
      ...(c ? { cookie: c } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) =>
  res.headers.get("set-cookie")?.split(";")[0] ?? "";

async function setup(google?: GoogleConfig, ai?: Ai) {
  db = await createTestDb();
  app = createApp({
    db,
    appOrigin: ORIGIN,
    participantLimiter: new RateLimiter(1000, 60_000),
    google,
    ai,
    cronSecret: "cron",
  });
  cookie = cookieOf(
    await call(
      "POST",
      "/customers/register",
      {
        orgNameAr: "مطعم تجريبي",
        name: "مالك",
        email: "owner@example.com",
        password: "very-secret-1",
        acceptTerms: true,
      },
      "",
    ),
  );
}

async function connect() {
  const { url } = await (await call("POST", "/google/connect")).json();
  const state = new URL(url).searchParams.get("state")!;
  const res = await call(
    "GET",
    `/google/callback?code=abc&state=${encodeURIComponent(state)}`,
  );
  expect(res.status).toBe(302);
  expect(res.headers.get("location")).toBe("/google-reviews?connected=1");
  expect(
    (
      await call("PUT", "/google/locations", {
        names: [LOC, "accounts/2/locations/5"],
      })
    ).status,
  ).toBe(200);
}

beforeEach(() => {
  googleCalls = [];
  replies = {};
  aiCalls = [];
});

describe("google reviews", () => {
  it("explains it is not configured", async () => {
    await setup();
    const st = await (await call("GET", "/google/status")).json();
    expect(st).toMatchObject({
      configured: false,
      connected: false,
      owner: true,
    });
    expect((await call("POST", "/google/connect")).status).toBe(503);
  });

  it("rejects a forged or missing state", async () => {
    await setup(cfg);
    const res = await call(
      "GET",
      "/google/callback?code=abc&state=bad.sig",
      undefined,
      "",
    );
    expect(res.headers.get("location")).toBe("/google-reviews?error=expired");
  });

  it("connects, stores the token encrypted, and syncs only Google's own locations", async () => {
    await setup(cfg);
    const { url } = await (await call("POST", "/google/connect")).json();
    expect(url).toContain("business.manage");
    expect(
      readState(cfg, new URL(url).searchParams.get("state")!),
    ).not.toBeNull();
    await connect();
    const st = await (await call("GET", "/google/status")).json();
    expect(st.connected).toBe(true);
    expect(st.locations).toHaveLength(1);
    expect(st.locations[0].title).toBe("فرع المعادي");
    expect(st.unreplied).toBe(2);
    const rows = await db.select().from(googleReviews);
    expect(rows).toHaveLength(3);
    const conn = await db.execute(
      `select refresh_token from google_connections`,
    );
    expect(JSON.stringify(conn)).not.toContain("refresh-secret");

    const low = await (await call("GET", "/google/reviews?filter=low")).json();
    expect(low.reviews.map((r: { comment: string }) => r.comment)).toEqual([
      "الخدمة بطيئة",
    ]);
    expect(low.stats).toMatchObject({ total: 3, unreplied: 2 });
  });

  it("drafts with AI without publishing, then publishes on request", async () => {
    await setup(cfg, fakeAi);
    await connect();
    const { reviews } = await (
      await call("GET", "/google/reviews?filter=unreplied")
    ).json();
    const target = reviews.find((r: { stars: number }) => r.stars === 2);
    const d = await (
      await call("POST", `/google/reviews/${target.id}/draft`)
    ).json();
    expect(d.draft).toBe("شكرًا لزيارتك يا سارة");
    expect(aiCalls[0]!.prompt).toContain("<review>");
    expect(Object.keys(replies)).toHaveLength(0);
    const res = await call("PUT", `/google/reviews/${target.id}/reply`, {
      reply: "نعتذر عن التأخير",
    });
    expect(res.status).toBe(200);
    expect(replies.r2).toBe("نعتذر عن التأخير");
    const after = await (
      await call("GET", "/google/reviews?filter=unreplied")
    ).json();
    expect(after.reviews).toHaveLength(1);
    expect(
      (await call("DELETE", `/google/reviews/${target.id}/reply`)).status,
    ).toBe(204);
  });

  it("auto-replies on the schedule only above the owner's threshold", async () => {
    await setup(cfg, fakeAi);
    await connect();
    expect(
      (
        await call("PUT", "/google/settings", {
          autoReply: true,
          autoReplyMinStars: 4,
        })
      ).status,
    ).toBe(200);
    const res = await app.request("/api/cron/alerts", {
      headers: { authorization: "Bearer cron" },
    });
    expect(res.status).toBe(200);
    expect(Object.keys(replies)).toEqual(["r1"]);
    const auto = await (
      await call("GET", "/google/reviews?filter=auto")
    ).json();
    expect(auto.reviews).toHaveLength(1);
  });

  it("refuses auto-reply without an AI key", async () => {
    await setup(cfg);
    await connect();
    const res = await call("PUT", "/google/settings", { autoReply: true });
    expect(res.status).toBe(503);
  });
});
