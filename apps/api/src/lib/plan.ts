import { DEFAULT_PLANS, entitlements, type Feature, type LimitKey, type PlanCatalog } from "@tapioo/shared";
import { count, eq } from "drizzle-orm";
import type { Context } from "hono";
import type { Db } from "../db/client.js";
import { customers, posKeys, stands, surveys, users } from "../db/schema.js";
import type { AppEnv } from "./env.js";
import { HttpError } from "./errors.js";
import { getSettings } from "./settings.js";

type Customer = Pick<typeof customers.$inferSelect, "plan" | "featureFlags" | "limits">;

/**
 * The plan catalog the admin edits lives in platform settings. Each instance keeps a copy
 * for a short while so checking a limit doesn't cost a query; an admin's save updates it at once.
 */
const TTL = 30_000;
let catalog: PlanCatalog = DEFAULT_PLANS;
let loadedAt = 0;

export function resetPlans() {
  catalog = DEFAULT_PLANS;
  loadedAt = 0;
}

export function setPlans(next: PlanCatalog) {
  catalog = next;
  loadedAt = Date.now();
}

export async function primePlans(db: Db) {
  if (Date.now() - loadedAt < TTL) return;
  setPlans((await getSettings(db)).plans);
}

export const currentPlans = () => catalog;

export const entitlementsOf = (c: Customer) => entitlements(c.plan, c.featureFlags ?? {}, c.limits ?? {}, catalog);

const FEATURE_NAME: Record<Feature, string> = {
  ai: "الذكاء الاصطناعي",
  google: "ربط مراجعات جوجل",
  pos: "ربط الكاشير",
  widget: "ودجت التقييمات",
};

/** Refuses when the account's plan doesn't include a feature. */
export function requireFeature(c: Context<AppEnv>, f: Feature) {
  const s = c.get("session");
  if (s && !entitlementsOf(s.customer).features[f])
    throw new HttpError(403, "permission_error", "feature_off", `ميزة ${FEATURE_NAME[f]} غير متاحة في باقتك`);
}

export function featureOn(customer: Customer, f: Feature) {
  return entitlementsOf(customer).features[f];
}

const LIMIT_NAME: Record<LimitKey, string> = { surveys: "الاستبيانات", members: "الموظفين", stands: "الاستاندات", posKeys: "مفاتيح الربط" };

const COUNTERS: Record<LimitKey, (db: Db, customerId: string) => Promise<number>> = {
  surveys: async (db, id) => (await db.select({ n: count() }).from(surveys).where(eq(surveys.customerId, id)))[0]!.n,
  members: async (db, id) => (await db.select({ n: count() }).from(users).where(eq(users.customerId, id)))[0]!.n,
  stands: async (db, id) => (await db.select({ n: count() }).from(stands).where(eq(stands.customerId, id)))[0]!.n,
  posKeys: async (db, id) => (await db.select({ n: count() }).from(posKeys).where(eq(posKeys.customerId, id)))[0]!.n,
};

export async function usageOf(db: Db, customerId: string) {
  const out = {} as Record<LimitKey, number>;
  for (const k of Object.keys(COUNTERS) as LimitKey[]) out[k] = await COUNTERS[k](db, customerId);
  return out;
}

/** Refuses adding one more of something when the account is at its plan's limit. */
export async function requireRoom(c: Context<AppEnv>, key: LimitKey) {
  const s = c.get("session")!;
  const max = entitlementsOf(s.customer).limits[key];
  if (max === null) return;
  const used = await COUNTERS[key](c.get("db"), s.customer.id);
  if (used >= max)
    throw new HttpError(403, "permission_error", "plan_limit", `وصلت للحد الأقصى من ${LIMIT_NAME[key]} في باقتك (${max})`);
}
