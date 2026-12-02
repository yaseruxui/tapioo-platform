import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import type { AlertBody, AlertEvent, AlertFrequency } from "@tapioo/shared";
import type { TFunction } from "i18next";
import { api } from "./api";

export interface SmartAlert {
  id: string;
  pubId: string;
  name: string;
  target: "survey" | "complaint";
  event: AlertEvent;
  params: { stars?: number; days?: number };
  frequency: AlertFrequency;
  weekday: number | null;
  scope: string[];
  recipients: string[];
  active: boolean;
  lastRunAt: string | null;
  createdAt: string;
  updatedAt: string;
  sends?: number;
  lastSentAt?: string | null;
}
export interface AlertLog {
  id: string;
  at: string;
  status: "delivered" | "no_recipients";
  recipients: number;
  emailSent: boolean;
  summary: Record<string, string | number | null>;
}

export const alertsQuery = queryOptions({
  queryKey: ["alerts"],
  queryFn: () => api<{ alerts: SmartAlert[] }>("/smart-alerts").then((r) => r.alerts),
});
export const alertQuery = (id: string) =>
  queryOptions({ queryKey: ["alerts", id], queryFn: () => api<{ alert: SmartAlert; logs: AlertLog[] }>(`/smart-alerts/${id}`), staleTime: 0 });

export function useSaveAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id?: string; body: AlertBody }) =>
      api<{ alert: SmartAlert }>(id ? `/smart-alerts/${id}` : "/smart-alerts", { method: id ? "PUT" : "POST", body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["alerts"] }),
  });
}

export function useToggleAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => api<{ active: boolean }>(`/smart-alerts/${id}/status`, { method: "PATCH", body: { active } }),
    onMutate: ({ id, active }) => {
      qc.setQueryData(alertsQuery.queryKey, (old) => old?.map((a) => (a.id === id ? { ...a, active } : a)));
    },
    onSettled: () => void qc.invalidateQueries({ queryKey: ["alerts"] }),
  });
}

export function useDeleteAlert() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/smart-alerts/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["alerts"] }),
  });
}

/** One line describing what fired, for notifications and the send log. */
export function alertMessage(t: TFunction, p: Record<string, unknown>): string {
  const ev = String(p.event ?? "").replace(".", "_");
  const digest = typeof p.count === "number" && p.days === undefined;
  if (ev === "response_none" || ev === "complaint_stale") return t(`alerts.msg.${ev}`, { ...p, count: Number(p.days ?? 0), n: p.count });
  return t(`alerts.msg.${ev}${digest ? "_digest" : ""}`, p);
}
