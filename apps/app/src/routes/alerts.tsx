import { useQuery } from "@tanstack/react-query";
import {
  ALERT_EVENTS,
  ALERT_FREQUENCIES,
  type AlertBody,
  type AlertEvent,
  type AlertFrequency,
} from "@tapioo/shared";
import {
  BellRing,
  Check,
  History,
  Loader2,
  Mail,
  MessageSquareWarning,
  MoreHorizontal,
  Pencil,
  Plus,
  ScrollText,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { membersQuery } from "@/lib/account";
import {
  alertMessage,
  alertQuery,
  alertsQuery,
  useDeleteAlert,
  useSaveAlert,
  useToggleAlert,
  type SmartAlert,
} from "@/lib/alerts";
import { meQuery } from "@/lib/auth";
import { featuresQuery } from "@/lib/features";
import { formatDateTime } from "@/lib/format";
import { surveysQuery } from "@/lib/surveys";
import { cn } from "@/lib/utils";

const GROUPS = [
  {
    target: "survey",
    events: ["response.new", "response.low", "response.none"],
  },
  {
    target: "complaint",
    events: ["complaint.new", "complaint.stale", "complaint.closed"],
  },
] as const satisfies { target: string; events: AlertEvent[] }[];

/** Weekday name in the UI language. 2026-11-01 is a Sunday. */
const weekdayName = (d: number, lang: string) =>
  new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, 10, 1 + d)),
  );

const evKey = (e: AlertEvent) => e.replace(".", "_");

function useDescribe() {
  const { t, i18n } = useTranslation();
  return {
    event: (a: Pick<SmartAlert, "event" | "params">) =>
      t(`alerts.events.${evKey(a.event)}.short`, {
        stars: a.params.stars,
        count: a.params.days ?? 0,
      }),
    frequency: (a: Pick<SmartAlert, "frequency" | "weekday">) =>
      a.frequency === "weekly" && a.weekday !== null
        ? t("alerts.freqWeekly", { day: weekdayName(a.weekday, i18n.language) })
        : t(`alerts.freq.${a.frequency}`),
  };
}

