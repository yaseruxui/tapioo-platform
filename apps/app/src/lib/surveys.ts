import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { SurveyContent, SurveyStatus, SurveyType } from "@tapioo/shared";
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
}

export interface ResultRow {
  id: string;
  pubId: string;
  score: number | null;
  language: string;
  source: string;
  submittedAt: string;
  viewed: boolean;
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
