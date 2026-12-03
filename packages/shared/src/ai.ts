import { z } from "zod";
import type { SurveyContent } from "./survey.js";

type Lang = "ar" | "en";

/** Character limits of each translatable text, matching surveyContentSchema. */
function maxFor(path: string): number {
  if (path === "title") return 150;
  if (/^sections\.\d+\.title$/.test(path)) return 120;
  if (/\.options\.\d+\.label$/.test(path)) return 200;
  if (/\.fields\.\d+\.label$/.test(path)) return 100;
  if (/\.(minLabel|maxLabel)$/.test(path)) return 60;
  if (/\.consent$/.test(path)) return 300;
  if (/\.questions\.\d+\.text$/.test(path)) return 500;
  if (path === "pages.instruction.text") return 1000;
  if (path === "pages.thankYou.title") return 120;
  if (path === "pages.thankYou.message") return 500;
  if (path === "pages.thankYou.buttonLabel") return 40;
  return 200;
}

const isLocal = (v: unknown): v is { ar: string; en: string } =>
  !!v && typeof v === "object" && !Array.isArray(v) && typeof (v as Record<string, unknown>).ar === "string" && typeof (v as Record<string, unknown>).en === "string" && Object.keys(v).length === 2;

function walk(v: unknown, path: string, visit: (path: string, t: { ar: string; en: string }) => void) {
  if (isLocal(v)) return visit(path, v);
  if (Array.isArray(v)) v.forEach((x, i) => walk(x, path ? `${path}.${i}` : String(i), visit));
  else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, path ? `${path}.${k}` : k, visit);
}

export interface TranslationItem {
  key: string;
  text: string;
  max: number;
}

/** Texts written in `from` whose `to` side is still empty. Filled-in translations are never overwritten. */
export function missingTranslations(content: SurveyContent, from: Lang, to: Lang): TranslationItem[] {
  const out: TranslationItem[] = [];
  walk(content, "", (key, t) => {
    if (t[from].trim() && !t[to].trim()) out.push({ key, text: t[from], max: maxFor(key) });
  });
  return out;
}

/** Returns a copy with the translations written into the `to` side of still-empty texts. */
export function applyTranslations(content: SurveyContent, to: Lang, translations: Record<string, string>): SurveyContent {
  const copy = structuredClone(content);
  walk(copy, "", (key, t) => {
    const v = translations[key]?.trim();
    if (v && !t[to].trim()) t[to] = v.slice(0, maxFor(key));
  });
  return copy;
}

export const translationResultSchema = z.object({
  items: z.array(z.object({ key: z.string(), text: z.string() })),
});

/** What the AI report returns. Quotes are short and come from the comments themselves. */
export const aiReportSchema = z.object({
  summary: z.string(),
  strengths: z.array(z.string()),
  issues: z.array(z.string()),
  topics: z.array(
    z.object({
      name: z.string(),
      sentiment: z.enum(["positive", "mixed", "negative"]),
      mentions: z.number().int(),
      quote: z.string(),
    }),
  ),
  actions: z.array(z.string()),
});
export type AiReport = z.infer<typeof aiReportSchema>;

export const aiReportBodySchema = z.object({
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
  language: z.enum(["ar", "en"]).default("ar"),
});

export const replySuggestionSchema = z.object({ reply: z.string() });
