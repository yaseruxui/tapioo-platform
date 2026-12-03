import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { posKeys, results } from "./db/schema.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;

function call(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = { cookie },
) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function setup() {
  db = await createTestDb();
  app = createApp({
    db,
    appOrigin: ORIGIN,
    participantLimiter: new RateLimiter(1000, 60_000),
  });
  const res = await call(
    "POST",
    "/customers/register",
    {
      orgNameAr: "مطعم تجريبي",
      name: "مالك",
      email: "owner@example.com",
      password: "very-secret-1",
      acceptTerms: true,
    },
    {},
  );
  cookie = res.headers.get("set-cookie")!.split(";")[0]!;
  const s = await (
    await call("POST", "/surveys", { type: "BASIC", name: "بعد الشراء" })
  ).json();
  const { shareCode } = await (
    await call("POST", `/surveys/${s.id}/launch`)
  ).json();
  const [rating, nps, text] = s.content.sections[0].questions.map(
    (q: { id: string }) => q.id,
  );
  const answers = { [rating]: 4, [nps]: 9, [text]: "تمام" };
  return { s, shareCode, answers };
}

describe("POS", () => {
  it("issues a key once, links invoices, and accepts one answer per invoice", async () => {
    const { s, shareCode, answers } = await setup();
    const created = await (
      await call("POST", "/pos/keys", { name: "كاشير 1", surveyId: s.id })
    ).json();
    expect(created.key).toMatch(/^tpk_/);
    const [stored] = await db.select().from(posKeys);
    expect(stored!.hash).not.toBe(created.key);
    const list = await (await call("GET", "/pos/keys")).json();
    expect(JSON.stringify(list)).not.toContain(created.key);

    const auth = { authorization: `Bearer ${created.key}` };
    expect(
      (
        await call(
          "POST",
          "/pos/invoices",
          { order: "A1" },
          { authorization: "Bearer tpk_wrongwrongwrongwrongwrong" },
        )
      ).status,
    ).toBe(401);
    const first = await call(
      "POST",
      "/pos/invoices",
      { order: "A1", cashier: "Ali", amount: 250 },
      auth,
    );
    expect(first.status).toBe(201);
    const { url } = await first.json();
    expect(url).toContain(`/s/${shareCode}?invoice=`);
    const again = await (
      await call("POST", "/pos/invoices", { order: "A1" }, auth)
    ).json();
    expect(again.url).toBe(url);

    const token = new URL(url).searchParams.get("invoice")!;
    expect(
      await (
        await call("GET", `/p/${shareCode}/invoice/${token}`, undefined, {})
      ).json(),
    ).toEqual({ used: false });
    const sub = await call(
      "POST",
      `/p/${shareCode}/submit`,
      { language: "ar", answers, invoice: token, sale: { order: "FAKE" } },
      {},
    );
    expect(sub.status).toBe(201);
    const [r] = await db.select().from(results);
    expect(r!.source).toBe("POS");
    expect(r!.sale).toEqual({
      order: "A1",
      cashier: "Ali",
      amount: 250,
      verified: true,
    });
    const dup = await call(
      "POST",
      `/p/${shareCode}/submit`,
      { language: "ar", answers, invoice: token },
      {},
    );
    expect(dup.status).toBe(409);
    expect((await dup.json()).error.code).toBe("invoice_used");
    expect(
      await (
        await call("GET", `/p/${shareCode}/invoice/${token}`, undefined, {})
      ).json(),
    ).toEqual({ used: true });
  });

  it("keeps link sale details unverified and shows them in results and export", async () => {
    const { s, shareCode, answers } = await setup();
    await call(
      "POST",
      `/p/${shareCode}/submit?source=pos`,
      { language: "ar", answers, sale: { order: "R-9", amount: 99.5 } },
      {},
    );
    const res = await (await call("GET", `/surveys/${s.id}/results`)).json();
    expect(res.results[0].sale).toEqual({
      order: "R-9",
      amount: 99.5,
      verified: false,
    });
    expect(res.results[0].source).toBe("POS");
    const csv = await (
      await call("GET", `/surveys/${s.id}/results/export`)
    ).text();
    expect(csv).toContain("رقم الفاتورة");
    expect(csv).toContain("R-9");
  });

  it("only owners manage keys", async () => {
    await setup();
    expect((await call("GET", "/pos/keys", undefined, {})).status).toBe(401);
    expect((await call("DELETE", "/pos/keys/not-a-uuid")).status).toBe(404);
  });
});
