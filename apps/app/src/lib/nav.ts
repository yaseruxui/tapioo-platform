import { AlertTriangle, Bell, BellRing, ClipboardList, Nfc, Palette, Settings, Users } from "lucide-react";

/** Sidebar entries, in the order of the spec's route map (§3). */
export const NAV = [
  { path: "/surveys", key: "surveys", icon: ClipboardList, phase: 2 },
  { path: "/stands", key: "stands", icon: Nfc, phase: 6 },
  { path: "/smart-alerts", key: "alerts", icon: BellRing, phase: 5 },
  { path: "/complaint-kanban", key: "complaints", icon: AlertTriangle, phase: 5 },
  { path: "/manage-organization", key: "employees", icon: Users, phase: 1 },
  { path: "/brand-theme-settings", key: "brand", icon: Palette, phase: 1 },
  { path: "/account-settings", key: "settings", icon: Settings, phase: 1 },
  { path: "/notifications", key: "notifications", icon: Bell, phase: 5 },
] as const;
