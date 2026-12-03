import { describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import { RateLimiter } from "./auth/rate-limit.js";
import type { Db } from "./db/client.js";
import { alertLogs } from "./db/schema.js";
import { mailerFromEnv, type EmailMessage, type Mailer } from "./lib/email.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;
let sent: EmailMessage[];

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

async function setup(withMail = true) {
  sent = [];
  const mailer: Mailer = { send: async (m) => void sent.push(m) };
  db = await createTestDb();
  app = createApp({
    db,
    appOrigin: ORIGIN,
    participantLimiter: new RateLimiter(1000, 60_000),
    mailer: withMail ? mailer : undefined,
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

describe("email", () => {
  it("is off without a provider", async () => {
    await setup(false);
    expect(await (await call("GET", "/meta/features")).json()).toEqual({
      ai: false,
      email: false,
    });
    expect(
      (
        await call(
          "POST",
          "/auth/forgot-password",
          { email: "owner@example.com" },
          "",
        )
      ).status,
    ).toBe(503);
  });

  it("resets a password once with an emailed link and signs out other sessions", async () => {
    await setup();
    const unknown = await call(
      "POST",
      "/auth/forgot-password",
      { email: "nobody@example.com" },
      "",
    );
    expect(await unknown.json()).toEqual({ ok: true });
    expect(sent).toHaveLength(0);
    await call(
      "POST",
      "/auth/forgot-password",
      { email: "owner@example.com" },
      "",
    );
    expect(sent).toHaveLength(1);
    const token = new URL(sent[0]!.action!.url).searchParams.get("token")!;
    expect(
      sent[0]!.action!.url.startsWith(`${ORIGIN}/reset-password?token=`),
    ).toBe(true);
    expect(
      (
        await call(
          "POST",
          "/auth/reset-password",
          { token, password: "brand-new-pass" },
          "",
        )
      ).status,
    ).toBe(200);
    expect((await call("GET", "/auth/me")).status).toBe(401);
    expect(
      (
        await call(
          "POST",
          "/auth/reset-password",
          { token, password: "another-pass-1" },
          "",
        )
      ).status,
    ).toBe(410);
    expect(
      (
        await call(
          "POST",
          "/auth/session",
          { email: "owner@example.com", password: "brand-new-pass" },
          "",
        )
      ).status,
    ).toBe(200);
  });

  it("emails alert recipients and new team members", async () => {
    await setup();
    const me = await (await call("GET", "/auth/me")).json();
    const s = await (
      await call("POST", "/surveys", { type: "BASIC", name: "رضا العملاء" })
    ).json();
    const { shareCode } = await (
      await call("POST", `/surveys/${s.id}/launch`)
    ).json();
    const res = await call("POST", "/smart-alerts", {
      name: "كل رد",
      event: "response.new",
      params: {},
      frequency: "instant",
      scope: [],
      recipients: [me.user.id],
    });
    expect(res.status).toBe(201);
    const [r, n, t] = s.content.sections[0].questions.map(
      (q: { id: string }) => q.id,
    );
    await call(
      "POST",
      `/p/${shareCode}/submit`,
      { language: "ar", answers: { [r]: 5, [n]: 9, [t]: "ممتاز" } },
      "",
    );
    const alert = sent.find((m) => m.subject.includes("كل رد"))!;
    expect(alert.to).toBe("owner@example.com");
    expect(alert.text).toContain("«رضا العملاء»");
    const [log] = await db.select().from(alertLogs);
    expect(log!.emailSent).toBe(true);

    const added = await (
      await call("POST", "/organization/members", {
        name: "موظف",
        email: "staff@example.com",
      })
    ).json();
    expect(added.emailed).toBe(true);
    const welcome = sent.find((m) => m.to === "staff@example.com")!;
    expect(welcome.text).not.toContain(added.tempPassword);
  });

  it("calls Resend with the key", async () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const m = mailerFromEnv(
      { RESEND_API_KEY: "re_x", EMAIL_FROM: "Tapioo <no-reply@example.com>" },
      (async (url: string, init: RequestInit) => {
        calls.push({ url, init });
        return new Response("{}", { status: 200 });
      }) as typeof fetch,
    )!;
    await m.send({ to: "a@example.com", subject: "s", text: "<b>hi</b>" });
    expect(calls[0]!.url).toBe("https://api.resend.com/emails");
    const body = JSON.parse(String(calls[0]!.init.body));
    expect(body.html).toContain("&lt;b&gt;hi&lt;/b&gt;");
    expect(mailerFromEnv({})).toBeUndefined();
  });
});
