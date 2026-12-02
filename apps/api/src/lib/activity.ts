import type { Context } from "hono";
import type { Db } from "../db/client.js";
import { activityLog } from "../db/schema.js";

/** Records a sensitive action (spec §10: activity log for every sensitive operation). */
export async function logActivity(
  db: Db,
  c: Context,
  entry: { customerId: string; userId?: string | null; action: string; target?: string; details?: unknown },
) {
  const ip = c.req.header("x-forwarded-for")?.split(",")[0]?.trim() ?? null;
  await db.insert(activityLog).values({
    customerId: entry.customerId,
    userId: entry.userId ?? null,
    action: entry.action,
    target: entry.target ?? null,
    details: entry.details ?? null,
    ip,
  });
}
