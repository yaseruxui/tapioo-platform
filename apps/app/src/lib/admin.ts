import type { Entitlements, PlatformSettings } from "@tapioo/shared";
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
  responsesByDay: { day: string; n: number }[];
  revenueByDay: { day: string; n: number }[];
  topAccounts: { id: string; name: string; n: number }[];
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
  overrides: PlanDetail["overrides"];
  entitlements: Entitlements;
  usage: PlanDetail["usage"];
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

// ---------- plans, store, users, system, settings, announcements ----------


export interface PlanDetail {
  overrides: { features: Record<string, boolean>; limits: Record<string, number> };
  entitlements: Entitlements;
  usage: Record<"surveys" | "members" | "stands" | "posKeys", number>;
}

export interface AdminProduct {
  id: string;
  price: number;
  defaultPrice: number;
  active: boolean;
  sizes: readonly string[];
  updatedAt: string | null;
}

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: "owner" | "employee";
  status: string;
  customerId: string;
  customer: string;
  createdAt: string;
  lastSeen: string | null;
}

export interface SystemStatus {
  integrations: Record<"ai" | "email" | "google" | "paymob" | "cron", boolean>;
  database: { ok: boolean; ms: number };
  lastAlertAt: string | null;
  lastGoogleSyncAt: string | null;
  admins: number;
}

export const adminProductsQuery = queryOptions({
  queryKey: ["admin", "products"],
  queryFn: () => api<{ products: AdminProduct[] }>("/admin/store/products").then((r) => r.products),
});
export const adminUsersQuery = (p: { q?: string; page: number }) =>
  queryOptions({
    queryKey: ["admin", "users", p],
    queryFn: () => api<Paged & { users: AdminUser[] }>(`/admin/users?${qs(p)}`),
    placeholderData: keepPreviousData,
  });
export const adminSystemQuery = queryOptions({ queryKey: ["admin", "system"], queryFn: () => api<SystemStatus>("/admin/system") });
export const adminSettingsQuery = queryOptions({ queryKey: ["admin", "settings"], queryFn: () => api<PlatformSettings>("/admin/settings") });

export const useSavePlan = () =>
  useAdminMutation((v: { id: string; plan: string; features: Record<string, boolean>; limits: Record<string, number> }) =>
    api(`/admin/customers/${v.id}/plan`, { method: "PUT", body: { plan: v.plan, features: v.features, limits: v.limits } }),
  );
export const useSaveProduct = () =>
  useAdminMutation((v: { id: string; price: number; active: boolean }) =>
    api(`/admin/store/products/${v.id}`, { method: "PUT", body: { price: v.price, active: v.active } }),
  );
export const useSetUserStatus = () =>
  useAdminMutation((v: { id: string; status: "active" | "disabled" }) => api(`/admin/users/${v.id}`, { method: "PATCH", body: { status: v.status } }));
export const useSignOutUser = () =>
  useAdminMutation((id: string) => api<{ ok: true; sessions: number }>(`/admin/users/${id}/sign-out`, { method: "POST" }));
export const useSaveSettings = () =>
  useAdminMutation((v: PlatformSettings) => api<PlatformSettings>("/admin/settings", { method: "PUT", body: v }));
export const useAnnounce = () =>
  useAdminMutation((v: { title: string; body: string; customerId: string | null }) =>
    api<{ ok: true; recipients: number }>("/admin/announcements", { body: v }),
  );
