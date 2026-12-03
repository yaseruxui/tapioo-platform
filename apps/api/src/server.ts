import { serve } from "@hono/node-server";
import { aiFromEnv } from "./lib/ai.js";
import { googleFromEnv } from "./lib/google.js";
import { mailerFromEnv } from "./lib/email.js";
import { adminsFromEnv } from "./lib/admin.js";
import { paymobFromEnv } from "./lib/paymob.js";
import { createApp } from "./app.js";
import { createDb } from "./db/client.js";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is missing. Copy apps/api/.env.example to apps/api/.env and fill it in.");
  process.exit(1);
}

const port = Number(process.env.PORT ?? 8787);
const app = createApp({ db: createDb(url), appOrigin: process.env.APP_ORIGIN, cronSecret: process.env.CRON_SECRET, paymob: paymobFromEnv(process.env), ai: aiFromEnv(process.env), google: googleFromEnv(process.env), mailer: mailerFromEnv(process.env), admins: adminsFromEnv(process.env.PLATFORM_ADMINS) });
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Tapioo API on http://localhost:${info.port}/api`);
});
