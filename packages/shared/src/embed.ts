import { z } from "zod";
import { scoreToStars } from "./scoring.js";
import { allQuestions, type SurveyContent } from "./survey.js";

/** Settings of a survey's reviews widget for the business's own website. */
export const embedSettingsSchema = z.object({
  /** The free-text question whose answers are shown. */
  textQuestionId: z.string().min(1, { error: "اختر سؤال الرأي النصي" }).max(40),
  /** Optional personal-data question whose first text field gives a first name. */
  nameQuestionId: z.string().max(40).nullable().default(null),
  /** Only results with at least this many stars. */
  minStars: z.number().int().min(1).max(5).default(4),
  /** Hide answers shorter than this (characters). */
  minLength: z.number().int().min(0).max(300).default(20),
  maxItems: z.number().int().min(1).max(50).default(10),
  showDate: z.boolean().default(true),
  active: z.boolean().default(true),
});
export type EmbedSettings = z.infer<typeof embedSettingsSchema>;

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
// 7+ digits with optional spaces, dashes or a leading + (Arabic-Indic digits too).
const PHONE = /\+?[\d٠-٩](?:[\s-]?[\d٠-٩]){6,}/g;
const URL_RE = /\bhttps?:\/\/\S+/gi;

/** A public widget never shows contact details, even ones a customer typed into a comment (Mojarib bug #2). */
export const redactContacts = (text: string) => text.replace(EMAIL, "•••").replace(URL_RE, "•••").replace(PHONE, "•••");

/** "Sara Ahmed Ali" → "Sara A." — never the full name. */
export function displayName(full: string | null | undefined): string | null {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length || /[\d@]/.test(parts[0]!)) return null;
  const first = parts[0]!.slice(0, 20);
  return parts[1] ? `${first} ${parts[1][0]}.` : first;
}

export interface EmbedItem {
  id: string;
  name: string | null;
  stars: 1 | 2 | 3 | 4 | 5;
  text: string;
  date: string | null;
}

/** Picks what the widget shows, newest first. Only the chosen text, stars, a first name and a date leave the server. */
export function embedItems(
  content: SurveyContent,
  s: EmbedSettings,
  rows: readonly { pubId: string; score: number | null; submittedAt: Date | string; answers: Record<string, unknown> }[],
): EmbedItem[] {
  const qs = allQuestions(content);
  const textQ = qs.find((q) => q.id === s.textQuestionId && q.type === "TEXT");
  if (!textQ) return [];
  const nameQ = s.nameQuestionId ? qs.find((q) => q.id === s.nameQuestionId && q.type === "PERSONAL_DATA") : undefined;
  const nameField = nameQ?.fields?.find((f) => f.type === "text");
  const out: EmbedItem[] = [];
  for (const r of [...rows].sort((a, b) => +new Date(b.submittedAt) - +new Date(a.submittedAt))) {
    if (out.length >= s.maxItems) break;
    if (r.score === null || scoreToStars(r.score) < s.minStars) continue;
    const raw = r.answers[textQ.id];
    if (typeof raw !== "string") continue;
    const text = redactContacts(raw.trim()).slice(0, 600);
    if (text.replace(/•••/g, "").trim().length < Math.max(1, s.minLength)) continue;
    const nameRaw = nameField ? (r.answers[nameQ!.id] as Record<string, unknown> | undefined)?.[nameField.id] : null;
    out.push({
      id: r.pubId,
      name: typeof nameRaw === "string" ? displayName(nameRaw) : null,
      stars: scoreToStars(r.score),
      text,
      date: s.showDate ? new Date(r.submittedAt).toISOString() : null,
    });
  }
  return out;
}
