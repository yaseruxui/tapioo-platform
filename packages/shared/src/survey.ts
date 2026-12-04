import { z } from "zod";
import { defaultWeight, QUESTION_TYPES, UNSCORED_TYPES, type Question, type QuestionType } from "./questions.js";

/** Survey types (spec §4.1). */
export const SURVEY_TYPES = ["BASIC", "GMB_STANDARD", "GMB_INTEGRATION", "EMAIL"] as const;
export type SurveyType = (typeof SURVEY_TYPES)[number];
/** Types that can be created today; the rest need Google or an email provider. */
export const CREATABLE_SURVEY_TYPES: readonly SurveyType[] = ["BASIC", "GMB_STANDARD"];

export const SURVEY_STATUSES = ["DRAFT", "LAUNCHING", "COMPLETE"] as const;
export type SurveyStatus = (typeof SURVEY_STATUSES)[number];

export const SURVEY_LANGUAGES = ["ar", "en", "both"] as const;
export type SurveyLanguage = (typeof SURVEY_LANGUAGES)[number];

/** Text in each survey language. Only the languages the survey uses are required. */
export const localText = (max: number) =>
  z.object({
    ar: z.string().max(max, { error: `النص يجب ألا يزيد عن ${max} حرف` }).default(""),
    en: z.string().max(max, { error: `النص يجب ألا يزيد عن ${max} حرف` }).default(""),
  });
export type LocalText = { ar: string; en: string };

export const RATING_SHAPES = ["star", "heart", "thumb", "face", "number"] as const;
export type RatingShape = (typeof RATING_SHAPES)[number];

export const PERSONAL_FIELD_TYPES = ["text", "number", "phone", "email", "date"] as const;

const id = z.string().min(1).max(40);

export const surveyOptionSchema = z.object({
  id,
  label: localText(200),
  scorePercent: z.number().min(0).max(100).default(0),
});

export const personalFieldSchema = z.object({
  id,
  type: z.enum(PERSONAL_FIELD_TYPES),
  label: localText(100),
  optional: z.boolean().default(true),
});

export const surveyQuestionSchema = z.object({
  id,
  type: z.enum(QUESTION_TYPES),
  text: localText(500),
  optional: z.boolean().default(false),
  showNA: z.boolean().default(false),
  isClassification: z.boolean().default(false),
  weight: z.number().min(0).max(100),
  /** RATING: symbols (3–10). OPINION_SCALE: scale end (5–10). */
  max: z.number().int().min(1).max(10).optional(),
  startAtZero: z.boolean().optional(),
  shape: z.enum(RATING_SHAPES).optional(),
  minLabel: localText(60).optional(),
  maxLabel: localText(60).optional(),
  /** TEXT max length (≤ 1000). */
  maxLength: z.number().int().min(10).max(1000).optional(),
  allowOther: z.boolean().optional(),
  options: z.array(surveyOptionSchema).optional(),
  fields: z.array(personalFieldSchema).optional(),
  /** PERSONAL_DATA: the respondent must tick consent before submitting. */
  consent: localText(300).optional(),
});
export type SurveyQuestion = z.infer<typeof surveyQuestionSchema>;

export const sectionSchema = z.object({
  id,
  title: localText(120),
  questions: z.array(surveyQuestionSchema).max(50),
  /** Where to go after the last question of this section. */
  next: z
    .object({ type: z.enum(["next", "section", "submit"]), sectionId: z.string().optional() })
    .default({ type: "next" }),
});
export type Section = z.infer<typeof sectionSchema>;

/**
 * Middle page (spec §4.5, Mojarib's "الصفحة الوسطى"): what a customer sees right after
 * scanning a stand, before the questions. A short welcome and buttons: Google review,
 * the survey itself, WhatsApp and custom links. Every visible button shows to every
 * customer with the same weight, and default labels are neutral: telling happy
 * customers to go to Google and unhappy ones to the survey is review gating, which
 * Google forbids (Mojarib bug #3).
 */
export const MIDDLE_BUTTON_KINDS = ["google", "survey", "whatsapp", "custom"] as const;
export type MiddleButtonKind = (typeof MIDDLE_BUTTON_KINDS)[number];

export const middleButtonSchema = z.object({
  id,
  kind: z.enum(MIDDLE_BUTTON_KINDS),
  visible: z.boolean().default(true),
  label: localText(80),
  /** custom: an https link. whatsapp: the phone number in international form. google: uses google.reviewUrl. */
  url: z.string().max(500).default(""),
});
export type MiddleButton = z.infer<typeof middleButtonSchema>;

export const middlePageSchema = z.object({
  enabled: z.boolean().default(false),
  text: localText(1000),
  buttons: z.array(middleButtonSchema).max(8),
});
export type MiddlePage = z.infer<typeof middlePageSchema>;

