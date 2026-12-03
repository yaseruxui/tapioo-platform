import { AlertTriangle, CreditCard, Receipt, Star, Bell, BellRing, ClipboardList, Nfc, Palette, Settings, ShoppingBag, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  path: string;
  key: "surveys" | "google" | "pos" | "stands" | "store" | "alerts" | "complaints" | "notifications" | "employees" | "brand" | "settings" | "plan";
  icon: LucideIcon;
  phase: number;
}

/** Sidebar, grouped. Paths follow the spec's route map (§3). */
export const NAV_GROUPS: { key: "experience" | "operations" | "organization"; items: NavItem[] }[] = [
  {
    key: "experience",
    items: [
      { path: "/surveys", key: "surveys", icon: ClipboardList, phase: 2 },
      { path: "/google-reviews", key: "google", icon: Star, phase: 4 },
      { path: "/pos", key: "pos", icon: Receipt, phase: 7 },
      { path: "/stands", key: "stands", icon: Nfc, phase: 6 },
      { path: "/store", key: "store", icon: ShoppingBag, phase: 6 },
    ],
  },
  {
    key: "operations",
    items: [
      { path: "/smart-alerts", key: "alerts", icon: BellRing, phase: 5 },
      { path: "/complaint-kanban", key: "complaints", icon: AlertTriangle, phase: 5 },
      { path: "/notifications", key: "notifications", icon: Bell, phase: 5 },
    ],
  },
  {
    key: "organization",
    items: [
      { path: "/manage-organization", key: "employees", icon: Users, phase: 1 },
      { path: "/brand-theme-settings", key: "brand", icon: Palette, phase: 1 },
      { path: "/plan", key: "plan", icon: CreditCard, phase: 1 },
      { path: "/account-settings", key: "settings", icon: Settings, phase: 1 },
    ],
  },
];

export const NAV: NavItem[] = NAV_GROUPS.flatMap((g) => g.items);
