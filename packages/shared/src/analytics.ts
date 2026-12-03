import { computeNps, isNpsScale, type NpsResult } from "./nps.js";
import { scoreToStars } from "./scoring.js";
import { allQuestions, type LocalText, type SurveyContent, type SurveyQuestion } from "./survey.js";

/** One stored result, as analytics needs it. */
export interface AnalyticsRow {
  id: string;
  score: number | null;
  submittedAt: Date | string;
  answers: Record<string, unknown>;
}

/** Keep results whose answer to a question is one of the given values (any of them). */
export interface AnswerFilter {
  questionId: string;
  values: (string | number)[];
}

const asList = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);

/** True when a value picked from a choice question matches, including "other:<text>" answers. */
function sameAnswer(answer: unknown, wanted: string | number): boolean {
  if (typeof answer === "number" || typeof wanted === "number") return Number(answer) === Number(wanted) && answer !== "" && answer !== null;
  if (wanted === "other") return typeof answer === "string" && answer.startsWith("other:");
  return answer === wanted;
}

/**
 * Mojarib bug #5: answer filters always returned 0. Every filter must match
 * (AND between questions), any value within one filter matches (OR).
 */
export function matchesAnswerFilters(row: Pick<AnalyticsRow, "answers">, filters: readonly AnswerFilter[]): boolean {
  return filters.every((f) => f.values.length === 0 || asList(row.answers[f.questionId]).some((a) => f.values.some((w) => sameAnswer(a, w))));
}

/** Star buckets the rating filter keeps (1–5). Unscored results only pass when no stars are chosen. */
export function matchesStars(score: number | null, stars: readonly number[]): boolean {
  if (stars.length === 0) return true;
  return score !== null && stars.includes(scoreToStars(score));
}

// ---------- words ----------

const AR_STOP = new Set(
  "في من على عن إلى الى مع و او أو ثم ان أن إن كان كانت يكون هذا هذه ذلك تلك هو هي هم انا أنا نحن انت أنت لا لم لن ما ماذا كل بعض جدا جدًا جداً عند قد كما لكن بس شي شيء الي اللي التي الذي الذين فيه فيها به بها له لها لهم منه منها عليه عليها يا ايضا أيضا أيضًا اكثر أكثر كتير كثير مره مرة غير وال حتى اذا إذا لو"
    .split(/\s+/)
    .map((w) => normalizeWord(w)),
);
const EN_STOP = new Set(
  "a an the and or but if of to in on at by for with from is are was were be been it its this that these those i me my we our you your he she they them their there here very so too not no yes do does did have has had just really also as than then".split(" "),
);

/** Lowercase, drop Arabic diacritics and tatweel, unify alef/ya/ta marbuta forms. */
export function normalizeWord(w: string): string {
  return w
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, "")
    .replace(/[إأآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه");
}

/** Words in a free-text answer, without stop words, numbers or very short tokens. */
export function tokenize(text: string): string[] {
  return text
    .split(/[^\p{L}\p{M}]+/u)
    .map(normalizeWord)
    .filter((w) => w.length >= 2 && !AR_STOP.has(w) && !EN_STOP.has(w))
    // Drop the article and its common joined prefixes: الخدمه / والخدمه / بالخدمه → خدمه.
    .map((w) => w.replace(/^(?:[وفبك]?ال|لل)(?=\p{L}{3})/u, ""))
    .filter((w) => w.length >= 2 && !AR_STOP.has(w));
}

export interface WordCount {
  word: string;
  count: number;
}

export function wordCounts(texts: readonly string[], limit = 60): WordCount[] {
  const m = new Map<string, number>();
  for (const t of texts) for (const w of new Set(tokenize(t))) m.set(w, (m.get(w) ?? 0) + 1);
  return [...m.entries()]
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, limit);
}

/** Does a free-text answer contain this (normalized) word? Used when a word in the cloud is clicked. */
export const textHasWord = (text: string, word: string) => tokenize(text).includes(word);

// ---------- per-question cards ----------

interface BaseCard {
  id: string;
  type: SurveyQuestion["type"];
  text: LocalText;
  answered: number;
  notApplicable: number;
}
export type QuestionCard =
  | (BaseCard & { kind: "scale"; min: number; max: number; avg: number | null; distribution: { value: number; count: number }[]; nps: NpsResult | null })
  | (BaseCard & { kind: "choice"; multi: boolean; options: { id: string; label: LocalText; count: number }[]; other: number })
  | (BaseCard & { kind: "text"; words: WordCount[] })
  | (BaseCard & { kind: "count" });

