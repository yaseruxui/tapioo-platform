import type { Question } from "./questions.js";
import { UNSCORED_TYPES } from "./questions.js";

/**
 * An answer as stored for scoring.
 * - RATING / OPINION_SCALE: number
 * - SINGLE_CHOICE: option id
 * - MULTIPLE_CHOICE: option ids
 * - "NA": respondent picked "not applicable"
 * - undefined / null: skipped (optional question)
 */
export type AnswerValue = number | string | string[] | "NA" | null | undefined;

export interface QuestionScore {
  questionId: string;
  weight: number;
  /** Fraction of the weight earned, 0–1. */
  fraction: number;
  earned: number;
}

export interface SurveyScore {
  /** 0–5, rounded to 2 decimals. null when nothing scorable was answered. */
  score: number | null;
  earned: number;
  totalWeight: number;
  breakdown: QuestionScore[];
}

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Fraction (0–1) of a question's weight earned by an answer, or null when
 * the question does not take part in scoring for this response.
 */
export function answerFraction(q: Question, value: AnswerValue): number | null {
  if (UNSCORED_TYPES.has(q.type) || q.weight <= 0) return null;
  if (value === undefined || value === null || value === "NA") return null;

  switch (q.type) {
    case "RATING": {
      // Each symbol = 1/max of the weight (20% each for 5 stars).
      const max = q.max ?? 5;
      if (typeof value !== "number") return null;
      return clamp01(value / max);
    }
    case "OPINION_SCALE": {
      // (100% ÷ top value) × chosen value.
      const max = q.max ?? 10;
      if (typeof value !== "number") return null;
      return clamp01(value / max);
    }
    case "SINGLE_CHOICE": {
      if (typeof value !== "string") return null;
      const opt = q.options?.find((o) => o.id === value);
      // "Other" free answer or unknown id earns nothing but still counts.
      return clamp01((opt?.scorePercent ?? 0) / 100);
    }
    case "MULTIPLE_CHOICE": {
      if (!Array.isArray(value)) return null;
      const ids = new Set(value);
      const sum = (q.options ?? [])
        .filter((o) => ids.has(o.id))
        .reduce((acc, o) => acc + o.scorePercent, 0);
      return clamp01(sum / 100); // capped at 100%
    }
    default:
      return null;
  }
}

/**
 * Survey score = (earned points ÷ total weights of answered scorable
 * questions) × 5.
 *
 * Skipped optional questions and "N/A" answers are left out of the
 * denominator, so a respondent is not penalised for a question that did
 * not apply to them.
 */
export function scoreResponse(
  questions: readonly Question[],
  answers: Readonly<Record<string, AnswerValue>>,
): SurveyScore {
  const breakdown: QuestionScore[] = [];
  for (const q of questions) {
    const fraction = answerFraction(q, answers[q.id]);
    if (fraction === null) continue;
    breakdown.push({ questionId: q.id, weight: q.weight, fraction, earned: fraction * q.weight });
  }
  const totalWeight = breakdown.reduce((a, b) => a + b.weight, 0);
  const earned = breakdown.reduce((a, b) => a + b.earned, 0);
  const score = totalWeight > 0 ? Math.round((earned / totalWeight) * 5 * 100) / 100 : null;
  return { score, earned, totalWeight, breakdown };
}

/**
 * Best score a survey can reach with its current weights. Anything below
 * 5 means some scored question can never earn its full weight — the editor
 * should warn (this is how Mojarib bug #1 would have been caught).
 */
export function maxAchievableScore(questions: readonly Question[]): number | null {
  let total = 0;
  let best = 0;
  for (const q of questions) {
    if (UNSCORED_TYPES.has(q.type) || q.weight <= 0) continue;
    total += q.weight;
    let frac = 1;
    if (q.type === "SINGLE_CHOICE") {
      frac = Math.max(0, ...(q.options ?? []).map((o) => o.scorePercent)) / 100;
    } else if (q.type === "MULTIPLE_CHOICE") {
      frac = Math.min(100, (q.options ?? []).reduce((a, o) => a + o.scorePercent, 0)) / 100;
    }
    best += frac * q.weight;
  }
  return total > 0 ? Math.round((best / total) * 5 * 100) / 100 : null;
}

/**
 * Star bucket (1–5) for filtering results by rating. Every score maps to a
 * bucket — Mojarib bug #6 dropped results scoring below 1.
 */
export function scoreToStars(score: number): 1 | 2 | 3 | 4 | 5 {
  const r = Math.round(score);
  return Math.min(5, Math.max(1, r)) as 1 | 2 | 3 | 4 | 5;
}
