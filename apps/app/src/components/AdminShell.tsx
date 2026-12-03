import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate } from "@tanstack/react-router";
import { Activity, ArrowRightLeft, Building2, CreditCard, LayoutDashboard, Languages, LogOut, Megaphone, Nfc, Package, ScrollText, Settings, ShieldCheck, ShoppingBag, Users } from "lucide-react";
import { Direction } from "radix-ui";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/Logo";
import { useLocalePath } from "@/components/Shell";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { meQuery, useSignOut } from "@/lib/auth";

/** Sections of the platform admin area, each its own page under /admin. */
export const ADMIN_SECTIONS = [
  { key: "overview", path: "/admin", icon: LayoutDashboard },
  { key: "accounts", path: "/admin/accounts", icon: Building2 },
  { key: "users", path: "/admin/users", icon: Users },
  { key: "plans", path: "/admin/plans", icon: CreditCard },
  { key: "orders", path: "/admin/orders", icon: Package },
  { key: "stands", path: "/admin/stands", icon: Nfc },
  { key: "store", path: "/admin/store", icon: ShoppingBag },
  { key: "announcements", path: "/admin/announcements", icon: Megaphone },
  { key: "settings", path: "/admin/settings", icon: Settings },
  { key: "system", path: "/admin/system", icon: Activity },
  { key: "audit", path: "/admin/audit", icon: ScrollText },
] as const;
export type AdminSection = (typeof ADMIN_SECTIONS)[number]["key"];

export function sectionFromPath(bare: string): AdminSection {
  const hit = [...ADMIN_SECTIONS].reverse().find((s) => bare === s.path || bare.startsWith(`${s.path}/`));
  return hit?.key ?? "overview";
}

function AdminSidebar({ side }: { side: "left" | "right" }) {
  const { t } = useTranslation();
  const { bare, to } = useLocalePath();
  const { setOpenMobile, state, isMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const current = sectionFromPath(bare);
  const { data: me } = useQuery(meQuery);
  const signOut = useSignOut();
  const navigate = useNavigate();

  return (
    <Sidebar side={side} collapsible="icon">
      <SidebarHeader className="h-16 justify-center px-4 group-data-[collapsible=icon]:px-2">
        <Link to={to("/admin")} className="flex items-center gap-2" onClick={() => setOpenMobile(false)}>
          {collapsed ? <Logo variant="mark" className="mx-auto w-8" /> : <Logo variant="dark" className="w-28" />}
          {!collapsed && (
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-semibold text-white">{t("admin.badge")}</span>
          )}
        </Link>
      </SidebarHeader>
      <Separator className="bg-sidebar-border" />
      <SidebarContent className="pt-2">
        <SidebarGroup>
          <SidebarMenu>
            {ADMIN_SECTIONS.map((s) => {
              const Icon = s.icon;
              return (
                <SidebarMenuItem key={s.key}>
                  <SidebarMenuButton
                    asChild
                    isActive={current === s.key}
                    tooltip={t(`admin.tabs.${s.key}`)}
                    className="h-10 data-[active=true]:bg-sidebar-primary data-[active=true]:text-white data-[active=true]:shadow-[0_6px_20px_-8px_var(--sidebar-primary)]"
                  >
                    <Link to={to(s.path)} onClick={() => setOpenMobile(false)}>
                      <Icon />
                      <span>{t(`admin.tabs.${s.key}`)}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild tooltip={t("admin.backToDashboard")} className="h-10">
              <Link to={to("/surveys")} onClick={() => setOpenMobile(false)}>
                <ArrowRightLeft />
                <span>{t("admin.backToDashboard")}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
          <SidebarMenuItem>
            <SidebarMenuButton
              tooltip={t("user.signOut")}
              className="h-10"
              disabled={signOut.isPending}
              onClick={() => signOut.mutate(undefined, { onSettled: () => void navigate({ href: to("/sign-in") }) })}
            >
              <LogOut />
              <span>{t("user.signOut")}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
          {!collapsed && me && (
            <div className="flex items-center gap-2 px-2 pt-2 pb-1">
              <Avatar className="size-8 rounded-lg">
                <AvatarFallback className="rounded-lg bg-brand-gradient text-sm font-bold text-white">{me.user.name.trim().charAt(0)}</AvatarFallback>
              </Avatar>
              <div className="grid min-w-0 text-xs leading-tight">
                <span className="truncate font-semibold text-white">{me.user.name}</span>
                <span className="truncate" dir="ltr">{me.user.email}</span>
              </div>
            </div>
          )}
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function AdminTopbar() {
  const { t } = useTranslation();
  const { bare, switchTo } = useLocalePath();
  const current = sectionFromPath(bare);
  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur md:px-6">
      <SidebarTrigger className="-ms-1" aria-label={t("header.toggleSidebar")} />
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5" />
      <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <ShieldCheck className="size-4 text-primary" />
        <span className="hidden sm:inline">{t("nav.admin")}</span>
        <span className="hidden sm:inline">/</span>
        <span className="font-medium text-foreground">{t(`admin.tabs.${current}`)}</span>
      </span>
      <div className="ms-auto">
        <Button variant="ghost" size="sm" asChild>
          <a href={switchTo}>
            <Languages />
            <span className="hidden sm:inline">{t("header.language")}</span>
          </a>
        </Button>
      </div>
    </header>
  );
}

/** The Tapioo team's own area: separate from any organisation's dashboard. */
export function AdminShell() {
  const { lang } = useLocalePath();
  return (
    <Direction.Provider dir={lang === "ar" ? "rtl" : "ltr"}>
      <SidebarProvider>
        <AdminSidebar side={lang === "ar" ? "right" : "left"} />
        <SidebarInset className="min-w-0">
          <AdminTopbar />
          <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </Direction.Provider>
  );
}
