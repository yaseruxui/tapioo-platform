import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";

export interface GoogleSettings {
  replyInstructions: string;
  autoReply: boolean;
  autoReplyMinStars: number;
}
export interface GoogleStatus {
  configured: boolean;
  ai: boolean;
  connected: boolean;
  owner: boolean;
  permissions: string[];
  locations: {
    id: string;
    name: string;
    title: string;
    address: string | null;
    lastSyncAt: string | null;
  }[];
  unreplied: number;
  lastError: string | null;
  settings: GoogleSettings | null;
}
export interface GoogleReviewRow {
  id: string;
  locationId: string;
  location: string;
  reviewer: string | null;
  stars: number;
  comment: string | null;
  createdAt: string;
  reply: string | null;
  repliedAt: string | null;
  autoReplied: boolean;
  draft: string | null;
}
export type ReviewFilter = "all" | "unreplied" | "low" | "auto";

export const googleStatusQuery = queryOptions({
  queryKey: ["google", "status"],
  queryFn: () => api<GoogleStatus>("/google/status"),
});

export const googleReviewsQuery = (
  filter: ReviewFilter,
  location: string | undefined,
  page: number,
) =>
  queryOptions({
    queryKey: ["google", "reviews", filter, location ?? "", page],
    queryFn: () =>
      api<{
        page: number;
        pageSize: number;
        total: number;
        stats: { total: number; average: number | null; unreplied: number };
        reviews: GoogleReviewRow[];
      }>(
        `/google/reviews?${new URLSearchParams({ filter, page: String(page), ...(location ? { location } : {}) })}`,
      ),
    placeholderData: (prev) => prev,
  });

export const availableLocationsQuery = queryOptions({
  queryKey: ["google", "available"],
  queryFn: () =>
    api<{
      locations: { name: string; title: string; address: string | null }[];
    }>("/google/available-locations").then((r) => r.locations),
  staleTime: 60_000,
});

function useInv() {
  const qc = useQueryClient();
  return () => void qc.invalidateQueries({ queryKey: ["google"] });
}

export const useGoogleConnect = () =>
  useMutation({
    mutationFn: () =>
      api<{ url: string }>("/google/connect", {
        method: "POST",
        body: {},
      }).then((r) => r.url),
  });

export function useGoogleDisconnect() {
  const inv = useInv();
  return useMutation({
    mutationFn: () => api<void>("/google/connection", { method: "DELETE" }),
    onSuccess: inv,
  });
}
export function useSaveLocations() {
  const inv = useInv();
  return useMutation({
    mutationFn: (names: string[]) =>
      api("/google/locations", { method: "PUT", body: { names } }),
    onSuccess: inv,
  });
}
export function useGoogleSync() {
  const inv = useInv();
  return useMutation({
    mutationFn: () =>
      api<{ reviews: number; error: string | null }>("/google/sync", {
        method: "POST",
        body: {},
      }),
    onSuccess: inv,
  });
}
export function useGoogleSettings() {
  const inv = useInv();
  return useMutation({
    mutationFn: (body: Partial<GoogleSettings>) =>
      api<GoogleSettings>("/google/settings", { method: "PUT", body }),
    onSuccess: inv,
  });
}
export const useDraftReply = () =>
  useMutation({
    mutationFn: (id: string) =>
      api<{ draft: string }>(`/google/reviews/${id}/draft`, {
        method: "POST",
        body: {},
      }).then((r) => r.draft),
  });

export function usePublishReply() {
  const inv = useInv();
  return useMutation({
    mutationFn: ({ id, reply }: { id: string; reply: string }) =>
      api(`/google/reviews/${id}/reply`, { method: "PUT", body: { reply } }),
    onSuccess: inv,
  });
}
export function useDeleteReply() {
  const inv = useInv();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/google/reviews/${id}/reply`, { method: "DELETE" }),
    onSuccess: inv,
  });
}
