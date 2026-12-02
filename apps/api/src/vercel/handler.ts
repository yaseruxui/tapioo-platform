import { handle } from "@hono/node-server/vercel";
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
});

export default handle(app);
