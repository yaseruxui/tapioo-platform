import { can, type Actor, type Permission, type ResourceType } from "@tapioo/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { grants } from "../db/schema.js";
import type { SessionInfo } from "../auth/session.js";
import { forbidden } from "./errors.js";

/** Owner, or an employee with the grants stored for them. */
export async function actorOf(db: Db, session: SessionInfo): Promise<Actor> {
  if (session.user.role === "owner") return { role: "owner", grants: [] };
  const rows = await db.select().from(grants).where(eq(grants.userId, session.user.id));
  return {
    role: "employee",
    grants: rows.map((g) => ({ resourceType: g.resourceType, resourceId: g.resourceId ?? "ALL", permissions: g.permissions as Permission[] })),
  };
}

export function requirePermission(actor: Actor, permission: Permission, type: ResourceType, id: string) {
  if (!can(actor, permission, { type, id })) throw forbidden();
}

/** Ids of resources of a type the actor may use with a permission, or "ALL". */
export function allowedIds(actor: Actor, permission: Permission, type: ResourceType): "ALL" | Set<string> {
  if (actor.role === "owner") return "ALL";
  const ids = new Set<string>();
  for (const g of actor.grants) {
    if (g.resourceType !== type || !g.permissions.includes(permission)) continue;
    if (g.resourceId === "ALL") return "ALL";
    ids.add(g.resourceId);
  }
  return ids;
}

/** Ids of resources of a type the actor has any permission on, or "ALL". */
export function visibleIds(actor: Actor, type: ResourceType): "ALL" | Set<string> {
  if (actor.role === "owner") return "ALL";
  const ids = new Set<string>();
  for (const g of actor.grants) {
    if (g.resourceType !== type || g.permissions.length === 0) continue;
    if (g.resourceId === "ALL") return "ALL";
    ids.add(g.resourceId);
  }
  return ids;
}
