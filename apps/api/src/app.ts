import "./lib/zod-ar.js";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";
import type { RateLimiter } from "./auth/rate-limit.js";
import { loadSession } from "./auth/session.js";
import type { Db } from "./db/client.js";
import type { AppEnv } from "./lib/env.js";
import { HttpError, notFound, toErrorResponse } from "./lib/errors.js";
import { account } from "./routes/account.js";
import { authRoutes } from "./routes/auth.js";
import { participantRoutes } from "./routes/participant.js";
import { complaintRoutes } from "./routes/complaints.js";
import { memberRoutes } from "./routes/members.js";
import { alertRoutes, cronRoutes } from "./routes/alerts.js";
import { standRedirect, standRoutes } from "./routes/stands.js";
import { storeRoutes } from "./routes/store.js";
import type { Ai } from "./lib/ai.js";
import { embedRoutes } from "./routes/embed.js";
import { aiRoutes } from "./routes/ai.js";
import { googleRoutes } from "./routes/google.js";
import { posRoutes } from "./routes/pos.js";
import { configureEmail, type Mailer } from "./lib/email.js";
import type { GoogleConfig } from "./lib/google.js";
import type { PaymobConfig } from "./lib/paymob.js";
import { resultRoutes } from "./routes/results.js";
import { surveyRoutes } from "./routes/surveys.js";
import { meta } from "./routes/meta.js";
import { scoring } from "./routes/scoring.js";
import { adminRoutes } from "./routes/admin.js";
import { configureAdmins } from "./lib/admin.js";
import { primePlans, resetPlans } from "./lib/plan.js";

export interface AppOptions {
  db: Db;
  /** Origin of the dashboard. Requests that change data must come from it. */
  appOrigin?: string;
  secureCookies?: boolean;
  limiter?: RateLimiter;
  participantLimiter?: RateLimiter;
  /** Bearer secret Vercel Cron sends to the scheduled-alerts route. */
  cronSecret?: string;
  /** Paymob keys; the store takes no payments without them. */
  paymob?: PaymobConfig;
  /** Test hook for Paymob calls. */
  paymobFetch?: typeof fetch;
  /** AI features stay off without it. */
  ai?: Ai;
  /** Google Business Profile OAuth client; the reviews page explains what is missing without it. */
  google?: GoogleConfig;
  /** Outgoing email; alerts stay in-app and password reset is off without it. */
  mailer?: Mailer;
  /** Emails of the Tapioo team who can open the admin panel. */
  admins?: string[];
}

const UNSAFE = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function safeHost(origin: string): string | null {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

export function createApp(opts: AppOptions) {
  const appOrigin = opts.appOrigin ?? "http://localhost:5173";
  configureEmail({ mailer: opts.mailer, appOrigin });
  configureAdmins(opts.admins);
  resetPlans();
  const app = new Hono<AppEnv>().basePath("/api");

  app.use("*", secureHeaders());
  app.use(
    "*",
    cors({
      // Public read-only data (plans, contact details) is open to any site, such as the
      // marketing site; everything else answers only the dashboard.
      origin: (origin, c) => (origin !== appOrigin && c.req.path.startsWith("/api/public/") ? "*" : appOrigin),
      credentials: true,
    }),
  );

  // CSRF: the session cookie is SameSite=Lax, and on top of that a browser
  // request that changes data must come from the dashboard's origin, or from
  // the same origin the API is served on (dashboard and API share a host when deployed).
  app.use("*", async (c, next) => {
    const origin = c.req.header("origin");
    const host = c.req.header("x-forwarded-host") ?? c.req.header("host");
    const sameHost = origin !== undefined && host !== undefined && safeHost(origin) === host;
    if (UNSAFE.has(c.req.method) && origin && origin !== appOrigin && !sameHost) {
      throw new HttpError(403, "permission_error", "bad_origin", "الطلب صادر من مصدر غير معروف");
    }
    await next();
  });

  app.use("*", async (c, next) => {
    c.set("db", opts.db);
    c.set("ai", opts.ai);
    c.set("secureCookies", opts.secureCookies ?? appOrigin.startsWith("https://"));
    await primePlans(opts.db);
    c.set("session", await loadSession(opts.db, c));
    await next();
  });

  app.route("/", meta);
  app.route("/", scoring);
  app.route("/", authRoutes(opts.limiter));
  app.route("/", account);
  app.route("/", surveyRoutes);
  app.route("/", resultRoutes);
  app.route("/", complaintRoutes);
  app.route("/", memberRoutes);
  app.route("/", alertRoutes);
  app.route("/", standRoutes);
  app.route("/", embedRoutes);
  app.route("/", aiRoutes);
  app.route("/", googleRoutes(opts.google));
  app.route("/", posRoutes);
  app.route("/", adminRoutes({ google: opts.google, paymob: opts.paymob, cronSecret: opts.cronSecret }));
  app.route("/", standRedirect(opts.db));
  app.route("/", storeRoutes(opts.paymob, opts.paymobFetch));
  app.route("/", cronRoutes(opts.cronSecret, opts.google, opts.ai));
  app.route("/", participantRoutes(opts.participantLimiter));

  app.notFound(() => {
    throw notFound("المسار");
  });
  app.onError(toErrorResponse);
  return app;
}
