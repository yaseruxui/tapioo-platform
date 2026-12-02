import "./lib/zod-ar.js";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import { notFound, toErrorResponse } from "./lib/errors.js";
import { meta } from "./routes/meta.js";
import { scoring } from "./routes/scoring.js";

export function createApp(opts: { appOrigin?: string } = {}) {
  const app = new Hono().basePath("/api");
  app.use("*", secureHeaders());
  app.use("*", cors({ origin: opts.appOrigin ?? "http://localhost:5173", credentials: true }));
  app.route("/", meta);
  app.route("/", scoring);
  app.notFound(() => {
    throw notFound("المسار");
  });
  app.onError(toErrorResponse);
  return app;
}
