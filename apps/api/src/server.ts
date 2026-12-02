import { serve } from "@hono/node-server";
import { createApp } from "./app.js";

const port = Number(process.env.PORT ?? 8787);
const app = createApp({ appOrigin: process.env.APP_ORIGIN });
serve({ fetch: app.fetch, port }, (info) => {
  console.log(`Tapioo API on http://localhost:${info.port}/api`);
});
