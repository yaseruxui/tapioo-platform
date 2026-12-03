import { describe, expect, it } from "vitest";
import { matchesAnswerFilters, matchesStars, overview, questionCard, tokenize, wordCounts } from "./analytics.js";
import { newQuestion } from "./survey.js";

const row = (answers: Record<string, unknown>, score: number | null = null, at = "2026-12-01T10:00:00Z") => ({ id: Math.random().toString(), score, submittedAt: at, answers });

describe("answer filters (Mojarib bug #5)", () => {
  const rows = [row({ q1: "a", q2: 5 }), row({ q1: "b", q2: 3 }), row({ q1: ["a", "c"], q2: 5 }), row({ q1: "other:شيء", q2: "NA" })];
  it("matches single, multi and numeric answers", () => {
    expect(rows.filter((r) => matchesAnswerFilters(r, [{ questionId: "q1", values: ["a"] }]))).toHaveLength(2);
    expect(rows.filter((r) => matchesAnswerFilters(r, [{ questionId: "q2", values: [5] }]))).toHaveLength(2);
    expect(rows.filter((r) => matchesAnswerFilters(r, [{ questionId: "q1", values: ["a"] }, { questionId: "q2", values: [5] }]))).toHaveLength(2);
    expect(rows.filter((r) => matchesAnswerFilters(r, [{ questionId: "q1", values: ["other"] }]))).toHaveLength(1);
    expect(rows.filter((r) => matchesAnswerFilters(r, []))).toHaveLength(4);
  });
});

describe("rating filter (Mojarib bug #6)", () => {
  it("keeps scores below 1 in the 1-star bucket", () => {
    expect(matchesStars(0, [1])).toBe(true);
    expect(matchesStars(0.4, [1])).toBe(true);
    expect(matchesStars(4.5, [5])).toBe(true);
    expect(matchesStars(null, [1])).toBe(false);
    expect(matchesStars(null, [])).toBe(true);
  });
});

describe("question cards", () => {
  it("computes NPS for a 0-10 scale", () => {
    const q = { ...newQuestion("OPINION_SCALE"), id: "n" };
    const c = questionCard(q, [row({ n: 10 }), row({ n: 9 }), row({ n: 7 }), row({ n: 2 }), row({ n: "NA" })]);
    expect(c.kind).toBe("scale");
    if (c.kind !== "scale") return;
    expect(c.nps).toMatchObject({ nps: 25, promoters: 2, passives: 1, detractors: 1, total: 4 });
    expect(c.answered).toBe(4);
    expect(c.notApplicable).toBe(1);
    expect(c.distribution).toHaveLength(11);
  });
  it("counts choice options and other answers", () => {
    const q = { ...newQuestion("MULTIPLE_CHOICE"), id: "m" };
    const [o1, o2] = q.options!;
    const c = questionCard(q, [row({ m: [o1!.id, o2!.id] }), row({ m: [o1!.id, "other:x"] })]);
    if (c.kind !== "choice") throw new Error();
    expect(c.options.map((o) => o.count)).toEqual([2, 1]);
    expect(c.other).toBe(1);
  });
  it("never returns personal data values", () => {
    const q = { ...newQuestion("PERSONAL_DATA"), id: "p" };
    const c = questionCard(q, [row({ p: { f1: "0100000001" } }), row({ p: { f1: "" } })]);
    expect(c).toMatchObject({ kind: "count", answered: 1 });
    expect(JSON.stringify(c)).not.toContain("0100000001");
  });
});

describe("words", () => {
  it("normalizes Arabic and drops stop words", () => {
    expect(tokenize("الخدمة ممتازة جدًا في المطعم")).toEqual(["خدمه", "ممتازه", "مطعم"]);
    expect(tokenize("والموظفين بالمكان للطلب")).toEqual(["موظفين", "مكان", "طلب"]);
    expect(wordCounts(["الخدمة ممتازة", "خدمة بطيئة", "Great service"])[0]).toEqual({ word: "خدمه", count: 2 });
  });
});

describe("overview", () => {
  it("fills empty days in the organization's time zone", () => {
    const o = overview([row({}, 4, "2026-11-30T23:30:00Z"), row({}, 2, "2026-12-01T10:00:00Z")], {
      timeZone: "Africa/Cairo",
      from: new Date("2026-11-29T22:00:00Z"),
      to: new Date("2026-12-02T10:00:00Z"),
    });
    // 23:30 UTC on 30 Nov is 01:30 on 1 Dec in Cairo.
    expect(o.timeline.map((d) => [d.date, d.count])).toEqual([["2026-11-30", 0], ["2026-12-01", 2], ["2026-12-02", 0]]);
    expect(o.avgScore).toBe(3);
    expect(o.starDistribution.find((s) => s.stars === 4)!.count).toBe(1);
  });
});
