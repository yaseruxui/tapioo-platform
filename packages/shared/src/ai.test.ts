import { describe, expect, it } from "vitest";
import { applyTranslations, missingTranslations } from "./ai.js";
import { surveyTemplate } from "./survey.js";

describe("translation helpers", () => {
  it("finds only empty targets and never overwrites", () => {
    const c = surveyTemplate("GMB_STANDARD", "مطعم");
    c.sections[0]!.questions[0]!.text.en = "Rate us";
    c.sections[0]!.questions[1]!.text.en = "";
    c.sections[0]!.questions[2]!.fields![0]!.label.en = "";
    const items = missingTranslations(c, "ar", "en");
    const keys = items.map((i) => i.key);
    expect(keys).toContain("title");
    expect(keys).not.toContain("sections.0.questions.0.text");
    expect(keys).toContain("sections.0.questions.2.fields.0.label");
    expect(items.find((i) => i.key === "title")!.max).toBe(150);
    const filled = applyTranslations(c, "en", { title: "Restaurant", "sections.0.questions.0.text": "SHOULD NOT APPLY", "sections.0.questions.1.text": "x".repeat(900) });
    expect(filled.title.en).toBe("Restaurant");
    expect(filled.sections[0]!.questions[0]!.text.en).toBe("Rate us");
    expect(filled.sections[0]!.questions[1]!.text.en).toHaveLength(500);
    expect(c.title.en).toBe("");
  });
});
