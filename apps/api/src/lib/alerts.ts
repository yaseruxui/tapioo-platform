import {
  ALERT_EVENTS,
  alertDue,
  alertWindowStart,
  inAlertScope,
  scoreToStars,
  type AlertEvent,
  type AlertFrequency,
} from "@tapioo/shared";
import { and, eq, gte, inArray, lt, sql } from "drizzle-orm";
import type { Db } from "../db/client.js";
import {
  alertLogs,
  complaintThreads,
  customers,
  notifications,
  results,
  smartAlerts,
  surveys,
  users,
} from "../db/schema.js";
import { emailConfig, trySend } from "./email.js";

type AlertRow = typeof smartAlerts.$inferSelect;
type Payload = Record<string, string | number | null>;

/**
 * Sends an alert to its recipients: an in-app notification for each active
 * team member it names, an email to each when email is set up, and a send-log entry.
 */
async function deliver(db: Db, a: AlertRow, payload: Payload) {
  const people = a.recipients.length
    ? await db
        .select({ id: users.id, email: users.email })
        .from(users)
        .where(
          and(
            eq(users.customerId, a.customerId),
            eq(users.status, "active"),
            inArray(users.id, a.recipients),
          ),
        )
    : [];
  const active = people.map((u) => u.id);
  const full: Payload = {
    alertId: a.id,
    name: a.name,
    event: a.event,
    ...payload,
  };
  if (active.length)
    await db
      .insert(notifications)
      .values(
        active.map((userId) => ({ userId, type: "alert", payload: full })),
      );
  let emailSent = false;
  if (people.length && emailConfig().mailer) {
    const text = alertEmailText(full);
    const sent = await Promise.all(
      people.map((u) =>
        trySend({
          to: u.email,
          subject: `تنبيه: ${a.name}`,
          text,
          action: {
            label: "افتح المنصة",
            url: `${emailConfig().appOrigin}${alertPath(full)}`,
          },
        }),
      ),
    );
    emailSent = sent.some(Boolean);
  }
  await db
    .insert(alertLogs)
    .values({
      alertId: a.id,
      status: active.length ? "delivered" : "no_recipients",
      recipients: active,
      summary: full,
      emailSent,
    });
}

const daysAr = (n: unknown) => {
  const d = Number(n ?? 1);
  return d === 1
    ? "يوم"
    : d === 2
      ? "يومين"
      : d <= 10
        ? `${d} أيام`
        : `${d} يومًا`;
};

/** Arabic email body for an alert. Counts are written as "label: n" so no plural forms are needed. */
export function alertEmailText(p: Payload) {
  const survey = p.survey ? `«${p.survey}»` : "";
  const lines: Record<string, string> = {
    "response.new":
      p.count !== undefined
        ? `مشاركات جديدة: ${p.count}`
        : `مشاركة جديدة في ${survey}.`,
    "response.low":
      p.count !== undefined
        ? `تقييمات منخفضة: ${p.count}`
        : `تقييم ${p.stars} من 5 في ${survey} (الرد ${p.resultPubId}).`,
    "response.none": `لم تصل أي مشاركات منذ ${daysAr(p.days)}.`,
    "complaint.new":
      p.count !== undefined
        ? `شكاوى جديدة: ${p.count}`
        : `شكوى جديدة ${p.pubId} في ${survey}.`,
    "complaint.closed":
      p.count !== undefined
        ? `شكاوى أُغلقت: ${p.count}`
        : `أُغلقت الشكوى ${p.pubId}.`,
    "complaint.stale": `شكاوى مفتوحة منذ أكثر من ${daysAr(p.days)}: ${p.count}`,
  };
  return `${lines[String(p.event)] ?? ""}\n\nالتنبيه: «${p.name}»`;
}

const alertPath = (p: Payload) =>
  String(p.event).startsWith("complaint")
    ? p.threadId
      ? `/complaint-kanban?open=${p.threadId}`
      : "/complaint-kanban"
    : p.surveyId
      ? `/surveys/${p.surveyId}?tab=results`
      : "/surveys";

/** Active instant alerts of one event in an organization. */
const instantAlerts = (db: Db, customerId: string, event: AlertEvent) =>
  db
    .select()
    .from(smartAlerts)
    .where(
      and(
        eq(smartAlerts.customerId, customerId),
        eq(smartAlerts.event, event),
        eq(smartAlerts.active, true),
        eq(smartAlerts.frequency, "instant"),
      ),
    );

/** Called right after a response is stored. Never throws: an alert must not fail a submission. */
export async function alertOnResponse(
  db: Db,
  r: {
    customerId: string;
    surveyId: string;
    score: number | null;
    pubId: string;
  },
) {
  try {
    // One after the other: parallel queries on one pooled connection can hang.
    const newAlerts = await instantAlerts(db, r.customerId, "response.new");
    const lowAlerts = await instantAlerts(db, r.customerId, "response.low");
    const due = [
      ...newAlerts.filter((a) => inAlertScope(a.scope, r.surveyId)),
      ...lowAlerts.filter(
        (a) =>
          inAlertScope(a.scope, r.surveyId) &&
          r.score !== null &&
          scoreToStars(r.score) <= (a.params.stars ?? 0),
      ),
    ];
    if (!due.length) return;
    const [s] = await db
      .select({ name: surveys.name })
      .from(surveys)
      .where(eq(surveys.id, r.surveyId));
    for (const a of due)
      await deliver(db, a, {
        surveyId: r.surveyId,
        survey: s?.name ?? "",
        resultPubId: r.pubId,
        stars: r.score === null ? null : scoreToStars(r.score),
      });
  } catch (e) {
    console.error("alertOnResponse failed", e);
  }
}

