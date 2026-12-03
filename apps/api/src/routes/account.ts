import { and, desc, eq, ne } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { currentSessionId } from "../auth/session.js";
import { brandThemes, customers, activityLog, sessions, users } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError } from "../lib/errors.js";
import { requireAuth, toMe } from "./auth.js";
import { entitlementsOf, usageOf } from "../lib/plan.js";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional();

const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9\s-]{8,16}$/, { error: "رقم الجوال غير صحيح" })
  .or(z.literal(""))
  .transform((v) => (v === "" ? null : v))
  .nullable()
  .optional();

const profileBody = z.object({
  name: z.string().trim().min(2, { error: "اكتب اسمك" }).max(80),
  phone,
  locale: z.enum(["ar", "en"]).optional(),
});

const TIMEZONES = ["Africa/Cairo", "Asia/Riyadh", "Asia/Dubai", "Asia/Amman", "Asia/Kuwait", "Asia/Qatar", "Europe/London"] as const;

const organizationBody = z.object({
  orgNameAr: z.string().trim().min(2, { error: "اكتب اسم المنشأة" }).max(120),
  orgNameEn: optionalText(120),
  sector: optionalText(60),
  city: optionalText(60),
  vatNumber: optionalText(30),
  address: optionalText(200),
  timezone: z.enum(TIMEZONES, { error: "المنطقة الزمنية غير مدعومة" }),
});

const passwordBody = z.object({
  currentPassword: z.string().min(1, { error: "اكتب كلمة المرور الحالية" }).max(128),
  newPassword: z
    .string()
    .min(8, { error: "كلمة المرور يجب ألا تقل عن 8 أحرف" })
    .max(128, { error: "كلمة المرور طويلة جدًا" }),
});

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, { error: "اللون يجب أن يكون بصيغة ‎#RRGGBB" });
const FONTS = ["IBM Plex Sans Arabic", "Cairo", "Tajawal", "Almarai", "Noto Kufi Arabic", "Readex Pro"] as const;

export const brandBody = z.object({
  fontAr: z.enum(FONTS, { error: "الخط غير مدعوم" }),
  fontEn: z.enum(FONTS, { error: "الخط غير مدعوم" }),
  colors: z.object({
    primary: hex,
    background: hex,
    card: hex,
    text: hex,
    buttonText: hex,
  }),
  /** A small raster image as a data URL. SVG is refused because it can carry scripts. */
  logo: z
    .string()
    .max(400_000, { error: "حجم الشعار كبير، اختر صورة أصغر" })
    .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/, { error: "صيغة الشعار غير مدعومة" })
    .nullable()
    .optional(),
});

export const DEFAULT_BRAND_COLORS = {
  primary: "#2f6bfb",
  background: "#f5f7fb",
  card: "#ffffff",
  text: "#0a1220",
  buttonText: "#ffffff",
};

const ownerOnly = (role: string) => {
  if (role !== "owner") throw forbidden();
};

function organizationView(c: typeof customers.$inferSelect) {
  return {
    orgNameAr: c.orgNameAr,
    orgNameEn: c.orgNameEn,
    sector: c.sector,
    city: c.city,
    vatNumber: c.vatNumber,
    address: c.address,
    timezone: c.timezone,
  };
}

function brandView(b: typeof brandThemes.$inferSelect | undefined) {
  return {
    fontAr: b?.fontAr ?? "IBM Plex Sans Arabic",
    fontEn: b?.fontEn ?? "IBM Plex Sans Arabic",
    colors: { ...DEFAULT_BRAND_COLORS, ...(b?.colors ?? {}) },
    logo: b?.logoUrl ?? null,
    updatedAt: b?.updatedAt ?? null,
  };
}

