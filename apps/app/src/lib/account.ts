import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { meQuery, type Me } from "./auth";

export interface Organization {
  orgNameAr: string;
  orgNameEn: string | null;
  sector: string | null;
  city: string | null;
  vatNumber: string | null;
  address: string | null;
  timezone: string;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: "owner" | "employee";
  status: "invited" | "active" | "disabled";
  createdAt: string;
}

export interface ActivityEntry {
  id: string;
  action: string;
  at: string;
  userName: string | null;
}

export interface BrandColors {
  primary: string;
  background: string;
  card: string;
  text: string;
  buttonText: string;
}
export interface BrandTheme {
  fontAr: string;
  fontEn: string;
  colors: BrandColors;
  logo: string | null;
  updatedAt: string | null;
}

export const FONTS = ["IBM Plex Sans Arabic", "Cairo", "Tajawal", "Almarai", "Noto Kufi Arabic", "Readex Pro"] as const;
export const TIMEZONES = ["Africa/Cairo", "Asia/Riyadh", "Asia/Dubai", "Asia/Amman", "Asia/Kuwait", "Asia/Qatar", "Europe/London"] as const;

export const organizationQuery = queryOptions({
  queryKey: ["organization"],
  queryFn: () => api<Organization>("/organization/profile"),
});
export const membersQuery = queryOptions({
  queryKey: ["members"],
  queryFn: () => api<{ members: Member[] }>("/organization/members").then((r) => r.members),
});
export const activityQuery = queryOptions({
  queryKey: ["activity"],
  queryFn: () => api<{ entries: ActivityEntry[] }>("/organization/activity").then((r) => r.entries),
});
export const brandQuery = queryOptions({
  queryKey: ["brand"],
  queryFn: () => api<BrandTheme>("/brand-theme"),
});

export function useUpdateProfile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; phone: string }) => api<Me>("/account/profile", { method: "PATCH", body }),
    onSuccess: (me) => {
      qc.setQueryData(meQuery.queryKey, me);
      void qc.invalidateQueries({ queryKey: ["members"] });
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}

export function useChangePassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { currentPassword: string; newPassword: string }) => api<void>("/account/password", { body }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["activity"] }),
  });
}

export function useUpdateOrganization() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Partial<Organization>) => api<Organization>("/organization/profile", { method: "PATCH", body }),
    onSuccess: (org) => {
      qc.setQueryData(organizationQuery.queryKey, org);
      void qc.invalidateQueries({ queryKey: meQuery.queryKey });
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}

export function useSaveBrand() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<BrandTheme, "updatedAt">) => api<BrandTheme>("/brand-theme", { method: "PUT", body }),
    onSuccess: (b) => {
      qc.setQueryData(brandQuery.queryKey, b);
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}

// ---------- employees (owner only) ----------

export type GrantResourceType = "survey" | "complaintSurvey" | "stand" | "alert";
export interface MemberGrant {
  resourceType: GrantResourceType;
  /** null = every resource of this type, including future ones. */
  resourceId: string | null;
  permissions: string[];
}

export const memberGrantsQuery = (id: string) =>
  queryOptions({
    queryKey: ["members", id, "grants"],
    queryFn: () => api<{ grants: MemberGrant[] }>(`/organization/members/${id}/grants`).then((r) => r.grants),
    staleTime: 0,
  });

export function useAddMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { name: string; email: string; phone?: string }) =>
      api<{ member: Member; tempPassword: string }>("/organization/members", { body }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["members"] });
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}

export function useSetMemberStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: "active" | "disabled" }) =>
      api<{ status: string }>(`/organization/members/${id}`, { method: "PATCH", body: { status } }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["members"] }),
  });
}

export function useRemoveMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>(`/organization/members/${id}`, { method: "DELETE" }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["members"] }),
  });
}

export function useSaveGrants() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, grants }: { id: string; grants: MemberGrant[] }) =>
      api<{ ok: true }>(`/organization/members/${id}/grants`, { method: "PUT", body: { grants } }),
    onSuccess: (_, v) => {
      qc.setQueryData(memberGrantsQuery(v.id).queryKey, v.grants);
      void qc.invalidateQueries({ queryKey: ["activity"] });
    },
  });
}
