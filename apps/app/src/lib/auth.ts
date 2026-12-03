import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, ApiRequestError } from "./api";

export interface Me {
  user: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    role: "owner" | "employee";
    status: string;
    locale: "ar" | "en";
    emailVerified: boolean;
    /** Tapioo team member who can open the admin panel. */
    isAdmin?: boolean;
  };
  customer: {
    id: string;
    orgNameAr: string;
    orgNameEn: string | null;
    timezone: string;
    plan: string;
    featureFlags: Record<string, boolean>;
  };
}

/** The signed-in user, or null when there is no session. */
export const meQuery = queryOptions({
  queryKey: ["me"],
  queryFn: async (): Promise<Me | null> => {
    try {
      return await api<Me>("/auth/me");
    } catch (e) {
      if (e instanceof ApiRequestError && e.status === 401) return null;
      throw e;
    }
  },
  staleTime: 5 * 60_000,
  retry: false,
});

export function useSignIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { email: string; password: string }) => api<Me>("/auth/session", { body }),
    onSuccess: (me) => qc.setQueryData(meQuery.queryKey, me),
  });
}

export interface RegisterInput {
  orgNameAr: string;
  name: string;
  email: string;
  phone?: string;
  password: string;
  acceptTerms: boolean;
  locale: "ar" | "en";
}

export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: RegisterInput) => api<Me>("/customers/register", { body }),
    onSuccess: (me) => qc.setQueryData(meQuery.queryKey, me),
  });
}

export function useSignOut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>("/auth/sign-out", { method: "POST", body: {} }),
    onSettled: () => {
      qc.setQueryData(meQuery.queryKey, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "me" });
    },
  });
}
