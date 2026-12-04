import { describe, expect, it } from "vitest";
import { scoreResponse, maxAchievableScore } from "./scoring.js";
import {
  checkSubmission,
  newQuestion,
  structureChanges,
  surveyContentSchema,
  surveyTemplate,
  toScoringQuestions,
  validateForLaunch,
  middlePageOf,
  whatsappLink,
  type SurveyContent,
} from "./survey.js";

describe("survey templates", () => {
  it("BASIC template is valid, launchable and can reach 5/5", () => {
    const c = surveyContentSchema.parse(surveyTemplate("BASIC", "استبيان تجريبي"));
    expect(validateForLaunch(c)).toEqual([]);
    expect(maxAchievableScore(toScoringQuestions(c))).toBe(5);
  });

  it("GMB template has 3 questions", () => {
    const c = surveyTemplate("GMB_STANDARD", "x");
    expect(c.sections[0]!.questions.map((q) => q.type)).toEqual(["RATING", "TEXT", "PERSONAL_DATA"]);
  });

  it("validation flags missing text in the chosen languages only", () => {
    const c = surveyTemplate("BASIC", "عنوان");
    c.sections[0]!.questions.push(newQuestion("SINGLE_CHOICE"));
    const issues = validateForLaunch(c);
    expect(issues.map((i) => i.path)).toEqual(["sections.0.questions.3.text", "sections.0.questions.3.options"]);
    c.language = "both";
    expect(validateForLaunch(c).some((i) => i.path === "title")).toBe(true);
  });

  it("detects structure changes but allows text edits", () => {
    const a = surveyTemplate("BASIC", "x");
    const b = structuredClone(a);
    b.sections[0]!.questions[0]!.text.ar = "نص جديد";
    b.sections[0]!.questions[0]!.weight = 50;
    expect(structureChanges(a, b)).toEqual([]);
    b.sections[0]!.questions.pop();
    expect(structureChanges(a, b)).toEqual(["questions"]);
  });
});

describe("submissions", () => {
  const c = surveyTemplate("BASIC", "x");
  const [rating, nps, text] = c.sections[0]!.questions;

  it("requires required questions and checks ranges", () => {
    expect(checkSubmission(c, {})?.questionId).toBe(rating!.id);
    expect(checkSubmission(c, { [rating!.id]: 6, [nps!.id]: 9 })?.questionId).toBe(rating!.id);
    expect(checkSubmission(c, { [rating!.id]: 5, [nps!.id]: 0 })).toBeNull();
    expect(checkSubmission(c, { [rating!.id]: 5, [nps!.id]: 9, [text!.id]: "ممتاز" })).toBeNull();
  });

  it("scores with the shared weighted formula", () => {
    const s = scoreResponse(toScoringQuestions(c), { [rating!.id]: 4, [nps!.id]: 10 });
    // (0.8×10 + 1×10) / 20 × 5 = 4.5
    expect(s.score).toBe(4.5);
  });

  it("validates personal data fields", () => {
    const g = surveyTemplate("GMB_STANDARD", "x");
    const [r, , pd] = g.sections[0]!.questions;
    const phone = pd!.fields![1]!.id;
    expect(checkSubmission(g, { [r!.id]: 5, [pd!.id]: { [phone]: "abc" } })?.message).toBe("رقم الجوال غير صحيح");
    expect(checkSubmission(g, { [r!.id]: 5, [pd!.id]: { [phone]: "+201000000001" } })).toBeNull();
  });
});

describe("middle page", () => {
  const launchable = (c: SurveyContent) => validateForLaunch(c).map((i) => i.path);
  it("is on for the Google template, off for basic, with neutral equal buttons", () => {
    const g = surveyTemplate("GMB_STANDARD", "تقييم");
    expect(middlePageOf(g).enabled).toBe(true);
    expect(middlePageOf(surveyTemplate("BASIC", "x")).enabled).toBe(false);
    expect(middlePageOf(g).buttons.filter((b) => b.visible).map((b) => b.kind)).toEqual(["google", "survey"]);
    // No "great experience" / "I have complaints" wording that sorts happy and unhappy customers.
    expect(middlePageOf(g).buttons.map((b) => b.label.ar).join(" ")).not.toMatch(/رائعة|شكوى|ملاحظات سلبية/);
  });
  it("falls back to the default for surveys saved before it existed", () => {
    const old = surveyTemplate("BASIC", "x") as SurveyContent & { pages: { middle?: unknown } };
    delete old.pages.middle;
    expect(middlePageOf(old).buttons).toHaveLength(3);
  });
  it("needs a Google link, a WhatsApp number and safe custom links on launch", () => {
    const g = surveyTemplate("GMB_STANDARD", "تقييم");
    expect(launchable(g)).toContain("google.reviewUrl");
    g.google.reviewUrl = "https://g.page/r/example/review";
    expect(launchable(g)).toEqual([]);
    g.pages.middle.buttons[2]!.visible = true;
    expect(launchable(g)).toContain("pages.middle.buttons.2.url");
    g.pages.middle.buttons[2]!.url = "+20 100 123 4567";
    expect(launchable(g)).toEqual([]);
    expect(whatsappLink("+20 100 123 4567")).toBe("https://wa.me/201001234567");
    g.pages.middle.buttons.forEach((b) => (b.visible = false));
    expect(launchable(g)).toContain("pages.middle.buttons");
  });
});
