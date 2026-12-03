import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { SaleRef, SurveyContent, SurveyStatus, SurveyType } from "@tapioo/shared";
import { api } from "./api";

export interface SurveySummary {
  id: string;
  pubId: string;
  type: SurveyType;
  status: SurveyStatus;
  name: string;
  pinned: boolean;
  endDate: string | null;
  maxResults: number | null;
  launchedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  results: number;
  avgScore: number | null;
}

export interface SurveyDetail extends Omit<SurveySummary, "results" | "avgScore"> {
  content: SurveyContent;
  shareCode: string | null;
  /** Survey permissions the current user has here (owners: all). */
  permissions: string[];
}

export interface ResultRow {
  id: string;
  pubId: string;
  score: number | null;
  language: string;
  source: string;
  submittedAt: string;
  viewed: boolean;
  sale?: SaleRef | null;
  answers: Record<string, unknown>;
}

export const surveysQuery = queryOptions({
  queryKey: ["surveys"],
  queryFn: () =>
    api<{ surveys: SurveySummary[]; stats: { responsesThisMonth: number; avgScoreThisMonth: number | null } }>("/surveys"),
});

export const surveyQuery = (id: string) =>
  queryOptions({ queryKey: ["survey", id], queryFn: () => api<SurveyDetail>(`/surveys/${id}`), staleTime: 0 });

export const surveyResultsQuery = (id: string) =>
  queryOptions({
    queryKey: ["survey", id, "results"],
    queryFn: () => api<{ total: number; avgScore: number | null; results: ResultRow[] }>(`/surveys/${id}/results`),
  });

function useInvalidate() {
  const qc = useQueryClient();
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ["surveys"] });
    void qc.invalidateQueries({ queryKey: ["activity"] });
    if (id) void qc.invalidateQueries({ queryKey: ["survey", id] });
  };
}

export function useCreateSurvey() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (body: { type: SurveyType; name: string }) => api<SurveyDetail>("/surveys", { body }),
    onSuccess: () => inv(),
  });
}

export function useSaveSurvey(id: string) {
  const qc = useQueryClient();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (body: { name: string; content: SurveyContent; endDate: string | null; maxResults: number | null }) =>
      api<SurveyDetail>(`/surveys/${id}`, { method: "PUT", body }),
    onSuccess: (s) => {
      qc.setQueryData(["survey", id], (old: SurveyDetail | undefined) => ({ ...s, shareCode: old?.shareCode ?? null }));
      inv();
    },
  });
}

export function useSurveyAction(id: string, action: "launch" | "complete" | "duplicate") {
  const qc = useQueryClient();
  const inv = useInvalidate();
  return useMutation({
    mutationFn: () => api<SurveyDetail>(`/surveys/${id}/${action}`, { method: "POST", body: {} }),
    onSuccess: (s) => {
      if (action !== "duplicate") qc.setQueryData(["survey", id], (old: SurveyDetail | undefined) => ({ ...old, ...s }));
      inv(id);
    },
  });
}