export const account = new Hono<AppEnv>()
  .use("/account/*", requireAuth)
  .use("/organization/*", requireAuth)
  .use("/brand-theme", requireAuth)
  /** The account's plan, what it allows, and how much is in use. */
  .get("/account/plan", async (c) => {
    const s = c.get("session")!;
    return c.json({ plan: s.customer.plan, entitlements: entitlementsOf(s.customer), usage: await usageOf(c.get("db"), s.customer.id) });
  })

  .patch("/account/profile", async (c) => {
    const s = c.get("session")!;
    const body = profileBody.parse(await c.req.json());
    const db = c.get("db");
    const [user] = await db
      .update(users)
      .set({ name: body.name, phone: body.phone ?? null, ...(body.locale ? { locale: body.locale } : {}), updatedAt: new Date() })
      .where(eq(users.id, s.user.id))
      .returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "account.profile_updated" });
    return c.json(toMe({ user: user!, customer: s.customer }));
  })

  .post("/account/password", async (c) => {
    const s = c.get("session")!;
    const body = passwordBody.parse(await c.req.json());
    const db = c.get("db");
    const ok = s.user.passwordHash ? await verifyPassword(body.currentPassword, s.user.passwordHash) : false;
    if (!ok) throw new HttpError(422, "validation_error", "wrong_password", "كلمة المرور الحالية غير صحيحة", "currentPassword");
    if (body.currentPassword === body.newPassword) {
      throw new HttpError(422, "validation_error", "same_password", "اختر كلمة مرور جديدة مختلفة عن الحالية", "newPassword");
    }
    await db
      .update(users)
      .set({ passwordHash: await hashPassword(body.newPassword), updatedAt: new Date() })
      .where(eq(users.id, s.user.id));
    // Sign out every other device; this one stays signed in.
    const current = await db.select({ id: sessions.id }).from(sessions).where(eq(sessions.userId, s.user.id));
    const keep = currentSessionId(c);
    if (keep) {
      await db.delete(sessions).where(and(eq(sessions.userId, s.user.id), ne(sessions.id, keep)));
    }
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: "account.password_changed",
      details: { otherSessionsEnded: Math.max(0, current.length - 1) },
    });
    return c.body(null, 204);
  })

  .get("/organization/profile", (c) => {
    const s = c.get("session")!;
    return c.json(organizationView(s.customer));
  })

  .patch("/organization/profile", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const body = organizationBody.parse(await c.req.json());
    const db = c.get("db");
    const [customer] = await db
      .update(customers)
      .set({
        orgNameAr: body.orgNameAr,
        orgNameEn: body.orgNameEn ?? null,
        sector: body.sector ?? null,
        city: body.city ?? null,
        vatNumber: body.vatNumber ?? null,
        address: body.address ?? null,
        timezone: body.timezone,
        updatedAt: new Date(),
      })
      .where(eq(customers.id, s.customer.id))
      .returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "organization.updated" });
    return c.json(organizationView(customer!));
  })

  .get("/organization/members", async (c) => {
    const s = c.get("session")!;
    const rows = await c
      .get("db")
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        status: users.status,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(eq(users.customerId, s.customer.id))
      .orderBy(users.createdAt);
    return c.json({ members: rows });
  })

  .get("/organization/activity", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const rows = await c
      .get("db")
      .select({ id: activityLog.id, action: activityLog.action, at: activityLog.at, userName: users.name })
      .from(activityLog)
      .leftJoin(users, eq(users.id, activityLog.userId))
      .where(eq(activityLog.customerId, s.customer.id))
      .orderBy(desc(activityLog.at))
      .limit(50);
    return c.json({ entries: rows });
  })

  .get("/brand-theme", async (c) => {
    const s = c.get("session")!;
    const [row] = await c.get("db").select().from(brandThemes).where(eq(brandThemes.customerId, s.customer.id));
    return c.json(brandView(row));
  })

  .put("/brand-theme", async (c) => {
    const s = c.get("session")!;
    ownerOnly(s.user.role);
    const body = brandBody.parse(await c.req.json());
    const db = c.get("db");
    const values = {
      fontAr: body.fontAr,
      fontEn: body.fontEn,
      colors: body.colors,
      ...(body.logo !== undefined ? { logoUrl: body.logo } : {}),
      updatedAt: new Date(),
    };
    const [row] = await db
      .insert(brandThemes)
      .values({ customerId: s.customer.id, ...values })
      .onConflictDoUpdate({ target: brandThemes.customerId, set: values })
      .returning();
    await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "brand.updated" });
    return c.json(brandView(row));
  });
