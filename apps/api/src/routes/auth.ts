import { getSettings } from "../lib/settings.js";
import { entitlementsOf } from "../lib/plan.js";
import { isPlatformAdmin } from "../lib/admin.js";
import { and, eq, gt, isNull } from "drizzle-orm";
import { createHash, randomBytes } from "node:crypto";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { hashPassword, verifyPassword } from "../auth/password.js";
import { RateLimiter } from "../auth/rate-limit.js";
import {
  createSession,
  destroySession,
  type SessionInfo,
} from "../auth/session.js";
import {
  brandThemes,
  customers,
  passwordResets,
  sessions,
  users,
} from "../db/schema.js";
import { emailConfig, trySend } from "../lib/email.js";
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
  acceptTerms: z.literal(true, {
    error: "يجب الموافقة على الشروط وسياسة الخصوصية",
  }),
  locale: z.enum(["ar", "en"]).default("ar"),
});

const signInBody = z.object({
  email,
  password: z.string().min(1, { error: "اكتب كلمة المرور" }).max(128),
});

export const POLICY_VERSION = "2026-12";

const badCredentials = () =>
  new HttpError(
    401,
    "auth_error",
    "invalid_credentials",
    "البريد الإلكتروني أو كلمة المرور غير صحيحة",
  );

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
      isAdmin: isPlatformAdmin(s.user.email),
    },
    customer: {
      id: s.customer.id,
      orgNameAr: s.customer.orgNameAr,
      orgNameEn: s.customer.orgNameEn,
      timezone: s.customer.timezone,
      plan: s.customer.plan,
      featureFlags: s.customer.featureFlags,
      entitlements: entitlementsOf(s.customer),
    },
  };
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get("session"))
    throw new HttpError(
      401,
      "auth_error",
      "unauthenticated",
      "يجب تسجيل الدخول أولًا",
    );
  await next();
});

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const RESET_MINUTES = 30;