const isAnswered = (v: unknown) =>
  v !== undefined && v !== null && v !== "" && v !== "NA" && !(Array.isArray(v) && v.length === 0) && !(typeof v === "object" && !Array.isArray(v) && !Object.values(v as object).some((x) => String(x).trim()));

export function questionCard(q: SurveyQuestion, rows: readonly AnalyticsRow[]): QuestionCard {
  const values = rows.map((r) => r.answers[q.id]);
  const base: BaseCard = {
    id: q.id,
    type: q.type,
    text: q.text,
    answered: values.filter(isAnswered).length,
    notApplicable: values.filter((v) => v === "NA").length,
  };
  if (q.type === "RATING" || q.type === "OPINION_SCALE") {
    const min = q.type === "OPINION_SCALE" && q.startAtZero ? 0 : 1;
    const max = q.max ?? (q.type === "RATING" ? 5 : 10);
    const nums = values.filter((v): v is number => typeof v === "number" && v >= min && v <= max);
    const distribution = Array.from({ length: max - min + 1 }, (_, i) => ({ value: min + i, count: nums.filter((n) => n === min + i).length }));
    const avg = nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100 : null;
    return { ...base, kind: "scale", min, max, avg, distribution, nps: isNpsScale(q) ? computeNps(nums) : null };
  }
  if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
    const picked = values.flatMap(asList);
    return {
      ...base,
      kind: "choice",
      multi: q.type === "MULTIPLE_CHOICE",
      options: (q.options ?? []).map((o) => ({ id: o.id, label: o.label, count: picked.filter((p) => p === o.id).length })),
      other: picked.filter((p) => typeof p === "string" && p.startsWith("other:")).length,
    };
  }
  if (q.type === "TEXT") {
    return { ...base, kind: "text", words: wordCounts(values.filter((v): v is string => typeof v === "string" && v.trim() !== "")) };
  }
  // Personal data and uploads: counts only, never the values.
  return { ...base, kind: "count" };
}

// ---------- overview ----------

/** "YYYY-MM-DD" of an instant in a time zone. */
export function dayKey(at: Date | string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(at));
}

export interface Overview {
  total: number;
  avgScore: number | null;
  starDistribution: { stars: 1 | 2 | 3 | 4 | 5; count: number }[];
  /** One point per day in the organization's time zone, oldest first, including empty days. */
  timeline: { date: string; count: number; avgScore: number | null }[];
}

const avgOf = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null);

export function overview(rows: readonly AnalyticsRow[], opts: { timeZone: string; from: Date; to: Date }): Overview {
  const scores = rows.map((r) => r.score).filter((s): s is number => s !== null);
  const starDistribution = ([1, 2, 3, 4, 5] as const).map((stars) => ({ stars, count: scores.filter((s) => scoreToStars(s) === stars).length }));
  const byDay = new Map<string, number[]>();
  const counts = new Map<string, number>();
  for (const r of rows) {
    const k = dayKey(r.submittedAt, opts.timeZone);
    counts.set(k, (counts.get(k) ?? 0) + 1);
    if (r.score !== null) byDay.set(k, [...(byDay.get(k) ?? []), r.score]);
  }
  const timeline: Overview["timeline"] = [];
  const last = dayKey(opts.to, opts.timeZone);
  // Walk day by day at noon UTC so DST never skips or repeats a day.
  let cursor = new Date(`${dayKey(opts.from, opts.timeZone)}T12:00:00Z`);
  for (let i = 0; i < 400; i++) {
    const k = cursor.toISOString().slice(0, 10);
    timeline.push({ date: k, count: counts.get(k) ?? 0, avgScore: avgOf(byDay.get(k) ?? []) });
    if (k >= last) break;
    cursor = new Date(cursor.getTime() + 86_400_000);
  }
  return { total: rows.length, avgScore: avgOf(scores), starDistribution, timeline };
}

/** All analytics for one survey and one filtered set of results. */
export function surveyAnalytics(content: SurveyContent, rows: readonly AnalyticsRow[], opts: { timeZone: string; from: Date; to: Date }) {
  return {
    overview: overview(rows, opts),
    questions: allQuestions(content).map((q) => questionCard(q, rows)),
  };
}