/** Called when a complaint is opened or closed. Never throws. */
export async function alertOnComplaint(
  db: Db,
  event: "complaint.new" | "complaint.closed",
  t: { customerId: string; surveyId: string; id: string; pubId: string },
) {
  try {
    const due = (await instantAlerts(db, t.customerId, event)).filter((a) =>
      inAlertScope(a.scope, t.surveyId),
    );
    if (!due.length) return;
    const [s] = await db
      .select({ name: surveys.name })
      .from(surveys)
      .where(eq(surveys.id, t.surveyId));
    for (const a of due)
      await deliver(db, a, {
        surveyId: t.surveyId,
        survey: s?.name ?? "",
        threadId: t.id,
        pubId: t.pubId,
      });
  } catch (e) {
    console.error("alertOnComplaint failed", e);
  }
}

const DAY = 86_400_000;

/** How many matching events a scheduled alert found. null = nothing to send. */
async function scheduledCount(
  db: Db,
  a: AlertRow,
  now: Date,
): Promise<Payload | null> {
  const from = alertWindowStart(
    { frequency: a.frequency as AlertFrequency, lastRunAt: a.lastRunAt },
    now,
  );
  const scopeR = a.scope.length
    ? inArray(results.surveyId, a.scope)
    : undefined;
  const scopeC = a.scope.length
    ? inArray(complaintThreads.surveyId, a.scope)
    : undefined;
  const one = async (q: Promise<{ n: number }[]>) => (await q)[0]?.n ?? 0;
  let n = 0;
  switch (a.event) {
    case "response.new":
      n = await one(
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(results)
          .where(
            and(
              eq(results.customerId, a.customerId),
              gte(results.submittedAt, from),
              scopeR,
            ),
          ),
      );
      break;
    case "response.low":
      // floor(x + 0.5) rounds like scoreToStars (Math.round), unlike Postgres round() on floats.
      n = await one(
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(results)
          .where(
            and(
              eq(results.customerId, a.customerId),
              gte(results.submittedAt, from),
              scopeR,
              sql`greatest(1, floor(${results.score} + 0.5)) <= ${a.params.stars ?? 0}`,
            ),
          ),
      );
      break;
    case "response.none": {
      const days = a.params.days ?? 1;
      const recent = await one(
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(results)
          .where(
            and(
              eq(results.customerId, a.customerId),
              gte(results.submittedAt, new Date(now.getTime() - days * DAY)),
              scopeR,
            ),
          ),
      );
      return recent === 0 ? { days } : null;
    }
    case "complaint.new":
      n = await one(
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(complaintThreads)
          .where(
            and(
              eq(complaintThreads.customerId, a.customerId),
              gte(complaintThreads.createdAt, from),
              scopeC,
            ),
          ),
      );
      break;
    case "complaint.closed":
      n = await one(
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(complaintThreads)
          .where(
            and(
              eq(complaintThreads.customerId, a.customerId),
              gte(complaintThreads.closedAt, from),
              scopeC,
            ),
          ),
      );
      break;
    case "complaint.stale": {
      const days = a.params.days ?? 1;
      n = await one(
        db
          .select({ n: sql<number>`count(*)::int` })
          .from(complaintThreads)
          .where(
            and(
              eq(complaintThreads.customerId, a.customerId),
              inArray(complaintThreads.status, ["open", "pending"]),
              lt(
                complaintThreads.createdAt,
                new Date(now.getTime() - days * DAY),
              ),
              scopeC,
            ),
          ),
      );
      return n ? { count: n, days } : null;
    }
  }
  return n ? { count: n, from: from.toISOString() } : null;
}

/** Runs every scheduled alert that is due now. Called once a day by the cron route. */
export async function runScheduledAlerts(db: Db, now = new Date()) {
  const rows = await db
    .select({ a: smartAlerts, tz: customers.timezone })
    .from(smartAlerts)
    .innerJoin(customers, eq(customers.id, smartAlerts.customerId))
    .where(
      and(
        eq(smartAlerts.active, true),
        sql`${smartAlerts.frequency} <> 'instant'`,
      ),
    );
  let sent = 0;
  for (const { a, tz } of rows) {
    if (
      !alertDue(
        {
          frequency: a.frequency as AlertFrequency,
          weekday: a.weekday,
          lastRunAt: a.lastRunAt,
        },
        now,
        tz,
      )
    )
      continue;
    if (!ALERT_EVENTS[a.event]) continue;
    const payload = await scheduledCount(db, a, now);
    if (payload) {
      await deliver(db, a, payload);
      sent++;
    }
    await db
      .update(smartAlerts)
      .set({ lastRunAt: now })
      .where(eq(smartAlerts.id, a.id));
  }
  return { checked: rows.length, sent };
}
