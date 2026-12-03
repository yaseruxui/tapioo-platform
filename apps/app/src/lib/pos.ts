import {
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./api";

export interface PosKey {
  id: string;
  name: string;
  prefix: string;
  surveyId: string;
  survey: string;
  lastUsedAt: string | null;
  createdAt: string;
}

export const posKeysQuery = queryOptions({
  queryKey: ["pos", "keys"],
  queryFn: () => api<{ keys: PosKey[] }>("/pos/keys").then((r) => r.keys),
});

export function useCreatePosKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; surveyId: string }) =>
      api<{ id: string; key: string }>("/pos/keys", { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["pos"] }),
  });
}
export function useDeletePosKey() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>(`/pos/keys/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["pos"] }),
  });
}

/** Placeholders the cashier system replaces on each receipt. */
export const RECEIPT_FIELDS = [
  { key: "order", token: "{ORDER}" },
  { key: "cashier", token: "{CASHIER}" },
  { key: "branch", token: "{BRANCH}" },
  { key: "amount", token: "{AMOUNT}" },
] as const;
export type ReceiptField = (typeof RECEIPT_FIELDS)[number]["key"];

export const receiptTemplate = (code: string, fields: ReceiptField[]) =>
  `${window.location.origin}/s/${code}?source=pos${RECEIPT_FIELDS.filter((f) =>
    fields.includes(f.key),
  )
    .map((f) => `&${f.key}=${f.token}`)
    .join("")}`;

export function saleLink(
  code: string,
  source: string,
  sale: { order?: string; amount?: string },
) {
  const q = new URLSearchParams({ source });
  if (sale.order?.trim()) q.set("order", sale.order.trim());
  if (sale.amount?.trim()) q.set("amount", sale.amount.trim());
  return `${window.location.origin}/s/${code}?${q}`;
}
