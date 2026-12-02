import { z } from "zod";
import { dayKey } from "./analytics.js";

/** What an alert watches. Stands join once the stands section exists. */
export const ALERT_TARGETS = ["survey", "complaint"] as const;
export type AlertTarget = (typeof ALERT_TARGETS)[number];

export const ALERT_FREQUENCIES = ["instant", "daily", "weekly", "monthly"] as const;
export type AlertFrequency = (typeof ALERT_FREQUENCIES)[number];

/**
 * Each event: its target, whether it can only be checked on a schedule
 * (a "nothing happened for X days" check has no moment to fire instantly),
 * and the parameter it needs.
 */
export const ALERT_EVENTS = {
  "response.new": { target: "survey", scheduledOnly: false, param: null },
  "response.low": { target: "survey", scheduledOnly: false, param: "stars" },
  "response.none": { target: "survey", scheduledOnly: true, param: "days" },
  "complaint.new": { target: "complaint", scheduledOnly: false, param: null },
  "complaint.stale": { target: "complaint", scheduledOnly: true, param: "days" },
  "complaint.closed": { target: "complaint", scheduledOnly: false, param: null },
} as const satisfies Record<string, { target: AlertTarget; scheduledOnly: boolean; param: "stars" | "days" | null }>;
export type AlertEvent = keyof typeof ALERT_EVENTS;
export const ALERT_EVENT_KEYS = Object.keys(ALERT_EVENTS) as AlertEvent[];

export const alertBodySchema = z
  .object({
    name: z.string().trim().min(2, { error: "اكتب اسمًا للتنبيه" }).max(80, { error: "الاسم طويل جدًا" }),
    event: z.enum(ALERT_EVENT_KEYS as [AlertEvent, ...AlertEvent[]], { error: "اختر الحدث" }),
    params: z
      .object({
        stars: z.number().int().min(1).max(5).optional(),
        days: z.number().int().min(1, { error: "أقل مدة يوم واحد" }).max(90, { error: "أقصى مدة 90 يومًا" }).optional(),
      })
      .default({}),
    frequency: z.enum(ALERT_FREQUENCIES, { error: "اختر التكرار" }),
    /** 0 = Sunday … 6 = Saturday, in the organization's time zone. Weekly only. */
    weekday: z.number().int().min(0).max(6).nullable().default(null),
    /** Survey ids the alert covers. Empty = every survey, including future ones. */
    scope: z.array(z.uuid()).max(200).default([]),
    /** Team members who receive it. */
    recipients: z.array(z.uuid()).min(1, { error: "اختر مستلمًا واحدًا على الأقل" }).max(50),
  })
  .superRefine((b, ctx) => {
    const ev = ALERT_EVENTS[b.event];
    if (ev.scheduledOnly && b.frequency === "instant")
      ctx.addIssue({ code: "custom", path: ["frequency"], message: "هذا الحدث يُفحص على جدول: اختر يوميًا أو أسبوعيًا أو شهريًا" });
    if (ev.param === "stars" && b.params.stars === undefined) ctx.addIssue({ code: "custom", path: ["params"], message: "اختر حد التقييم" });
    if (ev.param === "days" && b.params.days === undefined) ctx.addIssue({ code: "custom", path: ["params"], message: "اكتب عدد الأيام" });
    if (b.frequency === "weekly" && b.weekday === null) ctx.addIssue({ code: "custom", path: ["weekday"], message: "اختر يوم الإرسال" });
  });
export type AlertBody = z.infer<typeof alertBodySchema>;

/** Does a scope (empty = all) cover this survey? */
export const inAlertScope = (scope: readonly string[], surveyId: string) => scope.length === 0 || scope.includes(surveyId);

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Is a scheduled alert due at `now`? Schedules run once a day; days are
 * counted in the organization's time zone, and an alert never runs twice
 * on the same local day.
 */
export function alertDue(a: { frequency: AlertFrequency; weekday: number | null; lastRunAt: Date | null }, now: Date, timeZone: string): boolean {
  if (a.frequency === "instant") return false;
  const today = dayKey(now, timeZone);
  if (a.lastRunAt && dayKey(a.lastRunAt, timeZone) === today) return false;
  if (a.frequency === "daily") return true;
  if (a.frequency === "weekly") {
    const wd = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short" }).format(now);
    return WEEKDAYS.indexOf(wd) === a.weekday;
  }
  return today.endsWith("-01");
}

/** Start of the window a scheduled alert summarizes: since its last run, or one period back. */
export function alertWindowStart(a: { frequency: AlertFrequency; lastRunAt: Date | null }, now: Date): Date {
  if (a.lastRunAt) return a.lastRunAt;
  const days = a.frequency === "weekly" ? 7 : a.frequency === "monthly" ? 30 : 1;
  return new Date(now.getTime() - days * 86_400_000);
}
