import { ALL_PERMISSIONS, PERMISSIONS, QUESTION_TYPES } from "@tapioo/shared";
import { Hono } from "hono";

export const meta = new Hono()
  .get("/health", (c) => c.json({ ok: true }))
  .get("/meta/permissions", (c) => c.json({ groups: PERMISSIONS, total: ALL_PERMISSIONS.length }))
  .get("/meta/question-types", (c) => c.json({ types: QUESTION_TYPES }));
