import { beforeEach, describe, expect, it } from "vitest";
import { createApp } from "./app.js";
import type { Db } from "./db/client.js";
import { customers, sessions, users } from "./db/schema.js";
import { createTestDb } from "./test-db.js";

const ORIGIN = "http://localhost:5173";
const demo = {
  orgNameAr: "مطعم تجريبي",
  name: "مستخدم تجريبي",
  email: "owner@example.com",
  password: "very-secret-1",
  acceptTerms: true,
};

let db: Db;
let app: ReturnType<typeof createApp>;
let cookie: string;

function call(method: string, path: string, body?: unknown, c = cookie) {
  return app.request(`/api${path}`, {
    method,
    headers: { "content-type": "application/json", origin: ORIGIN, cookie: c },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const cookieOf = (res: Response) => res.headers.get("set-cookie")?.split(";")[0] ?? "";

beforeEach(async () => {
  db = await createTestDb();
  app = createApp({ db, appOrigin: ORIGIN });
  cookie = cookieOf(await call("POST", "/customers/register", demo, ""));
});

describe("account", () => {
  it("needs a session", async () => {
    expect((await call("GET", "/organization/members", undefined, "")).status).toBe(401);
  });

  it("updates the profile", async () => {
    const res = await call("PATCH", "/account/profile", { name: "اسم جديد", phone: "+201000000001" });
    expect(res.status).toBe(200);
    expect((await res.json()).user).toMatchObject({ name: "اسم جديد", phone: "+201000000001" });
  });

  it("changes the password and ends other sessions only", async () => {
    const other = cookieOf(await call("POST", "/auth/session", { email: demo.email, password: demo.password }, ""));
    expect(await db.select().from(sessions)).toHaveLength(2);

    const wrong = await call("POST", "/account/password", { currentPassword: "nope-nope", newPassword: "new-secret-2" });
    expect(wrong.status).toBe(422);
    expect((await wrong.json()).error.param).toBe("currentPassword");

    const ok = await call("POST", "/account/password", { currentPassword: demo.password, newPassword: "new-secret-2" });
    expect(ok.status).toBe(204);
    expect((await call("GET", "/auth/me")).status).toBe(200);
    expect((await call("GET", "/auth/me", undefined, other)).status).toBe(401);
    const signIn = await call("POST", "/auth/session", { email: demo.email, password: "new-secret-2" }, "");
    expect(signIn.status).toBe(200);
  });

  it("owner edits the organisation", async () => {
    const res = await call("PATCH", "/organization/profile", {
      orgNameAr: "مطعم معدّل",
      orgNameEn: "Edited",
      sector: "",
      timezone: "Africa/Cairo",
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ orgNameAr: "مطعم معدّل", orgNameEn: "Edited", sector: null });
    const [c] = await db.select().from(customers);
    expect(c!.country).toBe("EG");
  });

  it("employee cannot edit the organisation or brand", async () => {
    const [owner] = await db.select().from(users);
    await db.insert(users).values({
      customerId: owner!.customerId,
      name: "موظف",
      email: "staff@example.com",
      status: "active",
      passwordHash: owner!.passwordHash,
    });
    const staff = cookieOf(await call("POST", "/auth/session", { email: "staff@example.com", password: demo.password }, ""));
    const org = await call("PATCH", "/organization/profile", { orgNameAr: "x x", timezone: "Africa/Cairo" }, staff);
    expect(org.status).toBe(403);
    const brand = await call("GET", "/brand-theme", undefined, staff);
    expect(brand.status).toBe(200);
    const put = await call("PUT", "/brand-theme", { ...(await brand.json()) }, staff);
    expect(put.status).toBe(403);
    const members = await (await call("GET", "/organization/members", undefined, staff)).json();
    expect(members.members.map((m: { email: string }) => m.email)).toEqual(["owner@example.com", "staff@example.com"]);
    expect(members.members[0].passwordHash).toBeUndefined();
  });

  it("saves the brand theme and rejects bad colours", async () => {
    const theme = await (await call("GET", "/brand-theme")).json();
    expect(theme.colors.primary).toBe("#2f6bfb");
    const bad = await call("PUT", "/brand-theme", { ...theme, colors: { ...theme.colors, primary: "red" } });
    expect(bad.status).toBe(422);
    const ok = await call("PUT", "/brand-theme", { fontAr: "Cairo", fontEn: "Cairo", colors: { ...theme.colors, primary: "#ff0000" } });
    expect(ok.status).toBe(200);
    expect((await ok.json()).colors.primary).toBe("#ff0000");
  });

  it("stores a raster logo, keeps it when omitted, and refuses SVG", async () => {
    const theme = await (await call("GET", "/brand-theme")).json();
    expect(theme.logo).toBeNull();
    const png = "data:image/png;base64,iVBORw0KGgo=";
    const set = await call("PUT", "/brand-theme", { ...theme, logo: png });
    expect((await set.json()).logo).toBe(png);
    const { logo: _l, ...rest } = theme;
    const kept = await call("PUT", "/brand-theme", { ...rest, fontAr: "Cairo" });
    expect((await kept.json()).logo).toBe(png);
    const svg = await call("PUT", "/brand-theme", { ...theme, logo: "data:image/svg+xml;base64,PHN2Zz4=" });
    expect(svg.status).toBe(422);
    const cleared = await call("PUT", "/brand-theme", { ...theme, logo: null });
    expect((await cleared.json()).logo).toBeNull();
  });

  it("lists the activity log newest first", async () => {
    await call("PATCH", "/account/profile", { name: "اسم جديد" });
    const { entries } = await (await call("GET", "/organization/activity")).json();
    expect(entries.map((e: { action: string }) => e.action)).toEqual(["account.profile_updated", "account.registered"]);
    expect(entries[0].userName).toBe("اسم جديد");
  });

  it("only shows this organisation's members", async () => {
    await call("POST", "/customers/register", { ...demo, email: "other@example.com" }, "");
    const { members } = await (await call("GET", "/organization/members")).json();
    expect(members).toHaveLength(1);
  });
});