export function authRoutes(
  limiter = new RateLimiter(10, 15 * 60_000),
  resetLimiter = new RateLimiter(5, 60 * 60_000),
) {
  return (
    new Hono<AppEnv>()
      /**
       * Emails a one-time reset link. Always answers the same way so it can't reveal which emails exist.
       */
      .post("/auth/forgot-password", async (c) => {
        if (!emailConfig().mailer)
          throw new HttpError(
            503,
            "server_error",
            "email_not_configured",
            "خدمة البريد غير مفعّلة بعد، تواصل مع مدير المنشأة",
          );
        const body = z.object({ email }).parse(await c.req.json());
        const ip =
          c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
        if (resetLimiter.hit(`${body.email}|${ip}`) > 0)
          return c.json({ ok: true });
        const db = c.get("db");
        const [u] = await db
          .select()
          .from(users)
          .where(eq(users.email, body.email));
        if (u && u.status === "active") {
          const token = randomBytes(32).toString("base64url");
          await db
            .insert(passwordResets)
            .values({
              userId: u.id,
              tokenHash: sha(token),
              expiresAt: new Date(Date.now() + RESET_MINUTES * 60_000),
            });
          const prefix = u.locale === "en" ? "/en" : "";
          await trySend({
            to: u.email,
            subject: "إعادة تعيين كلمة المرور",
            text: `مرحبًا ${u.name}،\n\nطلبت إعادة تعيين كلمة مرور حسابك في Tapioo. الرابط صالح لمدة ${RESET_MINUTES} دقيقة ولمرة واحدة.\n\nإن لم تطلب ذلك فتجاهل هذه الرسالة، ولن يتغير شيء.`,
            action: {
              label: "تعيين كلمة مرور جديدة",
              url: `${emailConfig().appOrigin}${prefix}/reset-password?token=${token}`,
            },
          });
        }
        return c.json({ ok: true });
      })

      .post("/auth/reset-password", async (c) => {
        const body = z
          .object({ token: z.string().min(20).max(100), password })
          .parse(await c.req.json());
        const db = c.get("db");
        const [r] = await db
          .select()
          .from(passwordResets)
          .where(
            and(
              eq(passwordResets.tokenHash, sha(body.token)),
              isNull(passwordResets.usedAt),
              gt(passwordResets.expiresAt, new Date()),
            ),
          );
        if (!r)
          throw new HttpError(
            410,
            "conflict",
            "reset_expired",
            "انتهت صلاحية الرابط أو استُخدم من قبل، اطلب رابطًا جديدًا",
          );
        const [u] = await db.select().from(users).where(eq(users.id, r.userId));
        if (!u || u.status !== "active")
          throw new HttpError(
            410,
            "conflict",
            "reset_expired",
            "انتهت صلاحية الرابط أو استُخدم من قبل، اطلب رابطًا جديدًا",
          );
        await db
          .update(passwordResets)
          .set({ usedAt: new Date() })
          .where(eq(passwordResets.userId, u.id));
        await db
          .update(users)
          .set({
            passwordHash: await hashPassword(body.password),
            updatedAt: new Date(),
          })
          .where(eq(users.id, u.id));
        // Every device signed in with the old password is signed out.
        await db.delete(sessions).where(eq(sessions.userId, u.id));
        await logActivity(db, c, {
          customerId: u.customerId,
          userId: u.id,
          action: "auth.password_reset",
        });
        return c.json({ ok: true });
      })

      .post("/customers/register", async (c) => {
        if (!(await getSettings(c.get("db"))).signupsOpen)
          throw new HttpError(403, "permission_error", "signups_closed", "التسجيل الجديد مغلق حاليًا، حاول لاحقًا");
        const body = registerBody.parse(await c.req.json());
        const db = c.get("db");

        const exists = await db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, body.email))
          .limit(1);
        if (exists.length) {
          throw new HttpError(
            409,
            "conflict",
            "email_taken",
            "هذا البريد مسجّل لدينا، جرّب تسجيل الدخول",
            "email",
          );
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
        await logActivity(db, c, {
          customerId: customer.id,
          userId: user.id,
          action: "account.registered",
        });
        return c.json(toMe({ user, customer }), 201);
      })

      .post("/auth/session", async (c) => {
        const body = signInBody.parse(await c.req.json());
        const db = c.get("db");
        const ip =
          c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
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
        const ok = await verifyPassword(
          body.password,
          row?.user.passwordHash ?? DUMMY_HASH,
        );
        if (!row || !row.user.passwordHash || !ok) throw badCredentials();
        if (row.user.status === "disabled") {
          throw new HttpError(
            403,
            "permission_error",
            "account_disabled",
            "هذا الحساب موقوف، تواصل مع مدير المنشأة",
          );
        }

        if (row.customer.suspendedAt) {
          throw new HttpError(
            403,
            "permission_error",
            "account_suspended",
            "حساب المنشأة موقوف، تواصل مع دعم تابيو",
          );
        }

        limiter.reset(key);
        await createSession(db, c, row.user.id, c.get("secureCookies"));
        await logActivity(db, c, {
          customerId: row.customer.id,
          userId: row.user.id,
          action: "auth.signed_in",
        });
        return c.json(toMe(row));
      })

      .post("/auth/sign-out", async (c) => {
        const db = c.get("db");
        const s = c.get("session");
        await destroySession(db, c);
        if (s)
          await logActivity(db, c, {
            customerId: s.customer.id,
            userId: s.user.id,
            action: "auth.signed_out",
          });
        return c.body(null, 204);
      })

      .get("/auth/me", requireAuth, (c) => c.json(toMe(c.get("session")!)))
  );
}

// A valid scrypt hash of a random string, used to equalise timing for unknown emails.
const DUMMY_HASH =
  "scrypt$16384$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" +
  Buffer.alloc(64).toString("base64");