/** Default middle page: Google and the survey shown, WhatsApp hidden, all with neutral labels. */
export function defaultMiddlePage(enabled = false): MiddlePage {
  return {
    enabled,
    text: { ar: "شكرًا لزيارتك! يهمنا أن نسمع رأيك.", en: "Thanks for visiting! We'd love to hear from you." },
    buttons: [
      { id: "google", kind: "google", visible: true, label: { ar: "قيّم تجربتك على جوجل", en: "Rate your experience on Google" }, url: "" },
      { id: "survey", kind: "survey", visible: true, label: { ar: "شاركنا رأيك وملاحظاتك", en: "Share your feedback with us" }, url: "" },
      { id: "whatsapp", kind: "whatsapp", visible: false, label: { ar: "تواصل معنا على واتساب", en: "Chat with us on WhatsApp" }, url: "" },
    ],
  };
}

/** The survey's middle page, or the default for surveys saved before it existed. */
export const middlePageOf = (c: { pages: { middle?: MiddlePage } }): MiddlePage => c.pages.middle ?? defaultMiddlePage();

/** WhatsApp chat link for a phone number typed with or without +, spaces or dashes. Null when it isn't a number. */
export function whatsappLink(phone: string) {
  const digits = phone.replace(/[\s()+-]/g, "");
  return /^\d{8,15}$/.test(digits) ? `https://wa.me/${digits}` : null;
}

export const surveyContentSchema = z.object({
  title: localText(150),
  language: z.enum(SURVEY_LANGUAGES).default("ar"),
  sections: z.array(sectionSchema).min(1).max(20),
  pages: z
    .object({
      instruction: z.object({ enabled: z.boolean().default(false), text: localText(1000) }),
      middle: middlePageSchema.default(() => defaultMiddlePage()),
      thankYou: z.object({
        title: localText(120),
        message: localText(500),
        buttonLabel: localText(40).optional(),
        buttonUrl: z.string().max(500).optional(),
      }),
    }),
  google: z
    .object({
      /** Google review link shown to every respondent (no review gating, spec §11). */
      reviewUrl: z.string().max(500).default(""),
    })
    .default({ reviewUrl: "" }),
  settings: z
    .object({
      progressBar: z.boolean().default(true),
      allowBack: z.boolean().default(true),
      /** Open a complaint when the score is at or below this (1–5). null = off. */
      complaintThreshold: z.number().min(1).max(5).nullable().default(null),
    })
    .default({ progressBar: true, allowBack: true, complaintThreshold: null }),
});
export type SurveyContent = z.infer<typeof surveyContentSchema>;

export const allQuestions = (c: SurveyContent) => c.sections.flatMap((s) => s.questions);

/** Questions in the shape the scorer expects. */
export const toScoringQuestions = (c: SurveyContent): Question[] =>
  allQuestions(c).map((q) => ({
    id: q.id,
    type: q.type,
    isClassification: q.isClassification,
    weight: q.weight,
    max: q.max,
    startAtZero: q.startAtZero,
    options: q.options?.map((o) => ({ id: o.id, label: o.label.ar || o.label.en, scorePercent: o.scorePercent })),
  }));

