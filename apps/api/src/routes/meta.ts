import { getSettings } from "../lib/settings.js";
import { ALL_PERMISSIONS, PERMISSIONS, PLAN_IDS, QUESTION_TYPES, type PlatformSettings } from "@tapioo/shared";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import type { AppEnv } from "../lib/env.js";
import { emailConfig } from "../lib/email.js";

export const meta = new Hono<AppEnv>()
  .get("/health", (c) => c.json({ ok: true }))
  // Confirms the API can reach the database; returns no data.
  .get("/health/db", async (c) => {
    await c.get("db").execute(sql`select 1`);
    return c.json({ ok: true });
  })
  /** Which optional services are switched on, so pages can explain what's missing. */
  /** Public: what the sign-in pages and the dashboard need before anyone signs in. */
  .get("/meta/settings", async (c) => {
    const s = await getSettings(c.get("db"));
    return c.json({ signupsOpen: s.signupsOpen, banner: s.banner.text ? s.banner : null, links: s.links, support: s.support });
  })
  /**
   * Public plans: the marketing site's pricing table and the customer's plan page both
   * read this, so a price changed in the admin panel shows everywhere. Prices are piastres.
   */
  .get("/public/plans", async (c) => {
    const s = await getSettings(c.get("db"));
    c.header("cache-control", "public, max-age=60, s-maxage=60");
    return c.json({ currency: "EGP", plans: publicPlans(s) });
  })
  /** Public contact details and links for the marketing site's footer and contact page. */
  .get("/public/site", async (c) => {
    const s = await getSettings(c.get("db"));
    c.header("cache-control", "public, max-age=60, s-maxage=60");
    return c.json({ signupsOpen: s.signupsOpen, links: s.links, support: s.support, banner: s.banner.text ? s.banner : null });
  })
  .get("/meta/features", (c) => c.json({ ai: !!c.get("ai"), email: !!emailConfig().mailer }))
  .get("/meta/permissions", (c) => c.json({ groups: PERMISSIONS, total: ALL_PERMISSIONS.length }))
  .get("/meta/question-types", (c) => c.json({ types: QUESTION_TYPES }));

export function publicPlans(s: PlatformSettings) {
  return PLAN_IDS.filter((id) => s.plans[id].visible).map((id) => ({ id, ...s.plans[id] }));
}
