import { requireFeature } from "../lib/plan.js";
import { inOrder } from "../lib/in-order.js";
import type { Actor, Permission } from "@tapioo/shared";
import { and, count, desc, eq, inArray, isNull, lte, sql } from "drizzle-orm";
import { Hono, type Context } from "hono";
import { z } from "zod";
import {
  customers,
  googleConnections,
  googleLocations,
  googleReviews,
} from "../db/schema.js";
import { actorOf, allowedIds } from "../lib/access.js";
import { logActivity } from "../lib/activity.js";
import { requireAi } from "../lib/ai.js";
import type { AppEnv } from "../lib/env.js";
import { forbidden, HttpError, notFound } from "../lib/errors.js";
import {
  accessToken,
  authUrl,
  deleteReply,
  exchangeCode,
  GoogleError,
  listLocations,
  openToken,
  putReply,
  readState,
  sealToken,
  signState,
  type GoogleConfig,
} from "../lib/google.js";
import { draftGoogleReply, syncGoogle } from "../lib/google-sync.js";
import { requireAuth } from "./auth.js";

/** Google reviews belong to the business, not a survey: any survey grant with the permission counts. */
function canAny(actor: Actor, p: Permission) {
  const ids = allowedIds(actor, p, "survey");
  return ids === "ALL" || ids.size > 0;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const notConfigured = () =>
  new HttpError(
    503,
    "server_error",
    "google_not_configured",
    "ربط جوجل غير مفعّل بعد",
  );
const notConnected = () =>
  new HttpError(409, "conflict", "google_not_connected", "حساب جوجل غير مربوط");

function googleFail(e: unknown): never {
  if (e instanceof GoogleError) {
    console.error(e.message);
    if (e.status === 401 || e.status === 400)
      throw new HttpError(
        409,
        "conflict",
        "google_reconnect",
        "انتهت صلاحية ربط جوجل، أعد الربط",
      );
    if (e.status === 403)
      throw new HttpError(
        403,
        "permission_error",
        "google_no_access",
        "جوجل لم يسمح بالوصول لهذا النشاط",
      );
    if (e.status === 404)
      throw new HttpError(
        404,
        "not_found",
        "google_not_found",
        "المراجعة لم تعد موجودة على جوجل",
      );
    throw new HttpError(
      502,
      "server_error",
      "google_error",
      "تعذر الاتصال بجوجل، حاول لاحقًا",
    );
  }
  throw e;
}

const callbackUrl = (c: Context) =>
  `${new URL(c.req.url).origin}/api/google/callback`;

const settingsBody = z.object({
  replyInstructions: z.string().max(1500).optional(),
  autoReply: z.boolean().optional(),
  autoReplyMinStars: z.number().int().min(1).max(5).optional(),
});

export const googleRoutes = (cfg: GoogleConfig | undefined) => {
  const need = () => {
    if (!cfg) throw notConfigured();
    return cfg;
  };

  async function connection(c: Context<AppEnv>) {
    const s = c.get("session")!;
    const [conn] = await c
      .get("db")
      .select()
      .from(googleConnections)
      .where(eq(googleConnections.customerId, s.customer.id));
    if (!conn) throw notConnected();
    return conn;
  }

  async function token(c: Context<AppEnv>) {
    const g = need();
    const conn = await connection(c);
    try {
      return await accessToken(g, openToken(g, conn.refreshToken));
    } catch (e) {
      googleFail(e);
    }
  }

  async function review(c: Context<AppEnv>) {
    const s = c.get("session")!;
    if (!UUID.test(c.req.param("id")!)) throw notFound("المراجعة");
    const [r] = await c
      .get("db")
      .select()
      .from(googleReviews)
      .where(
        and(
          eq(googleReviews.id, c.req.param("id")!),
          eq(googleReviews.customerId, s.customer.id),
        ),
      );
    if (!r) throw notFound("المراجعة");
    return r;
  }

  async function gate(c: Context<AppEnv>, p: Permission) {
    const actor = await actorOf(c.get("db"), c.get("session")!);
    if (!canAny(actor, p)) throw forbidden();
    return actor;
  }

  const ownerOnly = (c: Context<AppEnv>) => {
    if (c.get("session")!.user.role !== "owner") throw forbidden();
  };

  return (
    new Hono<AppEnv>()
      /** Google sends the owner back here after they approve access. No session check: the signed state carries who asked. */
      .get("/google/callback", async (c) => {
        const back = (q: string) => c.redirect(`/google-reviews?${q}`);
        if (!cfg) return back("error=not_configured");
        const st = readState(cfg, c.req.query("state") ?? "");
        const code = c.req.query("code");
        if (!st) return back("error=expired");
        if (!code) return back("error=denied");
        const s = c.get("session");
        // If someone is signed in, it must be the person who started the connection.
        if (s && (s.user.id !== st.userId || s.customer.id !== st.customerId))
          return back("error=other_user");
        let refresh: string | undefined;
        try {
          refresh = (await exchangeCode(cfg, code, callbackUrl(c)))
            .refresh_token;
        } catch (e) {
          console.error("google exchange", e);
          return back("error=google_error");
        }
        if (!refresh) return back("error=no_refresh");
        const db = c.get("db");
        const sealed = sealToken(cfg, refresh);
        await db
          .insert(googleConnections)
          .values({
            customerId: st.customerId,
            connectedBy: st.userId,
            refreshToken: sealed,
          })
          .onConflictDoUpdate({
            target: googleConnections.customerId,
            set: {
              refreshToken: sealed,
              connectedBy: st.userId,
              lastError: null,
              updatedAt: new Date(),
            },
          });
        await logActivity(db, c, {
          customerId: st.customerId,
          userId: st.userId,
          action: "google.connected",
        });
        return back("connected=1");
      })

      .use("/google/*", requireAuth)
      .use("/google/*", async (c, next) => {
        if (c.req.path !== "/api/google/status" && c.req.method !== "GET") requireFeature(c, "google");
        await next();
      })

      .get("/google/status", async (c) => {
        const s = c.get("session")!;
        const db = c.get("db");
        const actor = await actorOf(db, s);
        const perms = (
          [
            "survey.replies.manage",
            "survey.replies.generate",
            "survey.replies.publish",
            "survey.replies.editPrompt",
            "survey.replies.autoReplySettings",
          ] as const
        ).filter((p) => canAny(actor, p));
        if (!perms.length) throw forbidden();
        const [conn] = await db
          .select()
          .from(googleConnections)
          .where(eq(googleConnections.customerId, s.customer.id));
        const locs = conn
          ? await db
              .select({
                id: googleLocations.id,
                name: googleLocations.name,
                title: googleLocations.title,
                address: googleLocations.address,
                lastSyncAt: googleLocations.lastSyncAt,
              })
              .from(googleLocations)
              .where(eq(googleLocations.customerId, s.customer.id))
              .orderBy(googleLocations.title)
          : [];
        const [unreplied] = conn
          ? await db
              .select({ n: count() })
              .from(googleReviews)
              .where(
                and(
                  eq(googleReviews.customerId, s.customer.id),
                  isNull(googleReviews.reply),
                ),
              )
          : [{ n: 0 }];
        return c.json({
          configured: !!cfg,
          ai: !!c.get("ai"),
          connected: !!conn,
          owner: s.user.role === "owner",
          permissions: perms,
          locations: locs,
          unreplied: unreplied?.n ?? 0,
          lastError: conn?.lastError ?? null,
          settings: conn
            ? {
                replyInstructions: conn.replyInstructions,
                autoReply: conn.autoReply,
                autoReplyMinStars: conn.autoReplyMinStars,
              }
            : null,
        });
      })

      /** Where to send the owner to approve access on Google. */
      .post("/google/connect", (c) => {
        ownerOnly(c);
        const g = need();
        const s = c.get("session")!;
        return c.json({
          url: authUrl(
            g,
            callbackUrl(c),
            signState(g, s.customer.id, s.user.id),
          ),
        });
      })

      .delete("/google/connection", async (c) => {
        ownerOnly(c);
        const s = c.get("session")!;
        const db = c.get("db");
        await db
          .delete(googleLocations)
          .where(eq(googleLocations.customerId, s.customer.id));
        await db
          .delete(googleConnections)
          .where(eq(googleConnections.customerId, s.customer.id));
        await logActivity(db, c, {
          customerId: s.customer.id,
          userId: s.user.id,
          action: "google.disconnected",
        });
        return c.body(null, 204);
      })

      /** Every location the connected Google account manages, to pick from. */
      .get("/google/available-locations", async (c) => {
        ownerOnly(c);
        const t = await token(c);
        try {
          return c.json({ locations: await listLocations(need(), t) });
        } catch (e) {
          googleFail(e);
        }
      })

      .put("/google/locations", async (c) => {
        ownerOnly(c);
        const s = c.get("session")!;
        const db = c.get("db");
        const body = z
          .object({
            names: z
              .array(z.string().regex(/^accounts\/[^/]+\/locations\/[^/]+$/))
              .max(50),
          })
          .parse(await c.req.json());
        const t = await token(c);
        let all;
        try {
          all = await listLocations(need(), t);
        } catch (e) {
          googleFail(e);
        }
        // Only locations Google says this account manages.
        const chosen = all.filter((l) => body.names.includes(l.name));
        const keep = chosen.map((l) => l.name);
        const existing = await db
          .select()
          .from(googleLocations)
          .where(eq(googleLocations.customerId, s.customer.id));
        const drop = existing
          .filter((l) => !keep.includes(l.name))
          .map((l) => l.id);
        if (drop.length)
          await db
            .delete(googleLocations)
            .where(inArray(googleLocations.id, drop));
        for (const l of chosen)
          await db
            .insert(googleLocations)
            .values({
              customerId: s.customer.id,
              name: l.name,
              title: l.title,
              address: l.address,
            })
            .onConflictDoUpdate({
              target: [googleLocations.customerId, googleLocations.name],
              set: { title: l.title, address: l.address },
            });
        await logActivity(db, c, {
          customerId: s.customer.id,
          userId: s.user.id,
          action: "google.locations",
          details: { count: chosen.length },
        });
        const res = await syncGoogle(db, need(), undefined, s.customer.id);
        return c.json({ locations: chosen.length, sync: res });
      })

      .post("/google/sync", async (c) => {
        await gate(c, "survey.replies.manage");
        const s = c.get("session")!;
        await connection(c);
        // Manual sync never auto-replies; that runs on the schedule only.
        const res = await syncGoogle(
          c.get("db"),
          need(),
          undefined,
          s.customer.id,
        );
        return c.json(res);
      })

      .put("/google/settings", async (c) => {
        const actor = await actorOf(c.get("db"), c.get("session")!);
        const s = c.get("session")!;
        const body = settingsBody.parse(await c.req.json());
        if (
          body.replyInstructions !== undefined &&
          !canAny(actor, "survey.replies.editPrompt")
        )
          throw forbidden();
        if (
          (body.autoReply !== undefined ||
            body.autoReplyMinStars !== undefined) &&
          !canAny(actor, "survey.replies.autoReplySettings")
        )
          throw forbidden();
        const conn = await connection(c);
        if (body.autoReply && !c.get("ai"))
          throw new HttpError(
            503,
            "server_error",
            "ai_not_configured",
            "ميزات الذكاء الاصطناعي غير مفعّلة بعد",
          );
        const [row] = await c
          .get("db")
          .update(googleConnections)
          .set({ ...body, updatedAt: new Date() })
          .where(eq(googleConnections.id, conn.id))
          .returning();
        await logActivity(c.get("db"), c, {
          customerId: s.customer.id,
          userId: s.user.id,
          action: "google.settings",
          details: { autoReply: row!.autoReply },
        });
        return c.json({
          replyInstructions: row!.replyInstructions,
          autoReply: row!.autoReply,
          autoReplyMinStars: row!.autoReplyMinStars,
        });
      })

      .get("/google/reviews", async (c) => {
        await gate(c, "survey.replies.manage");
        const s = c.get("session")!;
        const db = c.get("db");
        const q = z
          .object({
            filter: z.enum(["all", "unreplied", "low", "auto"]).default("all"),
            location: z.uuid().optional(),
            page: z.coerce.number().int().min(1).max(500).default(1),
          })
          .parse(c.req.query());
        const where = and(
          eq(googleReviews.customerId, s.customer.id),
          q.location ? eq(googleReviews.locationId, q.location) : undefined,
          q.filter === "unreplied" ? isNull(googleReviews.reply) : undefined,
          q.filter === "low" ? lte(googleReviews.stars, 3) : undefined,
          q.filter === "auto" ? eq(googleReviews.autoReplied, true) : undefined,
        );
        const PAGE = 20;
        const [rows, [total], [stats]] = await inOrder([
          db
            .select({
              id: googleReviews.id,
              locationId: googleReviews.locationId,
              location: googleLocations.title,
              reviewer: googleReviews.reviewer,
              stars: googleReviews.stars,
              comment: googleReviews.comment,
              createdAt: googleReviews.createdAt,
              reply: googleReviews.reply,
              repliedAt: googleReviews.repliedAt,
              autoReplied: googleReviews.autoReplied,
              draft: googleReviews.draft,
            })
            .from(googleReviews)
            .innerJoin(
              googleLocations,
              eq(googleLocations.id, googleReviews.locationId),
            )
            .where(where)
            .orderBy(desc(googleReviews.createdAt))
            .limit(PAGE)
            .offset((q.page - 1) * PAGE),
          db.select({ n: count() }).from(googleReviews).where(where),
          db
            .select({
              n: count(),
              avg: sql<string | null>`avg(${googleReviews.stars})`,
              unreplied:
                sql<number>`count(*) filter (where ${googleReviews.reply} is null)`.mapWith(
                  Number,
                ),
            })
            .from(googleReviews)
            .where(
              and(
                eq(googleReviews.customerId, s.customer.id),
                q.location
                  ? eq(googleReviews.locationId, q.location)
                  : undefined,
              ),
            ),
        ]);
        return c.json({
          page: q.page,
          pageSize: PAGE,
          total: total?.n ?? 0,
          stats: {
            total: stats?.n ?? 0,
            average: stats?.avg == null ? null : Number(stats.avg),
            unreplied: stats?.unreplied ?? 0,
          },
          reviews: rows,
        });
      })

      /** An AI draft, saved on the review. Nothing goes to Google until someone publishes it. */
      .post("/google/reviews/:id/draft", async (c) => {
        await gate(c, "survey.replies.generate");
        const s = c.get("session")!;
        const db = c.get("db");
        const ai = requireAi(c.get("ai"));
        const conn = await connection(c);
        const r = await review(c);
        const [org] = await db
          .select({ name: customers.orgNameAr })
          .from(customers)
          .where(eq(customers.id, s.customer.id));
        const draft = await draftGoogleReply(
          ai,
          org?.name ?? "",
          conn.replyInstructions,
          r,
        );
        await db
          .update(googleReviews)
          .set({ draft })
          .where(eq(googleReviews.id, r.id));
        return c.json({ draft });
      })

      /** Publishes (or edits) the business's public reply on Google. */
      .put("/google/reviews/:id/reply", async (c) => {
        await gate(c, "survey.replies.publish");
        const s = c.get("session")!;
        const db = c.get("db");
        const { reply } = z
          .object({ reply: z.string().trim().min(1).max(4000) })
          .parse(await c.req.json());
        const r = await review(c);
        const t = await token(c);
        let posted;
        try {
          posted = await putReply(need(), t, r.name, reply);
        } catch (e) {
          googleFail(e);
        }
        const now = new Date();
        await db
          .update(googleReviews)
          .set({
            reply: posted.comment ?? reply,
            repliedAt: posted.updateTime ? new Date(posted.updateTime) : now,
            repliedBy: s.user.id,
            autoReplied: false,
            draft: null,
          })
          .where(eq(googleReviews.id, r.id));
        await logActivity(db, c, {
          customerId: s.customer.id,
          userId: s.user.id,
          action: "google.replied",
          target: r.id,
        });
        return c.json({ reply: posted.comment ?? reply });
      })

      .delete("/google/reviews/:id/reply", async (c) => {
        await gate(c, "survey.replies.publish");
        const s = c.get("session")!;
        const db = c.get("db");
        const r = await review(c);
        const t = await token(c);
        try {
          await deleteReply(need(), t, r.name);
        } catch (e) {
          googleFail(e);
        }
        await db
          .update(googleReviews)
          .set({
            reply: null,
            repliedAt: null,
            repliedBy: null,
            autoReplied: false,
          })
          .where(eq(googleReviews.id, r.id));
        await logActivity(db, c, {
          customerId: s.customer.id,
          userId: s.user.id,
          action: "google.reply_deleted",
          target: r.id,
        });
        return c.body(null, 204);
      })
  );
};
