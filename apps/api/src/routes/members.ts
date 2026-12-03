import { requireRoom } from "../lib/plan.js";
import { randomBytes } from "node:crypto";
import { PERMISSIONS, type Permission } from "@tapioo/shared";
import { and, eq, inArray } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import { hashPassword } from "../auth/password.js";
import { emailConfig, trySend } from "../lib/email.js";
import { grants, sessions, surveys, users } from "../db/schema.js";
import { logActivity } from "../lib/activity.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import { requireAuth } from "./auth.js";

/** Which permission group each resource type uses. */
const GROUP = {
  survey: "surveys",
  complaintSurvey: "complaints",
  stand: "stands",
  alert: "alerts",
} as const;
type ResourceType = keyof typeof GROUP;

const grantsBody = z.object({
  grants: z
    .array(
      z.object({
        resourceType: z.enum(["survey", "complaintSurvey", "stand", "alert"]),
        /** null = every resource of this type, including future ones. */
        resourceId: z.uuid().nullable(),
        permissions: z.array(z.string()).max(30),
      }),
    )
    .max(200),
});

const addBody = z.object({
  name: z.string().trim().min(2, { error: "اكتب اسم الموظف" }).max(80),
  email: z
    .email({ error: "البريد الإلكتروني غير صحيح" })
    .transform((e) => e.trim().toLowerCase()),
  phone: z.string().trim().max(20).optional(),
});

/** Readable one-time password: 12 characters without look-alikes. */
function tempPassword() {
  const abc = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(12), (b) => abc[b % abc.length]).join("");
}

async function loadMember(c: Context<AppEnv>) {
  const s = c.get("session")!;
  if (s.user.role !== "owner") throw forbidden();
  const id = c.req.param("id")!;
  if (!z.uuid().safeParse(id).success) throw notFound("الموظف");
  const [u] = await c
    .get("db")
    .select()
    .from(users)
    .where(and(eq(users.id, id), eq(users.customerId, s.customer.id)));
  if (!u) throw notFound("الموظف");
  if (u.role === "owner")
    throw new HttpError(
      409,
      "conflict",
      "owner_locked",
      "لا يمكن تعديل صلاحيات مالك الحساب أو حذفه",
    );
  return { s, db: c.get("db"), u };
}

export const memberRoutes = new Hono<AppEnv>()
  .use("/organization/members", requireAuth)
  .use("/organization/members/*", requireAuth)

  /**
   * Adds an employee with a one-time password the owner hands over.
   * When email is set up the employee also gets a welcome email with the sign-in link (never the password).
   */
  .post("/organization/members", async (c) => {
    const s = c.get("session")!;
    if (s.user.role !== "owner") throw forbidden();
    const body = addBody.parse(await c.req.json());
    await requireRoom(c, "members");
    const db = c.get("db");
    const [taken] = await db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, body.email));
    if (taken)
      throw new HttpError(
        409,
        "conflict",
        "email_taken",
        "هذا البريد مسجّل مسبقًا",
        "email",
      );
    const password = tempPassword();
    const [u] = await db
      .insert(users)
      .values({
        customerId: s.customer.id,
        name: body.name,
        email: body.email,
        phone: body.phone || null,
        role: "employee",
        status: "active",
        passwordHash: await hashPassword(password),
      })
      .returning({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        status: users.status,
        createdAt: users.createdAt,
      });
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: "member.added",
      target: u!.id,
    });
    const emailed = await trySend({
      to: u!.email,
      subject: `انضممت إلى فريق ${s.customer.orgNameAr} على Tapioo`,
      text: `مرحبًا ${u!.name}،\n\nأضافك ${s.user.name} إلى فريق ${s.customer.orgNameAr} على منصة Tapioo لمتابعة آراء العملاء.\n\nسيعطيك كلمة مرور مؤقتة لأول دخول، وتستطيع تغييرها بعد ذلك من إعدادات الحساب.`,
      action: {
        label: "تسجيل الدخول",
        url: `${emailConfig().appOrigin}/sign-in`,
      },
    });
    return c.json({ member: u, tempPassword: password, emailed }, 201);
  })

  .patch("/organization/members/:id", async (c) => {
    const { s, db, u } = await loadMember(c);
    const { status } = z
      .object({ status: z.enum(["active", "disabled"]) })
      .parse(await c.req.json());
    await db
      .update(users)
      .set({ status, updatedAt: new Date() })
      .where(eq(users.id, u.id));
    // A disabled employee is signed out everywhere at once.
    if (status === "disabled")
      await db.delete(sessions).where(eq(sessions.userId, u.id));
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: status === "disabled" ? "member.disabled" : "member.enabled",
      target: u.id,
    });
    return c.json({ status });
  })

  .delete("/organization/members/:id", async (c) => {
    const { s, db, u } = await loadMember(c);
    await db.delete(users).where(eq(users.id, u.id));
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: "member.removed",
      target: u.id,
      details: { email: u.email },
    });
    return c.body(null, 204);
  })

  .get("/organization/members/:id/grants", async (c) => {
    const { db, u } = await loadMember(c);
    const rows = await db.select().from(grants).where(eq(grants.userId, u.id));
    return c.json({
      grants: rows.map((g) => ({
        resourceType: g.resourceType,
        resourceId: g.resourceId,
        permissions: g.permissions,
      })),
    });
  })

  .put("/organization/members/:id/grants", async (c) => {
    const { s, db, u } = await loadMember(c);
    const body = grantsBody.parse(await c.req.json());
    for (const g of body.grants) {
      const allowed = PERMISSIONS[
        GROUP[g.resourceType as ResourceType]
      ] as readonly string[];
      const bad = g.permissions.find((p) => !allowed.includes(p));
      if (bad)
        throw new HttpError(
          422,
          "validation_error",
          "invalid_input",
          "صلاحية لا تناسب هذا النوع",
          "permissions",
        );
    }
    // Specific surveys must belong to this organization.
    const surveyIds = [
      ...new Set(
        body.grants
          .filter(
            (g) =>
              (g.resourceType === "survey" ||
                g.resourceType === "complaintSurvey") &&
              g.resourceId,
          )
          .map((g) => g.resourceId!),
      ),
    ];
    if (surveyIds.length) {
      const own = await db
        .select({ id: surveys.id })
        .from(surveys)
        .where(
          and(
            eq(surveys.customerId, s.customer.id),
            inArray(surveys.id, surveyIds),
          ),
        );
      if (own.length !== surveyIds.length)
        throw new HttpError(
          422,
          "validation_error",
          "invalid_input",
          "استبيان غير موجود",
          "resourceId",
        );
    }
    await db.transaction(async (tx) => {
      await tx.delete(grants).where(eq(grants.userId, u.id));
      const rows = body.grants.filter((g) => g.permissions.length);
      if (rows.length)
        await tx
          .insert(grants)
          .values(
            rows.map((g) => ({
              userId: u.id,
              resourceType: g.resourceType,
              resourceId: g.resourceId,
              permissions: g.permissions as Permission[],
            })),
          );
    });
    await logActivity(db, c, {
      customerId: s.customer.id,
      userId: s.user.id,
      action: "member.grants",
      target: u.id,
    });
    return c.json({ ok: true });
  });
