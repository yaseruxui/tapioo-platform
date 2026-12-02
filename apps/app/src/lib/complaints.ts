import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ComplaintStatus, SurveyContent } from "@tapioo/shared";
import { api } from "./api";

export interface Member {
  id: string;
  name: string;
}
export interface ComplaintCard {
  id: string;
  pubId: string;
  status: ComplaintStatus;
  surveyId: string;
  survey: string;
  resultId: string;
  resultPubId: string;
  score: number | null;
  submittedAt: string;
  assignee: Member | null;
  auto: boolean;
  comments: number;
  createdAt: string;
  updatedAt: string;
}
export interface ComplaintDetail {
  id: string;
  pubId: string;
  status: ComplaintStatus;
  surveyId: string;
  survey: string;
  content: SurveyContent;
  result: { id: string; pubId: string; score: number | null; submittedAt: string; source: string; answers: Record<string, unknown> };
  assignee: Member | null;
  auto: boolean;
  createdAt: string;
  members: Member[];
  comments: { id: string; body: string; mentions: string[]; createdAt: string; editedAt: string | null; user: Member | null; mine: boolean }[];
  events: { id: string; type: string; from: string | null; to: string | null; createdAt: string; user: Member | null }[];
}

export const complaintsQuery = (surveyId?: string) =>
  queryOptions({
    queryKey: ["complaints", surveyId ?? "all"],
    queryFn: () => api<{ complaints: ComplaintCard[]; members: Member[] }>(`/complaints${surveyId ? `?surveyId=${surveyId}` : ""}`),
  });
export const complaintQuery = (id: string) => queryOptions({ queryKey: ["complaint", id], queryFn: () => api<ComplaintDetail>(`/complaints/${id}`) });
export const complaintByResultQuery = (rid: string) =>
  queryOptions({
    queryKey: ["complaint-by-result", rid],
    queryFn: () => api<{ complaint: { id: string; pubId: string; status: ComplaintStatus } | null }>(`/complaints/by-result/${rid}`),
  });

function useRefresh() {
  const qc = useQueryClient();
  return (id?: string) => {
    void qc.invalidateQueries({ queryKey: ["complaints"] });
    void qc.invalidateQueries({ queryKey: ["notifications"] });
    if (id) void qc.invalidateQueries({ queryKey: ["complaint", id] });
  };
}

export function useMoveComplaint() {
  const qc = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: ({ id, to }: { id: string; to: ComplaintStatus }) => api<{ status: ComplaintStatus }>(`/complaints/${id}/transition`, { method: "PATCH", body: { to } }),
    // Move the card right away; the server answer confirms it.
    onMutate: ({ id, to }) => {
      qc.setQueriesData<{ complaints: ComplaintCard[]; members: Member[] }>({ queryKey: ["complaints"] }, (old) =>
        old ? { ...old, complaints: old.complaints.map((c) => (c.id === id ? { ...c, status: to } : c)) } : old,
      );
    },
    onSettled: (_d, _e, v) => refresh(v.id),
  });
}
export function useAssignComplaint(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (userId: string | null) => api(`/complaints/${id}/assign`, { method: "PATCH", body: { userId } }),
    onSuccess: () => refresh(id),
  });
}
export function useCommentComplaint(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (body: { body: string; mentions: string[] }) => api(`/complaints/${id}/comments`, { body }),
    onSuccess: () => refresh(id),
  });
}
export function useDeleteComment(id: string) {
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (cid: string) => api(`/complaints/${id}/comments/${cid}`, { method: "DELETE" }),
    onSuccess: () => refresh(id),
  });
}
export function useOpenComplaint() {
  const qc = useQueryClient();
  const refresh = useRefresh();
  return useMutation({
    mutationFn: (rid: string) => api<{ id: string; pubId: string; status: ComplaintStatus }>(`/complaints/by-result/${rid}/open`, { method: "POST", body: {} }),
    onSuccess: (_d, rid) => {
      refresh();
      void qc.invalidateQueries({ queryKey: ["complaint-by-result", rid] });
    },
  });
}

// ---------- notifications ----------
export interface AppNotification {
  id: string;
  type: string;
  payload: Record<string, string | number | null>;
  read: boolean;
  createdAt: string;
}
export const notificationsQuery = (filter: "all" | "unread" | "read") =>
  queryOptions({ queryKey: ["notifications", filter], queryFn: () => api<{ notifications: AppNotification[] }>(`/notifications?filter=${filter}`) });
export const unreadCountQuery = queryOptions({
  queryKey: ["notifications", "count"],
  queryFn: () => api<{ count: number }>("/notifications/unread-count"),
  refetchInterval: 60_000,
});
export function useReadNotification() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string | "all") => (id === "all" ? api("/notifications/mark-all-read", { body: {} }) : api(`/notifications/${id}/read`, { method: "PATCH", body: {} })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["notifications"] }),
  });
}
