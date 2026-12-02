import { describe, expect, it } from "vitest";
import { computeNps, isNpsScale } from "./nps.js";
import { findPlaceholders, hasPlaceholders } from "./placeholders.js";
import { ALL_PERMISSIONS, can } from "./permissions.js";

describe("computeNps", () => {
  it("computes promoters minus detractors", () => {
    // 2 promoters, 1 passive, 1 detractor → (2−1)/4 = 25
    expect(computeNps([10, 9, 8, 3])).toEqual({ nps: 25, promoters: 2, passives: 1, detractors: 1, total: 4 });
  });
  it("is null with no answers", () => {
    expect(computeNps([]).nps).toBeNull();
  });
  it("only 0–10 scales are NPS", () => {
    expect(isNpsScale({ type: "OPINION_SCALE", max: 10, startAtZero: true })).toBe(true);
    expect(isNpsScale({ type: "OPINION_SCALE", max: 5, startAtZero: false })).toBe(false);
  });
});

describe("placeholders", () => {
  it("catches unfilled template slots", () => {
    expect(hasPlaceholders("يرجى التواصل على [أدخل الرقم]")).toBe(true);
    expect(hasPlaceholders("تواصل معنا على {phone}")).toBe(true);
    expect(hasPlaceholders("أهلًا <اسم العميل>")).toBe(true);
    expect(hasPlaceholders("رقمنا XXXX")).toBe(true);
    expect(findPlaceholders("[a] و {b}")).toEqual(["[a]", "{b}"]);
  });
  it("passes a clean reply", () => {
    expect(hasPlaceholders("شكرًا لزيارتك يا أحمد، نتشرف بشوفتك مرة تانية!")).toBe(false);
  });
});

describe("permissions", () => {
  it("has exactly 28 permissions", () => {
    expect(ALL_PERMISSIONS).toHaveLength(28);
    expect(new Set(ALL_PERMISSIONS).size).toBe(28);
  });
  it("owner can do anything, employee needs a grant", () => {
    const survey = { type: "survey" as const, id: "s1" };
    expect(can({ role: "owner", grants: [] }, "survey.launch", survey)).toBe(true);
    const emp = {
      role: "employee" as const,
      grants: [{ resourceType: "survey" as const, resourceId: "s1", permissions: ["survey.results.view" as const] }],
    };
    expect(can(emp, "survey.results.view", survey)).toBe(true);
    expect(can(emp, "survey.launch", survey)).toBe(false);
    expect(can(emp, "survey.results.view", { type: "survey", id: "s2" })).toBe(false);
  });
  it("ALL grant covers future resources", () => {
    const emp = {
      role: "employee" as const,
      grants: [{ resourceType: "stand" as const, resourceId: "ALL" as const, permissions: ["stand.view" as const] }],
    };
    expect(can(emp, "stand.view", { type: "stand", id: "new-stand" })).toBe(true);
  });
});
