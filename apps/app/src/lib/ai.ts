import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AiReport, SurveyContent } from "@tapioo/shared";
import { api } from "./api";

export const aiStatusQuery = queryOptions({
  queryKey: ["ai", "status"],
  queryFn: () => api<{ enabled: boolean }>("/ai/status").then((r) => r.enabled),
  staleTime: 5 * 60_000,
});

export interface SavedAiReport {
  id: string;
  surveyId: string;
  createdBy: string | null;
  language: "ar" | "en";
  rangeFrom: string | null;
  rangeTo: string | null;
  responses: number;
  comments: number;
  averageScore: number | null;
  report: AiReport;
  createdAt: string;
}

export const aiReportsQuery = (surveyId: string) =>
  queryOptions({ queryKey: ["surveys", surveyId, "ai-reports"], queryFn: () => api<{ reports: SavedAiReport[] }>(`/surveys/${surveyId}/ai-reports`).then((r) => r.reports) });

export function useRunAiReport(surveyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { from?: string; to?: string; language: "ar" | "en" }) =>
      api<{ report: SavedAiReport }>(`/surveys/${surveyId}/ai-reports`, { method: "POST", body }).then((r) => r.report),
    onSuccess: (r) => qc.setQueryData(aiReportsQuery(surveyId).queryKey, (old) => [r, ...(old ?? [])].slice(0, 10)),
  });
}

export function useTranslateSurvey(surveyId: string) {
  return useMutation({
    mutationFn: (body: { content: SurveyContent; from: "ar" | "en"; to: "ar" | "en" }) =>
      api<{ content: SurveyContent; translated: number }>(`/surveys/${surveyId}/translate`, { method: "POST", body }),
  });
}

export function useSuggestReply(complaintId: string) {
  return useMutation({
    mutationFn: (language: "ar" | "en") => api<{ reply: string }>(`/complaints/${complaintId}/suggest-reply`, { method: "POST", body: { language } }).then((r) => r.reply),
  });
}
