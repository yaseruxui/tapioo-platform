import { z } from "zod";

/** The 7 question types from the spec (§4.3). */
export const QUESTION_TYPES = [
  "TEXT",
  "SINGLE_CHOICE",
  "MULTIPLE_CHOICE",
  "RATING",
  "OPINION_SCALE",
  "PERSONAL_DATA",
  "MEDIA_UPLOAD",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

/** Types that never count toward the weighted score. */
export const UNSCORED_TYPES: ReadonlySet<QuestionType> = new Set([
  "TEXT",
  "PERSONAL_DATA",
  "MEDIA_UPLOAD",
]);

export const optionSchema = z.object({
  id: z.string().min(1),
  label: z.string(),
  /** Share of the question's weight this option earns, 0–100. */
  scorePercent: z.number().min(0).max(100).default(0),
});
export type Option = z.infer<typeof optionSchema>;

export const questionSchema = z.object({
  id: z.string().min(1),
  type: z.enum(QUESTION_TYPES),
  /**
   * Classification questions (branch, department, "which visit?") describe
   * the respondent rather than rate the experience. They must default to
   * weight 0 — Mojarib bug #1 gave them weight 10 with 0% options, capping
   * every survey at 3.33/5.
   */
  isClassification: z.boolean().default(false),
  weight: z.number().min(0).max(100),
  /** RATING: number of symbols (usually 5). OPINION_SCALE: scale end (e.g. 10). */
  max: z.number().int().min(1).max(10).optional(),
  /** OPINION_SCALE may start at 0 (0–10 for NPS). */
  startAtZero: z.boolean().optional(),
  options: z.array(optionSchema).optional(),
});
export type Question = z.infer<typeof questionSchema>;

/**
 * Weight a newly created question gets. Unscored types and classification
 * questions start at 0; everything else starts at 10.
 */
export function defaultWeight(type: QuestionType, isClassification = false): number {
  if (UNSCORED_TYPES.has(type) || isClassification) return 0;
  return 10;
}
