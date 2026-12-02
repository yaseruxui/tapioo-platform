import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { StandBody, StandType } from "@tapioo/shared";
import { api } from "./api";

export interface Stand {
  id: string;
  pubId: string;
  code: string;
  name: string;
  type: StandType;
  destinationType: "survey" | "url";
  surveyId: string | null;
  surveyName: string | null;
  destinationUrl: string | null;
  location: string | null;
  holderId: string | null;
  holderName: string | null;
  active: boolean;
  assignedAt: string;
  reads: number;
  reads30: number;
  lastReadAt: string | null;
}

export interface StandAnalytics {
  total: number;
  activeStands: number;
  standsCount: number;
  avgPerDay: number;
  top: { id: string; name: string; reads: number } | null;
  timeline: { date: string; count: number }[];
  ranking: { id: string; name: string; code: string; type: StandType; active: boolean; location: string | null; reads: number }[];
  channels: Partial<Record<"nfc" | "qr" | "link", number>>;
}

/** The link printed on a stand. NFC tags get ?c=nfc and QR codes ?c=qr, so reads show their channel. */
export const standUrl = (code: string, channel?: "nfc" | "qr") => `${window.location.origin}/t/${code}${channel ? `?c=${channel}` : ""}`;

export const standsQuery = queryOptions({ queryKey: ["stands"], queryFn: () => api<{ stands: Stand[] }>("/stands").then((r) => r.stands) });
export const standAnalyticsQuery = (range: { from: string; to: string }) =>
  queryOptions({
    queryKey: ["stands", "analytics", range],
    queryFn: () => api<StandAnalytics>(`/stands-analytics?from=${encodeURIComponent(range.from)}&to=${encodeURIComponent(range.to)}`),
  });

export function useSaveStand() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: StandBody }) => api<{ stand: Stand }>(id ? `/stands/${id}` : "/stands", { method: id ? "PUT" : "POST", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["stands"] }),
  });
}
export function useToggleStand() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api<{ active: boolean }>(`/stands/${id}/status`, { method: "PATCH", body: { active } }),
    onMutate: ({ id, active }) => qc.setQueryData(standsQuery.queryKey, (old) => old?.map((s) => (s.id === id ? { ...s, active } : s))),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["stands"] }),
  });
}
export function useDeleteStand() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/stands/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["stands"] }),
  });
}
