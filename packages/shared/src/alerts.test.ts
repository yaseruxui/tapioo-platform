import { describe, expect, it } from "vitest";
import { alertBodySchema, alertDue, alertWindowStart, inAlertScope } from "./alerts.js";

const base = { name: "تنبيه", recipients: ["0b1c2d3e-4f50-4a6b-8c7d-8e9f0a1b2c3d"] };

describe("alert body", () => {
  it("rejects instant frequency for scheduled-only events", () => {
    const r = alertBodySchema.safeParse({ ...base, event: "response.none", params: { days: 3 }, frequency: "instant" });
    expect(r.success).toBe(false);
  });
  it("needs the event's parameter and a weekday for weekly", () => {
    expect(alertBodySchema.safeParse({ ...base, event: "response.low", frequency: "instant" }).success).toBe(false);
    expect(alertBodySchema.safeParse({ ...base, event: "response.new", frequency: "weekly" }).success).toBe(false);
    expect(alertBodySchema.safeParse({ ...base, event: "response.new", frequency: "weekly", weekday: 0 }).success).toBe(true);
  });
  it("needs a recipient", () => {
    expect(alertBodySchema.safeParse({ ...base, recipients: [], event: "complaint.new", frequency: "instant" }).success).toBe(false);
  });
});

describe("alert schedule", () => {
  const tz = "Africa/Cairo";
  // 2026-12-06 is a Sunday; 23:30 UTC on the 5th is already the 6th in Cairo.
  const sunCairo = new Date("2026-12-05T23:30:00Z");
  it("uses the organization's day, not UTC", () => {
    expect(alertDue({ frequency: "weekly", weekday: 0, lastRunAt: null }, sunCairo, tz)).toBe(true);
    expect(alertDue({ frequency: "weekly", weekday: 6, lastRunAt: null }, sunCairo, tz)).toBe(false);
  });
  it("never runs twice on the same local day", () => {
    expect(alertDue({ frequency: "daily", weekday: null, lastRunAt: new Date("2026-12-05T22:10:00Z") }, sunCairo, tz)).toBe(false);
    expect(alertDue({ frequency: "daily", weekday: null, lastRunAt: new Date("2026-12-05T21:50:00Z") }, sunCairo, tz)).toBe(true);
  });
  it("monthly runs on the 1st, instant never runs on schedule", () => {
    expect(alertDue({ frequency: "monthly", weekday: null, lastRunAt: null }, new Date("2026-12-01T06:00:00Z"), tz)).toBe(true);
    expect(alertDue({ frequency: "monthly", weekday: null, lastRunAt: null }, new Date("2026-12-02T06:00:00Z"), tz)).toBe(false);
    expect(alertDue({ frequency: "instant", weekday: null, lastRunAt: null }, sunCairo, tz)).toBe(false);
  });
  it("window starts at the last run or one period back", () => {
    const now = new Date("2026-12-10T06:00:00Z");
    expect(alertWindowStart({ frequency: "weekly", lastRunAt: null }, now).toISOString()).toBe("2026-12-03T06:00:00.000Z");
    expect(alertWindowStart({ frequency: "daily", lastRunAt: new Date("2026-12-09T06:00:00Z") }, now).toISOString()).toBe("2026-12-09T06:00:00.000Z");
  });
  it("empty scope covers every survey", () => {
    expect(inAlertScope([], "x")).toBe(true);
    expect(inAlertScope(["a"], "x")).toBe(false);
  });
});
