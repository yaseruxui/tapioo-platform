import { describe, expect, it } from "vitest";
import { answerFraction, maxAchievableScore, scoreResponse, scoreToStars } from "./scoring.js";
import { defaultWeight, type Question } from "./questions.js";

const stars = (id: string, weight = 10): Question => ({ id, type: "RATING", weight, max: 5, isClassification: false });
const branch: Question = {
  id: "branch",
  type: "SINGLE_CHOICE",
  isClassification: true,
  weight: defaultWeight("SINGLE_CHOICE", true),
  options: [
    { id: "riyadh", label: "الرياض", scorePercent: 0 },
    { id: "jeddah", label: "جدة", scorePercent: 0 },
  ],
};

describe("defaultWeight", () => {
  it("gives classification and unscored types weight 0", () => {
    expect(defaultWeight("SINGLE_CHOICE", true)).toBe(0);
    expect(defaultWeight("TEXT")).toBe(0);
    expect(defaultWeight("PERSONAL_DATA")).toBe(0);
    expect(defaultWeight("MEDIA_UPLOAD")).toBe(0);
    expect(defaultWeight("RATING")).toBe(10);
  });
});

describe("scoreResponse", () => {
  it("each star is 20% of the weight", () => {
    expect(answerFraction(stars("q"), 1)).toBeCloseTo(0.2);
    expect(scoreResponse([stars("q")], { q: 4 }).score).toBe(4);
  });

  it("Mojarib bug #1: a branch question does not cap the score", () => {
    const qs = [branch, stars("a"), stars("b")];
    expect(scoreResponse(qs, { branch: "riyadh", a: 5, b: 5 }).score).toBe(5);
    expect(maxAchievableScore(qs)).toBe(5);
  });

  it("detects the bug when a classification question is weighted", () => {
    const bad = [{ ...branch, weight: 10 }, stars("a", 10), stars("b", 10)];
    expect(maxAchievableScore(bad)).toBe(3.33);
  });

  it("weights questions differently", () => {
    // 5/5 on weight 30, 1/5 on weight 10 → (30 + 2) / 40 × 5 = 4
    const qs = [stars("a", 30), stars("b", 10)];
    expect(scoreResponse(qs, { a: 5, b: 1 }).score).toBe(4);
  });

  it("opinion scale = value / top", () => {
    const q: Question = { id: "s", type: "OPINION_SCALE", weight: 10, max: 10, startAtZero: true, isClassification: false };
    expect(scoreResponse([q], { s: 7 }).score).toBe(3.5);
    expect(scoreResponse([q], { s: 0 }).score).toBe(0);
  });

  it("single choice uses option percentages", () => {
    const q: Question = {
      id: "c", type: "SINGLE_CHOICE", weight: 10, isClassification: false,
      options: [
        { id: "good", label: "ممتاز", scorePercent: 100 },
        { id: "ok", label: "مقبول", scorePercent: 50 },
        { id: "bad", label: "سيئ", scorePercent: 0 },
      ],
    };
    expect(scoreResponse([q], { c: "ok" }).score).toBe(2.5);
  });

  it("multiple choice is capped at 100%", () => {
    const q: Question = {
      id: "m", type: "MULTIPLE_CHOICE", weight: 10, isClassification: false,
      options: [
        { id: "x", label: "x", scorePercent: 70 },
        { id: "y", label: "y", scorePercent: 60 },
      ],
    };
    expect(scoreResponse([q], { m: ["x", "y"] }).score).toBe(5);
    expect(scoreResponse([q], { m: ["y"] }).score).toBe(3);
  });

  it("free text / personal data / media never count", () => {
    const qs: Question[] = [
      stars("a"),
      { id: "t", type: "TEXT", weight: 50, isClassification: false },
    ];
    expect(scoreResponse(qs, { a: 5, t: "رائع" }).score).toBe(5);
  });

  it("N/A and skipped answers leave the denominator", () => {
    const qs = [stars("a"), stars("b")];
    expect(scoreResponse(qs, { a: 4, b: "NA" }).score).toBe(4);
    expect(scoreResponse(qs, { a: 4 }).score).toBe(4);
  });

  it("returns null when nothing scorable was answered", () => {
    expect(scoreResponse([branch, stars("a")], { branch: "jeddah" }).score).toBeNull();
  });
});

describe("scoreToStars", () => {
  it("Mojarib bug #6: scores below 1 still land in a bucket", () => {
    expect(scoreToStars(0)).toBe(1);
    expect(scoreToStars(0.4)).toBe(1);
    expect(scoreToStars(2.5)).toBe(3);
    expect(scoreToStars(5)).toBe(5);
  });
});