export function useDeleteSurvey() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/surveys/${id}`, { method: "DELETE" }),
    onSuccess: () => inv(),
  });
}

export function usePinSurvey() {
  const inv = useInvalidate();
  return useMutation({
    mutationFn: (id: string) => api<{ pinned: boolean }>(`/surveys/${id}/pin`, { method: "PATCH", body: {} }),
    onSuccess: () => inv(),
  });
}

/** Public link respondents open. */
export const shareUrl = (code: string, source?: string) =>
  `${window.location.origin}/s/${code}${source ? `?source=${source}` : ""}`;

export interface ResultFilters {
  from?: string;
  to?: string;
  stars?: number[];
  q?: string;
  viewed?: "yes" | "no";
  filters?: { questionId: string; values: (string | number)[] }[];
}

/** Query string for the results and analytics endpoints. */
export function filterParams(f: ResultFilters, extra: Record<string, string | number | undefined> = {}) {
  const p = new URLSearchParams();
  if (f.from) p.set("from", f.from);
  if (f.to) p.set("to", f.to);
  if (f.stars?.length) p.set("stars", f.stars.join(","));
  if (f.q?.trim()) p.set("q", f.q.trim());
  if (f.viewed) p.set("viewed", f.viewed);
  if (f.filters?.length) p.set("filters", JSON.stringify(f.filters));
  for (const [k, v] of Object.entries(extra)) if (v !== undefined) p.set(k, String(v));
  return p.toString();
}

export interface ResultsPage {
  total: number;
  unviewed: number;
  avgScore: number | null;
  page: number;
  pageSize: number;
  revealPersonal: boolean;
  results: ResultRow[];
}

export const resultsPageQuery = (id: string, f: ResultFilters, page: number) =>
  queryOptions({
    queryKey: ["survey", id, "results", f, page],
    queryFn: () => api<ResultsPage>(`/surveys/${id}/results?${filterParams(f, { page, pageSize: 20 })}`),
    placeholderData: (prev) => prev,
  });

export const exportUrl = (id: string, f: ResultFilters) => `/api/surveys/${id}/results/export?${filterParams(f)}`;

export function useMarkViewed(id: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ rid, viewed }: { rid: string; viewed: boolean }) => api(`/surveys/${id}/results/${rid}/view`, { method: "PATCH", body: { viewed } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["survey", id, "results"] }),
  });
}

export interface NpsResult {
  nps: number | null;
  promoters: number;
  passives: number;
  detractors: number;
  total: number;
}
type LocalText = { ar: string; en: string };
interface CardBase {
  id: string;
  type: string;
  text: LocalText;
  answered: number;
  notApplicable: number;
}
export type QuestionCard =
  | (CardBase & { kind: "scale"; min: number; max: number; avg: number | null; distribution: { value: number; count: number }[]; nps: NpsResult | null })
  | (CardBase & { kind: "choice"; multi: boolean; options: { id: string; label: LocalText; count: number }[]; other: number })
  | (CardBase & { kind: "text"; words: { word: string; count: number }[] })
  | (CardBase & { kind: "count" });

export interface Analytics {
  from: string;
  to: string;
  overview: {
    total: number;
    avgScore: number | null;
    starDistribution: { stars: number; count: number }[];
    timeline: { date: string; count: number; avgScore: number | null }[];
  };
  previous: { total: number; avgScore: number | null };
  questions: QuestionCard[];
  latest: { id: string; pubId: string; score: number | null; submittedAt: string; source: string }[];
}

export const analyticsQuery = (id: string, f: ResultFilters) =>
  queryOptions({
    queryKey: ["survey", id, "analytics", f],
    queryFn: () => api<Analytics>(`/surveys/${id}/analytics?${filterParams(f)}`),
    placeholderData: (prev) => prev,
  });

export const wordResultsQuery = (id: string, qid: string, word: string, f: ResultFilters) =>
  queryOptions({
    queryKey: ["survey", id, "words", qid, word, f],
    queryFn: () =>
      api<{ total: number; results: { id: string; pubId: string; score: number | null; submittedAt: string; text: string }[] }>(
        `/surveys/${id}/analytics/words/${qid}?${filterParams(f, { word })}`,
      ),
  });

/** Midnight at the start of a calendar day ("YYYY-MM-DD") in a time zone, as an ISO instant. */
export function zonedDayStart(day: string, timeZone: string, endOfDay = false): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(guess))
      .map((p) => [p.type, p.value]),
  );
  const asIfUtc = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!);
  const offset = asIfUtc - Math.floor(guess / 1000) * 1000;
  return new Date(guess - offset).toISOString();
}

/** Today's date ("YYYY-MM-DD") in a time zone. */
export const todayIn = (timeZone: string, daysAgo = 0) =>
  new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - daysAgo * 86_400_000));
