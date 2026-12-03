import { ALL_PERMISSIONS, PERMISSIONS, QUESTION_TYPES } from "@tapioo/shared";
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
  .get("/meta/features", (c) => c.json({ ai: !!c.get("ai"), email: !!emailConfig().mailer }))
  .get("/meta/permissions", (c) => c.json({ groups: PERMISSIONS, total: ALL_PERMISSIONS.length }))
  .get("/meta/question-types", (c) => c.json({ types: QUESTION_TYPES }));
