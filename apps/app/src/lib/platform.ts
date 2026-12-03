import type { PlanConfig, PlanId } from "@tapioo/shared";
import { queryOptions } from "@tanstack/react-query";
import { api } from "./api";

export interface PublicSettings {
  signupsOpen: boolean;
  banner: { text: string; tone: "info" | "warning" } | null;
  links: { terms: string; privacy: string };
  support: { whatsapp: string; email: string };
}

/** Platform settings anyone may read: banner, sign-ups, contact details. */
export const publicSettingsQuery = queryOptions({
  queryKey: ["public", "settings"],
  queryFn: () => api<PublicSettings>("/meta/settings"),
  staleTime: 60_000,
});

/** The same plans the marketing site shows, as the admin set them. */
export const publicPlansQuery = queryOptions({
  queryKey: ["public", "plans"],
  queryFn: () => api<{ currency: "EGP"; plans: (PlanConfig & { id: PlanId })[] }>("/public/plans"),
  staleTime: 60_000,
});

export function supportHref(s: PublicSettings["support"] | undefined, text?: string) {
  if (!s) return null;
  if (s.whatsapp) return `https://wa.me/${s.whatsapp.replace(/\D/g, "")}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
  if (s.email) return `mailto:${s.email}${text ? `?subject=${encodeURIComponent(text)}` : ""}`;
  return null;
}