export function AlertsPage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: alerts, isLoading } = useQuery(alertsQuery);
  const { data: features } = useQuery(featuresQuery);
  const toggle = useToggleAlert();
  const describe = useDescribe();
  const [editing, setEditing] = useState<SmartAlert | "new" | null>(null);
  const [logsFor, setLogsFor] = useState<SmartAlert | null>(null);
  const [deleting, setDeleting] = useState<SmartAlert | null>(null);
  const tz = me?.customer.timezone ?? "Africa/Cairo";

  return (
    <Page>
      <PageHeader
        title={t("nav.alerts")}
        description={t("alerts.subtitle")}
        action={
          <Button size="lg" onClick={() => setEditing("new")}>
            <Plus />
            {t("alerts.new")}
          </Button>
        }
      />

      <div className="mb-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
        <Mail className="mt-0.5 size-4 shrink-0 text-warning" />
        <p>{t(features?.email ? "alerts.emailOn" : "alerts.emailNote")}</p>
      </div>

      {isLoading && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-44 rounded-xl" />
          ))}
        </div>
      )}

      {alerts?.length === 0 && (
        <Card className="items-center gap-3 px-6 py-14 text-center shadow-none">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <BellRing className="size-7" />
          </div>
          <h2 className="text-lg font-semibold">{t("alerts.emptyTitle")}</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("alerts.emptyHint")}
          </p>
          <Button className="mt-2" onClick={() => setEditing("new")}>
            <Plus />
            {t("alerts.new")}
          </Button>
        </Card>
      )}

      {!!alerts?.length && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {alerts.map((a) => (
            <Card
              key={a.id}
              className={cn(
                "gap-0 py-0 shadow-none transition-opacity",
                !a.active && "opacity-70",
              )}
            >
              <div className="flex items-start gap-3 p-4">
                <div
                  className={cn(
                    "flex size-10 shrink-0 items-center justify-center rounded-xl",
                    a.target === "survey"
                      ? "bg-primary/10 text-primary"
                      : "bg-destructive/10 text-destructive",
                  )}
                >
                  {a.target === "survey" ? (
                    <BellRing className="size-5" />
                  ) : (
                    <MessageSquareWarning className="size-5" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{a.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {describe.event(a)}
                  </p>
                </div>
                <Switch
                  checked={a.active}
                  onCheckedChange={(active) =>
                    toggle.mutate({ id: a.id, active })
                  }
                  aria-label={t("alerts.active")}
                />
              </div>
              <div className="flex flex-wrap gap-1.5 px-4 pb-4">
                <Badge variant="secondary">{describe.frequency(a)}</Badge>
                <Badge variant="secondary">
                  {a.scope.length
                    ? t("alerts.scopeCount", { count: a.scope.length })
                    : t("alerts.scopeAll")}
                </Badge>
                <Badge variant="secondary">
                  {t("alerts.recipientsCount", { count: a.recipients.length })}
                </Badge>
              </div>
              <div className="mt-auto flex items-center justify-between border-t px-4 py-2.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                  <History className="size-3.5" />
                  {a.lastSentAt
                    ? t("alerts.lastSent", {
                        at: formatDateTime(a.lastSentAt, tz, i18n.language),
                      })
                    : t("alerts.neverSent")}
                </span>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      aria-label={t("common.actions")}
                    >
                      <MoreHorizontal />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => setEditing(a)}>
                      <Pencil />
                      {t("common.edit")}
                    </DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setLogsFor(a)}>
                      <ScrollText />
                      {t("alerts.log")}
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      variant="destructive"
                      onSelect={() => setDeleting(a)}
                    >
                      <Trash2 />
                      {t("common.delete")}
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </Card>
          ))}
        </div>
      )}

      <AlertSheet value={editing} onClose={() => setEditing(null)} />
      <LogDialog alert={logsFor} onClose={() => setLogsFor(null)} />
      <DeleteDialog alert={deleting} onClose={() => setDeleting(null)} />
    </Page>
  );
}

// ---------- editor ----------

type Draft = {
  name: string;
  event: AlertEvent;
  stars: number;
  days: string;
  frequency: AlertFrequency;
  weekday: number;
  scopeAll: boolean;
  scope: string[];
  recipients: string[];
};

function toDraft(a: SmartAlert | null, meId: string | undefined): Draft {
  return {
    name: a?.name ?? "",
    event: a?.event ?? "response.low",
    stars: a?.params.stars ?? 2,
    days: String(a?.params.days ?? 3),
    frequency: a?.frequency ?? "instant",
    weekday: a?.weekday ?? 0,
    scopeAll: !a || a.scope.length === 0,
    scope: a?.scope ?? [],
    recipients: a?.recipients ?? (meId ? [meId] : []),
  };
}

