import { STORE_RULES, withDefaults, type PlatformSettings } from "@tapioo/shared";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { platformSettings } from "../db/schema.js";
import { setPlans } from "./plan.js";

export async function getSettings(db: Db): Promise<PlatformSettings> {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.id, "main"));
  return withDefaults(row?.value);
}

export async function saveSettings(db: Db, value: PlatformSettings) {
  await db
    .insert(platformSettings)
    .values({ id: "main", value })
    .onConflictDoUpdate({ target: platformSettings.id, set: { value, updatedAt: new Date() } });
  setPlans(value.plans);
}

/** Store rules with the admin's fees and discounts. */
export const storeRulesOf = (s: PlatformSettings) => ({ ...STORE_RULES, ...s.store });
