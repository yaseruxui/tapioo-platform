import { handle } from "@hono/node-server/vercel";
import { Hono } from "hono";
import { aiFromEnv } from "../lib/ai.js";
import { googleFromEnv } from "../lib/google.js";
import { mailerFromEnv } from "../lib/email.js";
import { adminsFromEnv } from "../lib/admin.js";
import { paymobFromEnv } from "../lib/paymob.js";
import { createApp } from "../app.js";
import { createDb } from "../db/client.js";

/** Vercel Node function entry: dashboard and API share one deployment, so the origin is the request's own. */
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is missing");

const app = createApp({
  db: createDb(url),
  appOrigin: process.env.APP_ORIGIN ?? "https://invalid.local",
  secureCookies: true,
  cronSecret: process.env.CRON_SECRET,
  paymob: paymobFromEnv(process.env), ai: aiFromEnv(process.env), google: googleFromEnv(process.env), mailer: mailerFromEnv(process.env), admins: adminsFromEnv(process.env.PLATFORM_ADMINS),
});

/** Printed stands use the short /t/<code> link; it is served by the API's /api/t/<code>. */
const root = new Hono().all("*", (c) => {
  const url = new URL(c.req.url);
  if (!url.pathname.startsWith("/t/")) return app.fetch(c.req.raw);
  url.pathname = `/api${url.pathname}`;
  return app.fetch(new Request(url, c.req.raw));
});

export default handle(root);