function AlertSheet({
  value,
  onClose,
}: {
  value: SmartAlert | "new" | null;
  onClose: () => void;
}) {
  const { i18n } = useTranslation();
  return (
    <Sheet open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side={i18n.language === "ar" ? "left" : "right"}
        className="w-full gap-0 sm:max-w-xl"
      >
        {value && (
          <AlertEditor
            key={value === "new" ? "new" : value.id}
            alert={value === "new" ? null : value}
            onClose={onClose}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function AlertEditor({
  alert,
  onClose,
}: {
  alert: SmartAlert | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const errorText = useErrorText();
  const { data: me } = useQuery(meQuery);
  const { data: members } = useQuery(membersQuery);
  const { data: surveys } = useQuery(surveysQuery);
  const save = useSaveAlert();
  const [d, setD] = useState<Draft>(() => toDraft(alert, me?.user.id));
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const ev = ALERT_EVENTS[d.event];
  const err = errorText(save.error);
  const toggle = (list: string[], v: string, on: boolean) =>
    on ? [...new Set([...list, v])] : list.filter((x) => x !== v);

  const pickEvent = (e: AlertEvent) =>
    set({
      event: e,
      frequency:
        ALERT_EVENTS[e].scheduledOnly && d.frequency === "instant"
          ? "daily"
          : d.frequency,
    });

  const submit = () => {
    const body: AlertBody = {
      name: d.name.trim(),
      event: d.event,
      params:
        ev.param === "stars"
          ? { stars: d.stars }
          : ev.param === "days"
            ? { days: Number(d.days) }
            : {},
      frequency: d.frequency,
      weekday: d.frequency === "weekly" ? d.weekday : null,
      scope: d.scopeAll ? [] : d.scope,
      recipients: d.recipients,
    };
    save.mutate({ id: alert?.id, body }, { onSuccess: onClose });
  };
  const invalid =
    d.name.trim().length < 2 ||
    !d.recipients.length ||
    (!d.scopeAll && !d.scope.length) ||
    (ev.param === "days" && !(Number(d.days) >= 1 && Number(d.days) <= 90));
  const activeMembers = members?.filter((m) => m.status === "active") ?? [];

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex items-center gap-2">
          <BellRing className="size-5 text-primary" />
          {alert ? t("alerts.editTitle") : t("alerts.new")}
        </SheetTitle>
        <SheetDescription>{t("alerts.editorDesc")}</SheetDescription>
      </SheetHeader>

      <div className="flex-1 space-y-6 overflow-y-auto p-4">
        <Field
          id="a-name"
          label={t("alerts.name")}
          placeholder={t("alerts.namePlaceholder")}
          value={d.name}
          onChange={(e) => set({ name: e.target.value })}
          maxLength={80}
          error={err?.field === "name" ? err.message : undefined}
        />

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("alerts.whenTitle")}</h3>
          <RadioGroup
            value={d.event}
            onValueChange={(v) => pickEvent(v as AlertEvent)}
            className="gap-4"
          >
            {GROUPS.map((g) => (
              <div key={g.target} className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">
                  {t(`alerts.targets.${g.target}`)}
                </p>
                {g.events.map((e) => (
                  <Label
                    key={e}
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
                  >
                    <RadioGroupItem value={e} className="mt-0.5" />
                    <span>
                      <span className="block font-medium">
                        {t(`alerts.events.${evKey(e)}.title`)}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {t(`alerts.events.${evKey(e)}.hint`)}
                      </span>
                    </span>
                  </Label>
                ))}
              </div>
            ))}
          </RadioGroup>
          {ev.param === "stars" && (
            <div className="flex items-center gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <span>{t("alerts.starsLabel")}</span>
              <Select
                value={String(d.stars)}
                onValueChange={(v) => set({ stars: Number(v) })}
              >
                <SelectTrigger className="w-28 bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[1, 2, 3, 4].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {t("alerts.starsOption", { count: n })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {ev.param === "days" && (
            <div className="flex items-center gap-3 rounded-lg bg-muted/50 p-3 text-sm">
              <Label htmlFor="a-days" className="font-normal">
                {t("alerts.daysLabel")}
              </Label>
              <Input
                id="a-days"
                type="number"
                min={1}
                max={90}
                inputMode="numeric"
                className="w-24 bg-background"
                value={d.days}
                onChange={(e) => set({ days: e.target.value })}
              />
              <span className="text-muted-foreground">
                {t("alerts.daysUnit")}
              </span>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("alerts.howOften")}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <Select
              value={d.frequency}
              onValueChange={(v) => set({ frequency: v as AlertFrequency })}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ALERT_FREQUENCIES.map((f) => (
                  <SelectItem
                    key={f}
                    value={f}
                    disabled={f === "instant" && ev.scheduledOnly}
                  >
                    {t(`alerts.freq.${f}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {d.frequency === "weekly" && (
              <Select
                value={String(d.weekday)}
                onValueChange={(v) => set({ weekday: Number(v) })}
              >
                <SelectTrigger
                  className="w-full"
                  aria-label={t("alerts.weekday")}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {weekdayName(n, i18n.language)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            {d.frequency === "instant"
              ? t("alerts.instantHint")
              : t("alerts.scheduleHint")}
          </p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("alerts.scope")}</h3>
          <RadioGroup
            value={d.scopeAll ? "all" : "some"}
            onValueChange={(v) => set({ scopeAll: v === "all" })}
            className="grid gap-2 sm:grid-cols-2"
          >
            {(["all", "some"] as const).map((v) => (
              <Label
                key={v}
                className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
              >
                <RadioGroupItem value={v} />
                {v === "all" ? t("alerts.scopeAll") : t("alerts.scopeSome")}
              </Label>
            ))}
          </RadioGroup>
          {!d.scopeAll && (
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg border p-2">
              {!surveys?.surveys.length && (
                <p className="p-2 text-sm text-muted-foreground">
                  {t("employees.noSurveys")}
                </p>
              )}
              {surveys?.surveys.map((s) => (
                <Label
                  key={s.id}
                  className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 font-normal hover:bg-muted"
                >
                  <Checkbox
                    checked={d.scope.includes(s.id)}
                    onCheckedChange={(c) =>
                      set({ scope: toggle(d.scope, s.id, c === true) })
                    }
                  />
                  <span className="truncate">{s.name}</span>
                </Label>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("alerts.recipients")}</h3>
          <div className="divide-y rounded-lg border">
            {activeMembers.map((m) => (
              <Label
                key={m.id}
                className="flex cursor-pointer items-center gap-3 px-3 py-2.5 font-normal hover:bg-muted/50"
              >
                <Checkbox
                  checked={d.recipients.includes(m.id)}
                  onCheckedChange={(c) =>
                    set({ recipients: toggle(d.recipients, m.id, c === true) })
                  }
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate">{m.name}</span>
                  <span
                    className="block truncate text-xs text-muted-foreground"
                    dir="ltr"
                  >
                    {m.email}
                  </span>
                </span>
              </Label>
            ))}
          </div>
        </section>
      </div>

      <SheetFooter className="border-t">
        {err && err.field !== "name" && <FormError text={err.message} />}
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={invalid || save.isPending}
            onClick={submit}
          >
            {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
            {alert ? t("alerts.save") : t("alerts.create")}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}

// ---------- send log ----------

function LogDialog({
  alert,
  onClose,
}: {
  alert: SmartAlert | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data, isLoading } = useQuery({
    ...alertQuery(alert?.id ?? ""),
    enabled: !!alert,
  });
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  return (
    <Dialog open={!!alert} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScrollText className="size-5 text-primary" />
            {t("alerts.logTitle", { name: alert?.name })}
          </DialogTitle>
          <DialogDescription>{t("alerts.logDesc")}</DialogDescription>
        </DialogHeader>
        {isLoading && <Skeleton className="h-24 w-full" />}
        {data?.logs.length === 0 && (
          <p className="rounded-lg bg-muted/50 p-6 text-center text-sm text-muted-foreground">
            {t("alerts.logEmpty")}
          </p>
        )}
        <ol className="space-y-2">
          {data?.logs.map((l) => (
            <li key={l.id} className="rounded-lg border p-3 text-sm">
              <div className="mb-1 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span className="tabular-nums">
                  {formatDateTime(l.at, tz, i18n.language)}
                </span>
                <Badge
                  variant="secondary"
                  className={
                    l.status === "delivered"
                      ? "bg-success/10 text-success"
                      : "bg-warning/10 text-warning"
                  }
                >
                  {t(`alerts.logStatus.${l.status}`, { count: l.recipients })}
                </Badge>
              </div>
              <p>{alertMessage(t, l.summary)}</p>
              {!l.emailSent && (
                <p className="mt-1 text-xs text-muted-foreground">
                  {t("alerts.emailSkipped")}
                </p>
              )}
            </li>
          ))}
        </ol>
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({
  alert,
  onClose,
}: {
  alert: SmartAlert | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const del = useDeleteAlert();
  return (
    <AlertDialog open={!!alert} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t("alerts.deleteTitle", { name: alert?.name })}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t("alerts.deleteDesc")}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={del.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (alert) del.mutate(alert.id, { onSuccess: onClose });
            }}
          >
            {t("common.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
