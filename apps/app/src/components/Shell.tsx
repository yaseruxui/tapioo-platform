import { useQuery } from "@tanstack/react-query";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import { Bell, ChevronsUpDown, HelpCircle, Info, Languages, LogOut, Palette, Settings, ShieldCheck, TriangleAlert } from "lucide-react";
import { Direction } from "radix-ui";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/Logo";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Separator } from "@/components/ui/separator";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
} from "@/components/ui/sidebar";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { langFromPath } from "@/i18n";
import { meQuery, useSignOut } from "@/lib/auth";
import { unreadCountQuery } from "@/lib/complaints";
import { NAV, NAV_GROUPS } from "@/lib/nav";
import { publicSettingsQuery, supportHref } from "@/lib/platform";
import { cn } from "@/lib/utils";

/** Prefix a dashboard path with /en when the UI is in English. */
export function useLocalePath() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const lang = langFromPath(pathname);
  const bare = lang === "en" ? pathname.replace(/^\/en/, "") || "/" : pathname;
  return {
    lang,
    bare,
    to: (p: string) => (lang === "en" ? `/en${p}` : p),
    switchTo: lang === "en" ? bare : `/en${bare === "/" ? "" : bare}`,
  };
}

function AppSidebar({ side }: { side: "left" | "right" }) {
  const { t } = useTranslation();
  const { bare, to, switchTo, lang } = useLocalePath();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  const { data: me } = useQuery(meQuery);
  const signOut = useSignOut();
  const navigate = useNavigate();
  const orgName = me ? (lang === "en" && me.customer.orgNameEn ? me.customer.orgNameEn : me.customer.orgNameAr) : "";
  const initial = (me?.user.name ?? "?").trim().charAt(0);

  return (
    <Sidebar side={side} collapsible="icon">
      <SidebarHeader className="h-16 justify-center px-4 group-data-[collapsible=icon]:px-2">
        <Link to={to("/surveys")} className="flex items-center" onClick={() => setOpenMobile(false)}>
          {collapsed ? <Logo variant="mark" className="mx-auto w-8" /> : <Logo variant="dark" className="w-32" />}
        </Link>
      </SidebarHeader>
      <Separator className="bg-sidebar-border" />
      <SidebarContent className="pt-2">
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.key}>
            <SidebarGroupLabel className="text-sidebar-foreground/50">{t(`groups.${group.key}`)}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map((item) => {
                const active = bare.startsWith(item.path);
                const Icon = item.icon;
                return (
                  <SidebarMenuItem key={item.path}>
                    <SidebarMenuButton
                      asChild
                      isActive={active}
                      tooltip={t(`nav.${item.key}`)}
                      className="h-10 data-[active=true]:bg-sidebar-primary data-[active=true]:text-white data-[active=true]:shadow-[0_6px_20px_-8px_var(--sidebar-primary)]"
                    >
                      <Link to={to(item.path)} onClick={() => setOpenMobile(false)}>
                        <Icon />
                        <span>{t(`nav.${item.key}`)}</span>
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter className="border-t border-sidebar-border">
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-brand-gradient text-sm font-bold text-white">{initial}</AvatarFallback>
                  </Avatar>
                  <div className="grid flex-1 text-start text-sm leading-tight">
                    <span className="truncate font-semibold text-white">{me?.user.name}</span>
                    <span className="truncate text-xs">{orgName}</span>
                  </div>
                  <ChevronsUpDown className="ms-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-56 rounded-lg" side={isMobile ? "bottom" : "top"} align="end" sideOffset={6}>
                <DropdownMenuLabel className="font-normal">
                  <div className="text-sm font-semibold">{me?.user.name}</div>
                  <div className="truncate text-xs text-muted-foreground" dir="ltr">{me?.user.email}</div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {orgName} · {me ? t(`user.${me.user.role}`) : ""}
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  {me?.user.isAdmin && (
                    <DropdownMenuItem asChild>
                      <Link to={to("/admin")}>
                        <ShieldCheck />
                        {t("nav.admin")}
                      </Link>
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem asChild>
                    <Link to={to("/account-settings")}>
                      <Settings />
                      {t("user.settings")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to={to("/brand-theme-settings")}>
                      <Palette />
                      {t("user.brand")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <a href={switchTo}>
                      <Languages />
                      {t("header.language")}
                    </a>
                  </DropdownMenuItem>
                  <HelpItem />
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  disabled={signOut.isPending}
                  onSelect={(e) => {
                    e.preventDefault();
                    signOut.mutate(undefined, { onSettled: () => void navigate({ href: to("/sign-in") }) });
                  }}
                >
                  <LogOut />
                  {signOut.isPending ? t("user.signingOut") : t("user.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}

function Topbar() {
  const { t } = useTranslation();
  const { bare, to, switchTo } = useLocalePath();
  const current = NAV.find((n) => bare.startsWith(n.path));
  const { data: unread } = useQuery(unreadCountQuery);

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center gap-2 border-b bg-background/80 px-4 backdrop-blur md:px-6">
      <SidebarTrigger className="-ms-1" aria-label={t("header.toggleSidebar")} />
      <Separator orientation="vertical" className="mx-1 data-[orientation=vertical]:h-5" />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem className="hidden sm:inline-flex">
            <Link to={to("/surveys")} className="transition-colors hover:text-foreground">
              {t("header.home")}
            </Link>
          </BreadcrumbItem>
          {current && (
            <>
              <BreadcrumbSeparator className="hidden sm:inline-flex" />
              <BreadcrumbItem>
                <BreadcrumbPage className="font-medium">{t(`nav.${current.key}`)}</BreadcrumbPage>
              </BreadcrumbItem>
            </>
          )}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ms-auto flex items-center gap-1">
        <Button variant="ghost" size="sm" asChild>
          <a href={switchTo}>
            <Languages />
            <span className="hidden sm:inline">{t("header.language")}</span>
          </a>
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon" asChild aria-label={t("header.notifications")}>
              <Link to={to("/notifications")} className="relative">
                <Bell />
                {!!unread?.count && (
                  <span className="absolute -end-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] leading-4 font-bold text-white tabular-nums">
                    {unread.count > 99 ? "99+" : unread.count}
                  </span>
                )}
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("header.notifications")}</TooltipContent>
        </Tooltip>
      </div>
    </header>
  );
}

/** Opens the support WhatsApp or email the Tapioo team set in the admin panel. */
function HelpItem() {
  const { t } = useTranslation();
  const { data } = useQuery(publicSettingsQuery);
  const href = supportHref(data?.support);
  if (!href)
    return (
      <DropdownMenuItem disabled>
        <HelpCircle />
        {t("user.help")}
      </DropdownMenuItem>
    );
  return (
    <DropdownMenuItem asChild>
      <a href={href} target="_blank" rel="noreferrer">
        <HelpCircle />
        {t("user.help")}
      </a>
    </DropdownMenuItem>
  );
}

/** A notice from the Tapioo team to everyone on the platform. */
function PlatformBanner() {
  const { data } = useQuery(publicSettingsQuery);
  const b = data?.banner;
  if (!b) return null;
  const Icon = b.tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      role="status"
      className={cn(
        "flex items-center gap-2 border-b px-4 py-2 text-sm md:px-6",
        b.tone === "warning" ? "bg-warning/10 text-foreground" : "bg-primary/5 text-foreground",
      )}
    >
      <Icon className={cn("size-4 shrink-0", b.tone === "warning" ? "text-warning" : "text-primary")} />
      <span>{b.text}</span>
    </div>
  );
}

export function Shell() {
  const { lang } = useLocalePath();
  const dir = lang === "ar" ? "rtl" : "ltr";
  return (
    <Direction.Provider dir={dir}>
      <SidebarProvider>
        <AppSidebar side={lang === "ar" ? "right" : "left"} />
        <SidebarInset className="min-w-0">
          <Topbar />
          <PlatformBanner />
          <main className="flex-1 px-4 py-6 md:px-8 md:py-8">
            <Outlet />
          </main>
        </SidebarInset>
      </SidebarProvider>
    </Direction.Provider>
  );
}