const t = (ar: string, en: string): LocalText => ({ ar, en });
let seq = 0;
/** Short id unique inside one survey. */
export const newId = (prefix: string) => `${prefix}${Date.now().toString(36)}${(seq++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** A new question with sensible defaults for its type. */
export function newQuestion(type: QuestionType): SurveyQuestion {
  const base: SurveyQuestion = {
    id: newId("q"),
    type,
    text: t("", ""),
    optional: false,
    showNA: false,
    isClassification: false,
    weight: defaultWeight(type),
  };
  switch (type) {
    case "RATING":
      return { ...base, max: 5, shape: "star" };
    case "OPINION_SCALE":
      return { ...base, max: 10, startAtZero: true, minLabel: t("غير محتمل", "Not likely"), maxLabel: t("محتمل جدًا", "Very likely") };
    case "SINGLE_CHOICE":
    case "MULTIPLE_CHOICE":
      return {
        ...base,
        options: [
          { id: newId("o"), label: t("", ""), scorePercent: type === "SINGLE_CHOICE" ? 100 : 50 },
          { id: newId("o"), label: t("", ""), scorePercent: 0 },
        ],
      };
    case "TEXT":
      return { ...base, optional: true, maxLength: 1000 };
    case "PERSONAL_DATA":
      return {
        ...base,
        optional: true,
        fields: [
          { id: newId("f"), type: "text", label: t("الاسم", "Name"), optional: true },
          { id: newId("f"), type: "phone", label: t("رقم الجوال", "Mobile number"), optional: true },
        ],
        consent: t("أوافق على أن تتواصل معي المنشأة بخصوص تقييمي.", "I agree that the business may contact me about my feedback."),
      };
    default:
      return { ...base, optional: true };
  }
}

function q(type: QuestionType, ar: string, en: string, extra: Partial<SurveyQuestion> = {}): SurveyQuestion {
  return { ...newQuestion(type), text: t(ar, en), ...extra };
}

/** Starting content for each survey type. */
export function surveyTemplate(type: SurveyType, name: string): SurveyContent {
  const thankYou = {
    title: t("شكرًا لك!", "Thank you!"),
    message: t("وصل تقييمك، ورأيك يساعدنا على التحسّن.", "We got your feedback. It helps us improve."),
  };
  const common = {
    title: t(name, ""),
    language: "ar" as const,
    pages: { instruction: { enabled: false, text: t("", "") }, middle: defaultMiddlePage(), thankYou },
    google: { reviewUrl: "" },
    settings: { progressBar: true, allowBack: true, complaintThreshold: null },
  };
  if (type === "GMB_STANDARD") {
    return {
      ...common,
      pages: { ...common.pages, middle: defaultMiddlePage(true) },
      sections: [
        {
          id: newId("s"),
          title: t("", ""),
          next: { type: "next" },
          questions: [
            q("RATING", "كيف تقيّم تجربتك معنا؟", "How would you rate your experience?"),
            q("TEXT", "هل لديك ملاحظات أو اقتراحات؟", "Any comments or suggestions?"),
            q("PERSONAL_DATA", "بيانات التواصل (اختياري)", "Contact details (optional)"),
          ],
        },
      ],
    };
  }
  return {
    ...common,
    sections: [
      {
        id: newId("s"),
        title: t("", ""),
        next: { type: "next" },
        questions: [
          q("RATING", "كيف تقيّم تجربتك بشكل عام؟", "How would you rate your overall experience?"),
          q("OPINION_SCALE", "ما مدى احتمال أن توصي بنا لصديق؟", "How likely are you to recommend us to a friend?"),
          q("TEXT", "ما الذي يمكننا تحسينه؟", "What could we improve?"),
        ],
      },
    ],
  };
}

export interface ValidationIssue {
  path: string;
  message: string;
}

/** Checks a survey can be launched (spec: launch runs validate first). */
export function validateForLaunch(c: SurveyContent): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const langs: ("ar" | "en")[] = c.language === "both" ? ["ar", "en"] : [c.language];
  const missing = (txt: LocalText | undefined) => !txt || langs.some((l) => !txt[l]?.trim());
  if (missing(c.title)) issues.push({ path: "title", message: "اكتب عنوان الاستبيان" });
  const qs = allQuestions(c);
  if (qs.length === 0) issues.push({ path: "sections", message: "أضف سؤالًا واحدًا على الأقل" });
  c.sections.forEach((s, si) => {
    s.questions.forEach((qq, qi) => {
      const where = `sections.${si}.questions.${qi}`;
      const n = `السؤال ${qi + 1}${c.sections.length > 1 ? ` في القسم ${si + 1}` : ""}`;
      if (missing(qq.text)) issues.push({ path: `${where}.text`, message: `اكتب نص ${n}` });
      if (qq.type === "SINGLE_CHOICE" || qq.type === "MULTIPLE_CHOICE") {
        if ((qq.options?.length ?? 0) < 2) issues.push({ path: `${where}.options`, message: `${n} يحتاج خيارين على الأقل` });
        if (qq.options?.some((o) => missing(o.label))) issues.push({ path: `${where}.options`, message: `اكتب كل خيارات ${n}` });
      }
      if (qq.type === "PERSONAL_DATA" && (qq.fields?.length ?? 0) === 0) {
        issues.push({ path: `${where}.fields`, message: `${n} يحتاج حقلًا واحدًا على الأقل` });
      }
    });
    if (s.next.type === "section" && !c.sections.some((x) => x.id === s.next.sectionId)) {
      issues.push({ path: `sections.${si}.next`, message: `اختر القسم الذي يأتي بعد القسم ${si + 1}` });
    }
  });
  const mid = middlePageOf(c);
  if (mid.enabled) {
    const shown = mid.buttons.filter((b) => b.visible);
    if (!shown.length) issues.push({ path: "pages.middle.buttons", message: "أظهر زرًا واحدًا على الأقل في الصفحة الوسطى" });
    mid.buttons.forEach((b, i) => {
      if (!b.visible) return;
      const where = `pages.middle.buttons.${i}`;
      if (missing(b.label)) issues.push({ path: `${where}.label`, message: "اكتب نص كل زر ظاهر في الصفحة الوسطى" });
      if (b.kind === "google" && !c.google.reviewUrl) issues.push({ path: "google.reviewUrl", message: "زر جوجل في الصفحة الوسطى يحتاج رابط التقييم على جوجل في الإعدادات" });
      if (b.kind === "whatsapp" && !whatsappLink(b.url)) issues.push({ path: `${where}.url`, message: "اكتب رقم واتساب صحيحًا مع مفتاح الدولة، مثل 201001234567" });
      if (b.kind === "custom" && !/^https:\/\/\S+\.\S+/.test(b.url)) issues.push({ path: `${where}.url`, message: "رابط الزر المخصص يجب أن يبدأ بـ https://" });
    });
  }
  if (missing(c.pages.thankYou.title)) issues.push({ path: "pages.thankYou.title", message: "اكتب عنوان صفحة الشكر" });
  if (c.google.reviewUrl && !/^https:\/\//.test(c.google.reviewUrl)) {
    issues.push({ path: "google.reviewUrl", message: "رابط جوجل يجب أن يبدأ بـ https://" });
  }
  return issues;
}

/**
 * After launch the structure is locked (spec §4.2): no added/removed
 * questions or sections, no type, option or language changes. Text, design
 * and weights may still change.
 */
export function structureChanges(before: SurveyContent, after: SurveyContent): string[] {
  const out: string[] = [];
  if (before.language !== after.language) out.push("language");
  const sig = (c: SurveyContent) =>
    c.sections.map((s) => `${s.id}:${s.questions.map((x) => `${x.id}/${x.type}/${(x.options ?? []).map((o) => o.id).join(",")}/${(x.fields ?? []).map((f) => f.id).join(",")}`).join("|")}`).join("#");
  if (sig(before) !== sig(after)) out.push("questions");
  return out;
}

/** Answer value a respondent submitted, per question. */
export const submittedAnswerSchema = z.union([
  z.number(),
  z.string().max(1000),
  z.array(z.string().max(200)).max(30),
  z.record(z.string(), z.string().max(200)),
  z.null(),
]);
export type SubmittedAnswer = z.infer<typeof submittedAnswerSchema>;

export const submitBodySchema = z.object({
  language: z.enum(["ar", "en"]),
  answers: z.record(z.string(), submittedAnswerSchema),
  consent: z.boolean().optional(),
  /** Sale details read from the link (?order=…); not trusted. */
  sale: z.record(z.string(), z.unknown()).optional(),
  /** Token of an invoice created through the POS API; trusted. */
  invoice: z.string().max(64).optional(),
});

/** Returns the first problem with a submission, or null. */
export function checkSubmission(c: SurveyContent, answers: Record<string, SubmittedAnswer>): { questionId: string; message: string } | null {
  for (const qq of allQuestions(c)) {
    const v = answers[qq.id];
    const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
    if (empty) {
      if (!qq.optional) return { questionId: qq.id, message: "هذا السؤال مطلوب" };
      continue;
    }
    if (v === "NA") {
      if (!qq.showNA) return { questionId: qq.id, message: "الإجابة غير صحيحة" };
      continue;
    }
    const bad = { questionId: qq.id, message: "الإجابة غير صحيحة" };
    switch (qq.type) {
      case "RATING":
      case "OPINION_SCALE": {
        const lo = qq.type === "OPINION_SCALE" && qq.startAtZero ? 0 : 1;
        if (typeof v !== "number" || !Number.isInteger(v) || v < lo || v > (qq.max ?? (qq.type === "RATING" ? 5 : 10))) return bad;
        break;
      }
      case "SINGLE_CHOICE":
        if (typeof v !== "string") return bad;
        if (!qq.options?.some((o) => o.id === v) && !(qq.allowOther && v.startsWith("other:"))) return bad;
        break;
      case "MULTIPLE_CHOICE":
        if (!Array.isArray(v) || v.some((x) => !qq.options?.some((o) => o.id === x) && !(qq.allowOther && x.startsWith("other:")))) return bad;
        break;
      case "TEXT":
        if (typeof v !== "string" || v.length > (qq.maxLength ?? 1000)) return bad;
        break;
      case "PERSONAL_DATA": {
        if (typeof v !== "object" || Array.isArray(v)) return bad;
        for (const f of qq.fields ?? []) {
          const fv = (v as Record<string, string>)[f.id]?.trim() ?? "";
          if (!fv && !f.optional) return { questionId: qq.id, message: "أكمل الحقول المطلوبة" };
          if (fv && f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fv)) return { questionId: qq.id, message: "البريد الإلكتروني غير صحيح" };
          if (fv && f.type === "phone" && !/^\+?[0-9\s-]{6,16}$/.test(fv)) return { questionId: qq.id, message: "رقم الجوال غير صحيح" };
        }
        break;
      }
      default:
        break;
    }
  }
  return null;
}

/** Whether a question counts toward the score (for the editor's weight tab). */
export const isScored = (qq: SurveyQuestion) => !UNSCORED_TYPES.has(qq.type) && qq.weight > 0;
