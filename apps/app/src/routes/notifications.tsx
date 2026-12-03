import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AlertTriangle, AtSign, BellRing, CheckCheck, Megaphone, RefreshCw, UserRoundPlus, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Page, PageHeader } from "@/components/Page";
import { useLocalePath } from "@/components/Shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { alertMessage } from "@/lib/alerts";
import { meQuery } from "@/lib/auth";
import { notificationsQuery, useReadNotification, type AppNotification } from "@/lib/complaints";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const ICONS: Record<string, { icon: LucideIcon; tone: string }> = {
  "complaint.opened": { icon: AlertTriangle, tone: "bg-destructive/10 text-destructive" },
  "complaint.assigned": { icon: UserRoundPlus, tone: "bg-primary/10 text-primary" },
  "complaint.mention": { icon: AtSign, tone: "bg-[#4536f1]/10 text-[#4536f1]" },
  "complaint.status": { icon: RefreshCw, tone: "bg-success/10 text-success" },
  alert: { icon: BellRing, tone: "bg-warning/10 text-warning" },
  announcement: { icon: Megaphone, tone: "bg-primary/10 text-primary" },
};

export function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { to } = useLocalePath();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const [filter, setFilter] = useState<"all" | "unread" | "read">("all");
  const { data, isLoading } = useQuery(notificationsQuery(filter));
  const read = useReadNotification();

  const text = (n: AppNotification) => {
    const p = n.payload;
    if (n.type === "alert") return alertMessage(t, p);
    if (n.type === "announcement") return String(p.title ?? "");
    const vars = { ...p, to: p.to ? t(`complaints.status.${p.to}`) : "" } as Record<string, unknown>;
    if (n.type === "complaint.opened") return p.auto ? t("notifications.openedAuto", vars) : t("notifications.opened", vars);
    return t(`notifications.${n.type.split(".")[1]}`, vars);
  };
  const open = (n: AppNotification) => {
    if (!n.read) read.mutate(n.id);
    if (n.payload.threadId) void navigate({ href: to(`/complaint-kanban?open=${n.payload.threadId}`) });
    else if (n.type === "alert" && n.payload.surveyId) void navigate({ href: to(`/surveys/${n.payload.surveyId}?tab=results`) });
    else if (n.type === "alert") void navigate({ href: to("/smart-alerts") });
  };

  return (
    <Page>
      <PageHeader
        title={t("nav.notifications")}
        description={t("notifications.subtitle")}
        action={
          <Button variant="outline" onClick={() => read.mutate("all")} disabled={read.isPending}>
            <CheckCheck />
            {t("notifications.markAll")}
          </Button>
        }
      />
      <Tabs value={filter} onValueChange={(v) => setFilter(v as typeof filter)} className="mb-4">
        <TabsList>
          {(["all", "unread", "read"] as const).map((f) => (
            <TabsTrigger key={f} value={f} className="px-4">
              {t(`notifications.filters.${f}`)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {isLoading ? (
        <Skeleton className="h-64 w-full rounded-xl" />
      ) : !data?.notifications.length ? (
        <Card className="items-center gap-2 py-14 text-center shadow-none">
          <p className="font-semibold">{t("notifications.empty")}</p>
          <p className="text-sm text-muted-foreground">{t("notifications.emptyHint")}</p>
        </Card>
      ) : (
        <Card className="gap-0 divide-y py-0 shadow-none">
          {data.notifications.map((n) => {
            const { icon: Icon, tone } = ICONS[n.type] ?? ICONS["complaint.status"]!;
            return (
              <button key={n.id} type="button" onClick={() => open(n)} className={cn("flex w-full items-start gap-3 px-4 py-3.5 text-start transition hover:bg-muted/50", !n.read && "bg-primary/[0.03]")}>
                <span className={cn("grid size-9 shrink-0 place-items-center rounded-lg", tone)}>
                  <Icon className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm", !n.read && "font-semibold")}>{text(n)}</span>
                  {n.type === "announcement" && typeof n.payload.body === "string" && (
                    <span className="mt-0.5 block whitespace-pre-line text-sm text-muted-foreground">{n.payload.body}</span>
                  )}
                  <span className="text-xs text-muted-foreground">{formatDateTime(n.createdAt, tz, i18n.language)}</span>
                </span>
                {!n.read && <span className="mt-2 size-2 shrink-0 rounded-full bg-primary" aria-label={t("results.unread")} />}
              </button>
            );
          })}
        </Card>
      )}
    </Page>
  );
}
