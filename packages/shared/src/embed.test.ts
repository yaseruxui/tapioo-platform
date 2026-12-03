import { describe, expect, it } from "vitest";
import { displayName, embedItems, embedSettingsSchema, redactContacts } from "./embed.js";
import { allQuestions, surveyTemplate } from "./survey.js";

describe("embed", () => {
  it("hides phones, emails and links typed into a comment", () => {
    expect(redactContacts("كلموني على 01012345678 شكرا")).toBe("كلموني على ••• شكرا");
    expect(redactContacts("call +20 100 123 4567")).toBe("call •••");
    expect(redactContacts("رقمي ٠١٠١٢٣٤٥٦٧٨")).toBe("رقمي •••");
    expect(redactContacts("mail a.b@test.example.com now")).toBe("mail ••• now");
    expect(redactContacts("see https://x.example/p?q=1")).toBe("see •••");
    expect(redactContacts("خدمة 5 نجوم في 2026")).toBe("خدمة 5 نجوم في 2026");
  });
  it("shows a first name and an initial only", () => {
    expect(displayName("سارة أحمد علي")).toBe("سارة أ.");
    expect(displayName("Omar")).toBe("Omar");
    expect(displayName("  ")).toBeNull();
    expect(displayName("01012345678")).toBeNull();
    expect(displayName("x@y.com")).toBeNull();
  });
  it("filters by stars and length, newest first, capped", () => {
    const c = surveyTemplate("GMB_STANDARD", "t");
    const qs = allQuestions(c);
    const text = qs.find((q) => q.type === "TEXT")!;
    const pd = qs.find((q) => q.type === "PERSONAL_DATA")!;
    const nameF = pd.fields!.find((f) => f.type === "text")!;
    const phoneF = pd.fields!.find((f) => f.type === "phone")!;
    const s = embedSettingsSchema.parse({ textQuestionId: text.id, nameQuestionId: pd.id, maxItems: 2 });
    const row = (id: string, score: number | null, t: unknown, day: number) => ({
      pubId: id,
      score,
      submittedAt: new Date(Date.UTC(2026, 10, day)),
      answers: { [text.id]: t, [pd.id]: { [nameF.id]: "منى سامي", [phoneF.id]: "01011112222" } },
    });
    const items = embedItems(c, s, [
      row("R1", 5, "تجربة ممتازة والخدمة سريعة جدًا", 1),
      row("R2", 2.4, "سيئة جدًا ولن أعود مرة أخرى أبدًا", 5),
      row("R3", 4.6, "قصير", 6),
      row("R4", 4.5, "المكان نظيف والموظفون لطفاء جدًا", 4),
      row("R5", null, "بدون تقييم لكن تعليق طويل بما يكفي", 7),
      row("R6", 5, "رائع جدًا أنصح به الجميع بلا تردد", 2),
    ]);
    expect(items.map((i) => i.id)).toEqual(["R4", "R6"]);
    expect(items[0]).toMatchObject({ name: "منى س.", stars: 5 });
    expect(JSON.stringify(items)).not.toContain("01011112222");
  });
  it("never uses a non-text question as the text source", () => {
    const c = surveyTemplate("BASIC", "t");
    const rating = allQuestions(c).find((q) => q.type === "RATING")!;
    const s = embedSettingsSchema.parse({ textQuestionId: rating.id, nameQuestionId: null });
    expect(embedItems(c, s, [{ pubId: "R1", score: 5, submittedAt: new Date(), answers: { [rating.id]: "01012345678 long enough text here" } }])).toEqual([]);
  });
});
