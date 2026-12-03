import type { Context } from "hono";
import type { Db } from "../db/client.js";
import { adminAudit } from "../db/schema.js";

/**
 * Platform admins are the Tapioo team, not customers. They are named by email in the
 * PLATFORM_ADMINS env var (comma separated), so nobody can grant admin from inside the app.
 */
let admins = new Set<string>();

export function configureAdmins(list: string[] | undefined) {
  admins = new Set((list ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean));
}

export const adminCount = () => admins.size;

export const isPlatformAdmin = (email: string) => admins.has(email.toLowerCase());

export function adminsFromEnv(value: string | undefined) {
  return (value ?? "").split(",").map((e) => e.trim()).filter(Boolean);
}

export async function audit(
  db: Db,
  c: Context,
  admin: { id: string; email: string },
  entry: { action: string; targetType: string; targetId?: string; details?: Record<string, unknown> },
) {
  await db.insert(adminAudit).values({
    adminUserId: admin.id,
    adminEmail: admin.email,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId ?? null,
    details: entry.details ?? {},
    ip: c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? null,
  });
}
