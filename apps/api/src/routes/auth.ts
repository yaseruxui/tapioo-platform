import { eq } from "drizzle-orm";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { RateLimiter } from "../auth/rate-limit.js";
import { createSession, destroySession, type SessionInfo } from "../auth/session.js";
import { brandThemes, customers, users } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { HttpError } from "../lib/errors.js";

const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "البريد الإلكتروني غير صحيح" }).max(254));

const password = z
  .string()
  .min(8, { error: "كلمة المرور يجب ألا تقل عن 8 أحرف" })
  .max(128, { error: "كلمة المرور طويلة جدًا" });

export const registerBody = z.object({
  orgNameAr: z.string().trim().min(2, { error: "اكتب اسم المنشأة" }).max(120),
  orgNameEn: z.string().trim().max(120).optional(),
  name: z.string().trim().min(2, { error: "اكتب اسمك" }).max(80),
  email,
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9\s-]{8,16}$/, { error: "رقم الجوال غير صحيح" })
    .optional(),
  password,
  acceptTerms: z.literal(true, { error: "يجب الموافقة على الشروط وسياسة الخصوصية" }),
  locale: z.enum(["ar", "en"]).default("ar"),
});

const signInBody = z.object({ email, password: z.string().min(1, { error: "اكتب كلمة المرور" }).max(128) });

export const POLICY_VERSION = "2026-12";

const badCredentials = () =>
  new HttpError(401, "auth_error", "invalid_credentials", "البريد الإلكتروني أو كلمة المرور غير صحيحة");

/** Public view of the signed-in user. Never includes the password hash. */
export function toMe(s: SessionInfo) {
  return {
    user: {
      id: s.user.id,
      name: s.user.name,
      email: s.user.email,
      phone: s.user.phone,
      role: s.user.role,
      status: s.user.status,
      locale: s.user.locale,
      emailVerified: s.user.emailVerifiedAt !== null,
    },
    customer: {
      id: s.customer.id,
      orgNameAr: s.customer.orgNameAr,
      orgNameEn: s.customer.orgNameEn,
      timezone: s.customer.timezone,
      plan: s.customer.plan,
      featureFlags: s.customer.featureFlags,
    },
  };
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get("session")) throw new HttpError(401, "auth_error", "unauthenticated", "يجب تسجيل الدخول أولًا");
  await next();
});

export function authRoutes(limiter = new RateLimiter(10, 15 * 60_000)) {
  return new Hono<AppEnv>()
    .post("/customers/register", async (c) => {
      const body = registerBody.parse(await c.req.json());
      const db = c.get("db");

      const exists = await db.select({ id: users.id }).from(users).where(eq(users.email, body.email)).limit(1);
      if (exists.length) {
        throw new HttpError(409, "conflict", "email_taken", "هذا البريد مسجّل لدينا، جرّب تسجيل الدخول", "email");
      }

      const passwordHash = await hashPassword(body.password);
      const { customer, user } = await db.transaction(async (tx) => {
        const [customer] = await tx
          .insert(customers)
          .values({
            orgNameAr: body.orgNameAr,
            orgNameEn: body.orgNameEn ?? null,
            policyVersionAccepted: POLICY_VERSION,
            policyAcceptedAt: new Date(),
          })
          .returning();
        const [user] = await tx
          .insert(users)
          .values({
            customerId: customer!.id,
            role: "owner",
            status: "active",
            name: body.name,
            email: body.email,
            phone: body.phone ?? null,
            passwordHash,
            locale: body.locale,
          })
          .returning();
        await tx.insert(brandThemes).values({ customerId: customer!.id });
        return { customer: customer!, user: user! };
      });

      await createSession(db, c, user.id, c.get("secureCookies"));
      await logActivity(db, c, { customerId: customer.id, userId: user.id, action: "account.registered" });
      return c.json(toMe({ user, customer }), 201);
    })

    .post("/auth/session", async (c) => {
      const body = signInBody.parse(await c.req.json());
      const db = c.get("db");
      const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
      const key = `${body.email}|${ip}`;
      const wait = limiter.hit(key);
      if (wait > 0) {
        c.header("Retry-After", String(wait));
        throw new HttpError(
          429,
          "rate_limit_error",
          "too_many_attempts",
          `محاولات كثيرة، حاول بعد ${Math.ceil(wait / 60)} دقيقة`,
        );
      }

      const rows = await db
        .select({ user: users, customer: customers })
        .from(users)
        .innerJoin(customers, eq(customers.id, users.customerId))
        .where(eq(users.email, body.email))
        .limit(1);
      const row = rows[0];
      // Verify even when the user is missing so timing does not reveal which emails exist.
      const ok = await verifyPassword(body.password, row?.user.passwordHash ?? DUMMY_HASH);
      if (!row || !row.user.passwordHash || !ok) throw badCredentials();
      if (row.user.status === "disabled") {
        throw new HttpError(403, "permission_error", "account_disabled", "هذا الحساب موقوف، تواصل مع مدير المنشأة");
      }

      limiter.reset(key);
      await createSession(db, c, row.user.id, c.get("secureCookies"));
      await logActivity(db, c, { customerId: row.customer.id, userId: row.user.id, action: "auth.signed_in" });
      return c.json(toMe(row));
    })

    .post("/auth/sign-out", async (c) => {
      const db = c.get("db");
      const s = c.get("session");
      await destroySession(db, c);
      if (s) await logActivity(db, c, { customerId: s.customer.id, userId: s.user.id, action: "auth.signed_out" });
      return c.body(null, 204);
    })

    .get("/auth/me", requireAuth, (c) => c.json(toMe(c.get("session")!)));
}

// A valid scrypt hash of a random string, used to equalise timing for unknown emails.
const DUMMY_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + Buffer.alloc(64).toString("base64");
