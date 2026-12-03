import { createHash, randomBytes } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import type { Db } from "../db/client.js";
import { customers, sessions, users } from "../db/schema.js";

export const SESSION_COOKIE = "tapioo_session";
const SESSION_DAYS = 30;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");

/** Creates a session row (storing only the token's hash) and sets an HttpOnly cookie. */
export async function createSession(db: Db, c: Context, userId: string, secure: boolean) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await db.insert(sessions).values({
    id: hashToken(token),
    userId,
    expiresAt,
    userAgent: c.req.header("user-agent")?.slice(0, 300) ?? null,
  });
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure, sameSite: "Lax", path: "/", expires: expiresAt });
}

export async function destroySession(db: Db, c: Context) {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) await db.delete(sessions).where(eq(sessions.id, hashToken(token)));
  deleteCookie(c, SESSION_COOKIE, { path: "/" });
}

export async function loadSession(db: Db, c: Context) {
  const token = getCookie(c, SESSION_COOKIE);
  if (!token) return null;
  const rows = await db
    .select({ user: users, customer: customers })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .innerJoin(customers, eq(customers.id, users.customerId))
    .where(and(eq(sessions.id, hashToken(token)), gt(sessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row || row.user.status === "disabled" || row.customer.suspendedAt) return null;
  return row;
}

export type SessionInfo = NonNullable<Awaited<ReturnType<typeof loadSession>>>;

/** Id (token hash) of the session this request carries, if any. */
export function currentSessionId(c: Context) {
  const token = getCookie(c, SESSION_COOKIE);
  return token ? hashToken(token) : null;
}
