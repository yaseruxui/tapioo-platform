import { keepPreviousData, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";

export interface AdminStats {
  customers: { total: number; new7: number; new30: number; suspended: number };
  users: number;
  surveys: { total: number; live: number };
  responses: { total: number; last30: number };
  orders: { paid: number; toShip: number; revenue: number; revenue30: number };
  stands: { total: number; active: number };
  signups: { day: string; n: number }[];
}

export interface AdminCustomer {
  id: string;
  orgNameAr: string;
  orgNameEn: string | null;
  plan: string;
  city: string | null;
  createdAt: string;
  suspendedAt: string | null;
  ownerEmail: string | null;
  users: number;
  surveys: number;
  responses: number;
}

export interface AdminCustomerDetail {
  customer: {
    id: string;
    orgNameAr: string;
    orgNameEn: string | null;
    sector: string | null;
    city: string | null;
    country: string;
    plan: string;
    createdAt: string;
    suspendedAt: string | null;
    suspendReason: string | null;
  };
  members: { id: string; name: string; email: string; phone: string | null; role: "owner" | "employee"; status: string; createdAt: string }[];
  surveys: { id: string; pubId: string; name: string; status: string; createdAt: string }[];
  orders: { id: string; pubId: string; status: string; total: number; createdAt: string }[];
  stands: { id: string; code: string; name: string; type: string; active: boolean }[];
  responses: { total: number; last: string | null };
}

export type OrderStatus = "awaiting_payment" | "paid" | "failed" | "shipped" | "cancelled";

export interface AdminOrder {
  id: string;
  pubId: string;
  customerId: string;
  customer: string;
  items: { productId: string; color: string; size: string | null; qty: number; unit: number; total: number }[];
  customDesign: boolean;
  googleUrl: string;
  shipping: { name: string; phone: string; city: string; address: string };
  total: number;
  status: OrderStatus;
  paidAt: string | null;
  createdAt: string;
}

export interface AdminStand {
  id: string;
  code: string;
  name: string;
  type: string;
  active: boolean;
  customerId: string;
  customer: string;
  reads: number;
  createdAt: string;
}

export interface AuditEntry {
  id: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  details: Record<string, unknown>;
  at: string;
}

interface Paged {
  total: number;
  page: number;
  pageSize: number;
}

const qs = (p: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(p).filter(([, v]) => v !== undefined && v !== "").map(([k, v]) => [k, String(v)])).toString();

export const adminStatsQuery = queryOptions({
  queryKey: ["admin", "stats"],
  queryFn: () => api<AdminStats>("/admin/stats"),
});

export const adminCustomersQuery = (p: { q?: string; status?: string; page: number }) =>
  queryOptions({
    queryKey: ["admin", "customers", p],
    queryFn: () => api<Paged & { customers: AdminCustomer[] }>(`/admin/customers?${qs(p)}`),
    placeholderData: keepPreviousData,
  });

export const adminCustomerQuery = (id: string) =>
  queryOptions({
    queryKey: ["admin", "customer", id],
    queryFn: () => api<AdminCustomerDetail>(`/admin/customers/${id}`),
  });

export const adminOrdersQuery = (p: { q?: string; status?: string; page: number }) =>
  queryOptions({
    queryKey: ["admin", "orders", p],
    queryFn: () => api<Paged & { orders: AdminOrder[] }>(`/admin/orders?${qs(p)}`),
    placeholderData: keepPreviousData,
  });

export const adminStandsQuery = (p: { q?: string; page: number }) =>
  queryOptions({
    queryKey: ["admin", "stands", p],
    queryFn: () => api<Paged & { stands: AdminStand[] }>(`/admin/stands?${qs(p)}`),
    placeholderData: keepPreviousData,
  });

export const adminAuditQuery = (page: number) =>
  queryOptions({
    queryKey: ["admin", "audit", page],
    queryFn: () => api<{ entries: AuditEntry[]; page: number }>(`/admin/audit?page=${page}`),
    placeholderData: keepPreviousData,
  });

function useAdminMutation<T, R = unknown>(fn: (v: T) => Promise<R>) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: fn, onSuccess: () => void qc.invalidateQueries({ queryKey: ["admin"] }) });
}

export const useSuspend = () =>
  useAdminMutation((v: { id: string; reason: string }) => api(`/admin/customers/${v.id}/suspend`, { body: { reason: v.reason } }));
export const useReactivate = () => useAdminMutation((id: string) => api(`/admin/customers/${id}/reactivate`, { method: "POST" }));
export const useMoveOrder = () =>
  useAdminMutation((v: { id: string; status: "shipped" | "cancelled" }) =>
    api<{ ok: true; emailed: boolean }>(`/admin/orders/${v.id}`, { method: "PATCH", body: { status: v.status } }),
  );
export const useCreateStands = () =>
  useAdminMutation((v: { customerId: string; type: string; name: string; quantity: number }) =>
    api<{ stands: { id: string; code: string; name: string }[] }>("/admin/stands", { body: v }),
  );
export const useUpdateStand = () =>
  useAdminMutation((v: { id: string; customerId?: string; active?: boolean }) =>
    api(`/admin/stands/${v.id}`, { method: "PATCH", body: { customerId: v.customerId, active: v.active } }),
  );
