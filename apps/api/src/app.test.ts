import { beforeAll, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { createTestDb } from "./test-db.js";

let app: ReturnType<typeof createApp>;
beforeAll(async () => {
  app = createApp({ db: await createTestDb() });
});

describe("api", () => {
  it("health", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it("reports 28 permissions", async () => {
    const res = await app.request("/api/meta/permissions");
    expect((await res.json()).total).toBe(28);
  });

  it("unknown route uses the error shape in Arabic", async () => {
    const res = await app.request("/api/nope");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { type: "not_found", code: "not_found", message: "المسار غير موجود" } });
  });

  it("validation errors come back in Arabic", async () => {
    const res = await app.request("/api/scoring/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questions: [] }),
    });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.error.type).toBe("validation_error");
    expect(body.error.param).toBe("questions");
    expect(body.error.message).toMatch(/[؀-ۿ]/);
  });

  it("scoring preview warns when weights cap the score", async () => {
    const res = await app.request("/api/scoring/preview", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        questions: [
          { id: "branch", type: "SINGLE_CHOICE", weight: 10, options: [{ id: "r", label: "الرياض", scorePercent: 0 }] },
          { id: "a", type: "RATING", weight: 10, max: 5 },
        ],
        answers: { branch: "r", a: 5 },
      }),
    });
    const body = await res.json();
    expect(body.score).toBe(2.5);
    expect(body.maxAchievable).toBe(2.5);
  });
});
