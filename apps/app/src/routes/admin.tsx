import { useQuery } from "@tanstack/react-query";
import { STAND_TYPES } from "@tapioo/shared";
import {
  Ban,
  Building2,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  MessageSquare,
  Nfc,
  Package,
  Plus,
  Search,
  Truck,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { sectionFromPath } from "@/components/AdminShell";
import { AccountPlan, Announcements, PlatformSettingsPage, Plans, StoreAdmin, System, Users } from "./admin-more";
import { useLocalePath } from "@/components/Shell";
import { Textarea } from "@/components/ui/textarea";
import {
  adminAuditQuery,
  adminCustomerQuery,
  adminCustomersQuery,
  adminOrdersQuery,
  adminStandsQuery,
  adminStatsQuery,
  useCreateStands,
  useMoveOrder,
  useReactivate,
  useSuspend,
  useUpdateStand,
  type AdminOrder,
  type AdminStand,
  type OrderStatus,
} from "@/lib/admin";
import { formatDate, formatDateTime, formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

const TZ = "Africa/Cairo";

const ORDER_TONE: Record<OrderStatus, string> = {
  awaiting_payment: "bg-warning/10 text-warning",
  paid: "bg-success/10 text-success",
  failed: "bg-destructive/10 text-destructive",
  shipped: "bg-primary/10 text-primary",
  cancelled: "bg-muted text-muted-foreground",
};

export function useFmt() {
  const { i18n } = useTranslation();
  const lang = i18n.language;
  return {
    n: (v: number) => new Intl.NumberFormat(lang === "ar" ? "ar-EG-u-nu-latn" : "en-GB").format(v),
    money: (p: number) => formatMoney(p, lang),
    date: (iso: string) => formatDate(iso, TZ, lang),
    dateTime: (iso: string) => formatDateTime(iso, TZ, lang),
  };
}

/** Search box that waits for the user to stop typing. */
export function useDebounced(value: string, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative min-w-0 flex-1 sm:max-w-xs">
      <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="ps-9" aria-label={placeholder} />
    </div>
  );
}

export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-2 pt-3 text-sm text-muted-foreground">
      <span>{t("admin.pageOf", { page, pages })}</span>
      <div className="flex gap-1">
        <Button variant="outline" size="icon" className="size-8" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("admin.prev")}>
          <ChevronRight className="rtl:rotate-0 ltr:rotate-180" />
        </Button>
        <Button variant="outline" size="icon" className="size-8" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("admin.next")}>
          <ChevronLeft className="rtl:rotate-0 ltr:rotate-180" />
        </Button>
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed px-4 py-10 text-center text-sm text-muted-foreground">{children}</div>;
}

export function TableSkeleton() {
  return (
    <div className="space-y-2">
      {Array.from({ length: 5 }).map((_, i) => (
        <Skeleton key={i} className="h-11 w-full" />
      ))}
    </div>
  );
}

// ---------- overview ----------

function Tile({ icon: Icon, label, value, sub, tone }: { icon: LucideIcon; label: string; value: string; sub?: string; tone: string }) {
  return (
    <Card className="gap-2 py-4 shadow-none">
      <CardContent className="flex items-start gap-3 px-4">
        <div className={cn("grid size-10 shrink-0 place-items-center rounded-xl", tone)}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="font-display text-2xl font-bold tabular-nums">{value}</p>
          {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        </div>
      </CardContent>
    </Card>
  );
}

function DailyChart({ data, title, fmt }: { data: { day: string; n: number }[]; title: string; fmt?: (n: number) => string }) {
  const f = useFmt();
  const show = fmt ?? f.n;
  // Fill the 30 days so quiet days show as gaps, not missing bars.
  const byDay = new Map(data.map((d) => [d.day, d.n]));
  const days = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.now() - (29 - i) * 86_400_000);
    const key = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
    return { key, n: byDay.get(key) ?? 0 };
  });
  const max = Math.max(1, ...days.map((d) => d.n));
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex h-32 items-end gap-[2px]" dir="ltr" role="img" aria-label={title}>
          {days.map((d) => (
            <div key={d.key} className="group relative flex h-full flex-1 items-end">
              <div
                className="w-full rounded-t-[3px] bg-primary/80 transition-colors group-hover:bg-primary"
                style={{ height: d.n ? `${(d.n / max) * 100}%` : "2px", opacity: d.n ? 1 : 0.25 }}
              />
              <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs text-background group-hover:block">
                <bdi>{f.date(`${d.key}T12:00:00Z`)}</bdi>: {show(d.n)}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-2 flex justify-between text-xs text-muted-foreground" dir="ltr">
          <bdi>{f.date(`${days[0]!.key}T12:00:00Z`)}</bdi>
          <bdi>{f.date(`${days[29]!.key}T12:00:00Z`)}</bdi>
        </div>
      </CardContent>
    </Card>
  );
}

function Overview() {
  const { t } = useTranslation();
  const f = useFmt();
  const { data: s, isLoading } = useQuery(adminStatsQuery);
  if (isLoading || !s)
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <Skeleton key={i} className="h-24" />
        ))}
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Tile icon={Building2} tone="bg-primary/10 text-primary" label={t("admin.stats.accounts")} value={f.n(s.customers.total)} sub={t("admin.stats.newAccounts", { week: f.n(s.customers.new7), month: f.n(s.customers.new30) })} />
        <Tile icon={Ban} tone="bg-destructive/10 text-destructive" label={t("admin.stats.suspended")} value={f.n(s.customers.suspended)} sub={t("admin.stats.users", { n: f.n(s.users) })} />
        <Tile icon={MessageSquare} tone="bg-success/10 text-success" label={t("admin.stats.responses")} value={f.n(s.responses.last30)} sub={t("admin.stats.allTime", { n: f.n(s.responses.total) })} />
        <Tile icon={ClipboardList} tone="bg-muted text-foreground" label={t("admin.stats.liveSurveys")} value={f.n(s.surveys.live)} sub={t("admin.stats.allSurveys", { n: f.n(s.surveys.total) })} />
        <Tile icon={Wallet} tone="bg-success/10 text-success" label={t("admin.stats.revenue30")} value={f.money(s.orders.revenue30)} sub={t("admin.stats.revenueAll", { v: f.money(s.orders.revenue) })} />
        <Tile icon={Package} tone="bg-primary/10 text-primary" label={t("admin.stats.paidOrders")} value={f.n(s.orders.paid)} />
        <Tile icon={Truck} tone="bg-warning/10 text-warning" label={t("admin.stats.toShip")} value={f.n(s.orders.toShip)} />
        <Tile icon={Nfc} tone="bg-primary/10 text-primary" label={t("admin.stats.stands")} value={f.n(s.stands.active)} sub={t("admin.stats.allStands", { n: f.n(s.stands.total) })} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <DailyChart data={s.signups} title={t("admin.signupsTitle")} />
        <DailyChart data={s.responsesByDay} title={t("admin.responsesTitle")} />
        <DailyChart data={s.revenueByDay} title={t("admin.revenueTitle")} fmt={f.money} />
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("admin.topAccounts")}</CardTitle>
          </CardHeader>
          <CardContent>
            {s.topAccounts.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("common.noData")}</p>
            ) : (
              <ol className="space-y-3">
                {s.topAccounts.map((a, i) => (
                  <li key={a.id} className="space-y-1">
                    <div className="flex justify-between gap-2 text-sm">
                      <span className="truncate">{i + 1}. {a.name}</span>
                      <span className="tabular-nums text-muted-foreground">{f.n(a.n)}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-muted">
                      <div className="h-full rounded-full bg-primary" style={{ width: `${(a.n / s.topAccounts[0]!.n) * 100}%` }} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

// ---------- accounts ----------

function SuspendedBadge({ at }: { at: string | null }) {
  const { t } = useTranslation();
  return at ? (
    <Badge variant="secondary" className="bg-destructive/10 text-destructive">{t("admin.suspended")}</Badge>
  ) : (
    <Badge variant="secondary" className="bg-success/10 text-success">{t("admin.active")}</Badge>
  );
}

function AccountSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const f = useFmt();
  const errorText = useErrorText();
  const { data, isLoading } = useQuery({ ...adminCustomerQuery(id ?? ""), enabled: !!id });
  const suspend = useSuspend();
  const reactivate = useReactivate();
  const [reason, setReason] = useState("");
  const [confirm, setConfirm] = useState<"suspend" | "reactivate" | null>(null);
  const err = errorText(suspend.error ?? reactivate.error);

  useEffect(() => {
    setReason("");
    suspend.reset();
    reactivate.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const c = data?.customer;
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{c?.orgNameAr ?? t("admin.account")}</SheetTitle>
          <SheetDescription>{c ? `${c.orgNameEn ?? ""} ${c.city ? `· ${c.city}` : ""}`.trim() || t("admin.account") : ""}</SheetDescription>
        </SheetHeader>
        {isLoading || !data || !c ? (
          <div className="space-y-3 p-4">
            <Skeleton className="h-20" />
            <Skeleton className="h-40" />
          </div>
        ) : (
          <div className="space-y-6 px-4 pb-8">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <Fact label={t("admin.status")}><SuspendedBadge at={c.suspendedAt} /></Fact>
              <Fact label={t("admin.joined")}>{f.date(c.createdAt)}</Fact>
              <Fact label={t("admin.plan")}>{t(`admin.plans.ids.${c.plan}`, { defaultValue: c.plan })}</Fact>
              <Fact label={t("admin.responses")}>{f.n(data.responses.total)}</Fact>
              <Fact label={t("admin.lastResponse")}>{data.responses.last ? f.dateTime(data.responses.last) : "—"}</Fact>
              <Fact label={t("admin.sector")}>{c.sector ?? "—"}</Fact>
            </div>
            {c.suspendedAt && c.suspendReason && (
              <div className="rounded-lg bg-destructive/5 p-3 text-sm">
                <p className="font-semibold text-destructive">{t("admin.suspendedSince", { date: f.dateTime(c.suspendedAt) })}</p>
                <p className="mt-1 text-muted-foreground">{c.suspendReason}</p>
              </div>
            )}

            <AccountPlan key={`${c.id}-${c.plan}`} data={data} />

            <Block title={t("admin.members", { n: data.members.length })}>
              <ul className="divide-y rounded-lg border text-sm">
                {data.members.map((m) => (
                  <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{m.name}</p>
                      <p className="truncate text-xs text-muted-foreground" dir="ltr">{m.email}</p>
                    </div>
                    <span className="shrink-0 text-xs text-muted-foreground">{t(`user.${m.role}`)}</span>
                  </li>
                ))}
              </ul>
            </Block>

            <Block title={t("admin.surveysN", { n: data.surveys.length })}>
              {data.surveys.length ? (
                <ul className="divide-y rounded-lg border text-sm">
                  {data.surveys.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="truncate">{s.name}</span>
                      <span className="shrink-0 text-xs text-muted-foreground">{t(`surveys.status.${s.status}`)}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t("common.noData")}</p>
              )}
            </Block>

            <Block title={t("admin.ordersN", { n: data.orders.length })}>
              {data.orders.length ? (
                <ul className="divide-y rounded-lg border text-sm">
                  {data.orders.map((o) => (
                    <li key={o.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="font-mono text-xs" dir="ltr">{o.pubId}</span>
                      <span className="tabular-nums">{f.money(o.total)}</span>
                      <Badge variant="secondary" className={ORDER_TONE[o.status as OrderStatus]}>{t(`store.status.${o.status}`)}</Badge>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t("common.noData")}</p>
              )}
            </Block>

            <Block title={t("admin.standsN", { n: data.stands.length })}>
              {data.stands.length ? (
                <ul className="divide-y rounded-lg border text-sm">
                  {data.stands.map((s) => (
                    <li key={s.id} className="flex items-center justify-between gap-2 px-3 py-2">
                      <span className="truncate">{s.name}</span>
                      <span className="shrink-0 font-mono text-xs text-muted-foreground" dir="ltr">/t/{s.code}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t("common.noData")}</p>
              )}
            </Block>

            <div className="space-y-3 rounded-lg border p-4">
              {err && <FormError text={err.message} />}
              {c.suspendedAt ? (
                <>
                  <p className="text-sm text-muted-foreground">{t("admin.reactivateHint")}</p>
                  <Button onClick={() => setConfirm("reactivate")} disabled={reactivate.isPending}>
                    {t("admin.reactivate")}
                  </Button>
                </>
              ) : (
                <>
                  <Label htmlFor="reason">{t("admin.suspendReason")}</Label>
                  <Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} placeholder={t("admin.suspendReasonPh")} />
                  <p className="text-xs text-muted-foreground">{t("admin.suspendHint")}</p>
                  <Button variant="destructive" onClick={() => setConfirm("suspend")} disabled={reason.trim().length < 3 || suspend.isPending}>
                    <Ban />
                    {t("admin.suspend")}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}
        <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{confirm === "suspend" ? t("admin.confirmSuspend", { name: c?.orgNameAr }) : t("admin.confirmReactivate", { name: c?.orgNameAr })}</AlertDialogTitle>
              <AlertDialogDescription>{confirm === "suspend" ? t("admin.suspendHint") : t("admin.reactivateHint")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className={confirm === "suspend" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
                onClick={() => {
                  if (!c) return;
                  if (confirm === "suspend") suspend.mutate({ id: c.id, reason: reason.trim() });
                  else reactivate.mutate(c.id);
                }}
              >
                {confirm === "suspend" ? t("admin.suspend") : t("admin.reactivate")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-lg bg-muted/40 p-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-0.5 font-medium">{children}</div>
    </div>
  );
}

export function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

function Accounts() {
  const { t } = useTranslation();
  const f = useFmt();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status]);
  const { data, isLoading } = useQuery(adminCustomersQuery({ q: dq, status, page }));

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <SearchBox value={q} onChange={setQ} placeholder={t("admin.searchAccounts")} />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-40" aria-label={t("admin.status")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["all", "active", "suspended"] as const).map((s) => (
                <SelectItem key={s} value={s}>{t(`admin.filter.${s}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {isLoading || !data ? (
          <TableSkeleton />
        ) : data.customers.length === 0 ? (
          <Empty>{t("admin.noAccounts")}</Empty>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("admin.account")}</TableHead>
                  <TableHead>{t("admin.owner")}</TableHead>
                  <TableHead className="text-center">{t("admin.users")}</TableHead>
                  <TableHead className="text-center">{t("admin.surveys")}</TableHead>
                  <TableHead className="text-center">{t("admin.responses")}</TableHead>
                  <TableHead>{t("admin.joined")}</TableHead>
                  <TableHead>{t("admin.status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.customers.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => setOpen(c.id)}>
                    <TableCell>
                      <button type="button" className="text-start font-medium hover:underline" onClick={() => setOpen(c.id)}>
                        {c.orgNameAr}
                      </button>
                      {c.city && <p className="text-xs text-muted-foreground">{c.city}</p>}
                    </TableCell>
                    <TableCell className="text-muted-foreground" dir="ltr">{c.ownerEmail ?? "—"}</TableCell>
                    <TableCell className="text-center tabular-nums">{f.n(c.users)}</TableCell>
                    <TableCell className="text-center tabular-nums">{f.n(c.surveys)}</TableCell>
                    <TableCell className="text-center tabular-nums">{f.n(c.responses)}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{f.date(c.createdAt)}</TableCell>
                    <TableCell><SuspendedBadge at={c.suspendedAt} /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        )}
      </CardContent>
      <AccountSheet id={open} onClose={() => setOpen(null)} />
    </Card>
  );
}

// ---------- orders ----------

function OrderCard({ o }: { o: AdminOrder }) {
  const { t } = useTranslation();
  const f = useFmt();
  const errorText = useErrorText();
  const move = useMoveOrder();
  const [confirm, setConfirm] = useState<"shipped" | "cancelled" | null>(null);
  const err = errorText(move.error);
  const canShip = o.status === "paid";
  const canCancel = ["paid", "awaiting_payment", "failed"].includes(o.status);

  return (
    <Card className="gap-3 py-4 shadow-none">
      <CardContent className="space-y-3 px-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold" dir="ltr">{o.pubId}</span>
            <Badge variant="secondary" className={ORDER_TONE[o.status]}>{t(`store.status.${o.status}`)}</Badge>
          </div>
          <span className="text-xs text-muted-foreground">{f.dateTime(o.createdAt)}</span>
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-muted-foreground">{t("admin.account")}</p>
            <p className="font-medium">{o.customer}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("admin.shipTo")}</p>
            <p className="font-medium">{o.shipping.name} · <bdi dir="ltr">{o.shipping.phone}</bdi></p>
            <p className="text-muted-foreground">{o.shipping.city}، {o.shipping.address}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">{t("store.total")}</p>
            <p className="font-semibold tabular-nums">{f.money(o.total)}</p>
          </div>
        </div>
        <ul className="space-y-1 rounded-lg bg-muted/40 p-3 text-sm">
          {o.items.map((i, k) => (
            <li key={k} className="flex justify-between gap-2">
              <span>
                {t(`store.products.${i.productId}.name`)} · {t(`store.colors.${i.color}`)}
                {i.size ? ` · ${i.size}` : ""}
              </span>
              <span className="tabular-nums text-muted-foreground">× {f.n(i.qty)}</span>
            </li>
          ))}
          {o.customDesign && <li className="text-primary">{t("store.customDesign")}</li>}
        </ul>
        <p className="truncate text-xs text-muted-foreground">
          {t("admin.googleLink")}:{" "}
          <a href={o.googleUrl} target="_blank" rel="noreferrer noopener" className="text-primary hover:underline" dir="ltr">
            {o.googleUrl}
          </a>
        </p>
        {err && <FormError text={err.message} />}
        {(canShip || canCancel) && (
          <div className="flex flex-wrap gap-2">
            {canShip && (
              <Button size="sm" onClick={() => setConfirm("shipped")} disabled={move.isPending}>
                <Truck />
                {t("admin.markShipped")}
              </Button>
            )}
            {canCancel && (
              <Button size="sm" variant="ghost" className="text-destructive" onClick={() => setConfirm("cancelled")} disabled={move.isPending}>
                {t("admin.cancelOrder")}
              </Button>
            )}
          </div>
        )}
      </CardContent>
      <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm === "shipped" ? t("admin.confirmShip", { id: o.pubId }) : t("admin.confirmCancel", { id: o.pubId })}</AlertDialogTitle>
            <AlertDialogDescription>{confirm === "shipped" ? t("admin.shipHint") : o.status === "paid" ? t("admin.cancelPaidHint") : t("admin.cancelHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={confirm === "cancelled" ? "bg-destructive text-white hover:bg-destructive/90" : undefined}
              onClick={() => confirm && move.mutate({ id: o.id, status: confirm })}
            >
              {confirm === "shipped" ? t("admin.markShipped") : t("admin.cancelOrder")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function Orders() {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("paid");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq, status]);
  const { data, isLoading } = useQuery(adminOrdersQuery({ q: dq, status, page }));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <SearchBox value={q} onChange={setQ} placeholder={t("admin.searchOrders")} />
        <Select value={status} onValueChange={setStatus}>
          <SelectTrigger className="w-44" aria-label={t("admin.status")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="paid">{t("admin.toShip")}</SelectItem>
            <SelectItem value="all">{t("admin.filter.all")}</SelectItem>
            {(["awaiting_payment", "shipped", "failed", "cancelled"] as const).map((s) => (
              <SelectItem key={s} value={s}>{t(`store.status.${s}`)}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isLoading || !data ? (
        <TableSkeleton />
      ) : data.orders.length === 0 ? (
        <Empty>{status === "paid" ? t("admin.nothingToShip") : t("admin.noOrders")}</Empty>
      ) : (
        <>
          {data.orders.map((o) => (
            <OrderCard key={o.id} o={o} />
          ))}
          <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
        </>
      )}
    </div>
  );
}

// ---------- stands ----------

/** Pick an account by typing part of its name or owner email. */
export function AccountPicker({ value, onChange }: { value: { id: string; name: string } | null; onChange: (v: { id: string; name: string } | null) => void }) {
  const { t } = useTranslation();
  const [q, setQ] = useState("");
  const dq = useDebounced(q);
  const { data } = useQuery({ ...adminCustomersQuery({ q: dq, page: 1 }), enabled: !value && dq.length > 0 });
  if (value)
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm">
        <span className="font-medium">{value.name}</span>
        <Button type="button" variant="ghost" size="sm" onClick={() => onChange(null)}>
          {t("admin.change")}
        </Button>
      </div>
    );
  return (
    <div className="space-y-2">
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("admin.searchAccounts")} aria-label={t("admin.account")} />
      {data && dq && (
        <ul className="max-h-48 divide-y overflow-y-auto rounded-md border text-sm">
          {data.customers.length === 0 && <li className="px-3 py-2 text-muted-foreground">{t("admin.noAccounts")}</li>}
          {data.customers.map((c) => (
            <li key={c.id}>
              <button type="button" className="w-full px-3 py-2 text-start hover:bg-muted" onClick={() => onChange({ id: c.id, name: c.orgNameAr })}>
                <span className="font-medium">{c.orgNameAr}</span>
                {c.ownerEmail && <span className="ms-2 text-xs text-muted-foreground" dir="ltr">{c.ownerEmail}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CreateStandsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const create = useCreateStands();
  const [account, setAccount] = useState<{ id: string; name: string } | null>(null);
  const [type, setType] = useState<string>("table_stand");
  const [name, setName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const err = errorText(create.error);

  useEffect(() => {
    if (open) {
      setAccount(null);
      setName("");
      setQuantity(1);
      create.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const made = create.data?.stands;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("admin.newStands")}</DialogTitle>
          <DialogDescription>{t("admin.newStandsDesc")}</DialogDescription>
        </DialogHeader>
        {made ? (
          <div className="space-y-2">
            <p className="text-sm font-medium text-success">{t("admin.standsMade", { count: made.length })}</p>
            <ul className="max-h-60 divide-y overflow-y-auto rounded-md border text-sm">
              {made.map((s) => (
                <li key={s.id} className="flex justify-between gap-2 px-3 py-2">
                  <span>{s.name}</span>
                  <span className="font-mono text-xs" dir="ltr">/t/{s.code}</span>
                </li>
              ))}
            </ul>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)}>{t("common.close")}</Button>
            </DialogFooter>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (account) create.mutate({ customerId: account.id, type, name: name.trim(), quantity });
            }}
          >
            {err && <FormError text={err.message} />}
            <div className="space-y-2">
              <Label>{t("admin.account")}</Label>
              <AccountPicker value={account} onChange={setAccount} />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="st-type">{t("admin.type")}</Label>
                <Select value={type} onValueChange={setType}>
                  <SelectTrigger id="st-type" className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {STAND_TYPES.map((s) => (
                      <SelectItem key={s} value={s}>{t(`stands.types.${s}`)}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="st-qty">{t("admin.quantity")}</Label>
                <Input id="st-qty" type="number" min={1} max={50} value={quantity} onChange={(e) => setQuantity(Math.max(1, Math.min(50, Number(e.target.value) || 1)))} />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="st-name">{t("admin.standName")}</Label>
              <Input id="st-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={55} placeholder={t("admin.standNamePh")} />
              {quantity > 1 && <p className="text-xs text-muted-foreground">{t("admin.numbered", { name: name.trim() || t("admin.standNamePh") })}</p>}
            </div>
            <DialogFooter>
              <Button type="submit" disabled={!account || !name.trim() || create.isPending}>
                <Plus />
                {t("admin.create")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MoveStandDialog({ stand, onClose }: { stand: AdminStand | null; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const update = useUpdateStand();
  const [account, setAccount] = useState<{ id: string; name: string } | null>(null);
  useEffect(() => {
    setAccount(null);
    update.reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stand?.id]);
  const err = errorText(update.error);
  return (
    <Dialog open={!!stand} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("admin.moveStand", { code: stand?.code })}</DialogTitle>
          <DialogDescription>{t("admin.moveStandDesc", { from: stand?.customer })}</DialogDescription>
        </DialogHeader>
        {err && <FormError text={err.message} />}
        <AccountPicker value={account} onChange={setAccount} />
        <DialogFooter>
          <Button
            disabled={!account || account.id === stand?.customerId || update.isPending}
            onClick={() => stand && account && update.mutate({ id: stand.id, customerId: account.id }, { onSuccess: onClose })}
          >
            {t("admin.move")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stands() {
  const { t } = useTranslation();
  const f = useFmt();
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [moving, setMoving] = useState<AdminStand | null>(null);
  const dq = useDebounced(q);
  useEffect(() => setPage(1), [dq]);
  const { data, isLoading } = useQuery(adminStandsQuery({ q: dq, page }));
  const update = useUpdateStand();

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <SearchBox value={q} onChange={setQ} placeholder={t("admin.searchStands")} />
          <Button onClick={() => setCreating(true)}>
            <Plus />
            {t("admin.newStands")}
          </Button>
        </div>
        {isLoading || !data ? (
          <TableSkeleton />
        ) : data.stands.length === 0 ? (
          <Empty>{t("admin.noStands")}</Empty>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t("admin.code")}</TableHead>
                  <TableHead>{t("admin.standName")}</TableHead>
                  <TableHead>{t("admin.type")}</TableHead>
                  <TableHead>{t("admin.account")}</TableHead>
                  <TableHead className="text-center">{t("admin.reads")}</TableHead>
                  <TableHead>{t("admin.active")}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stands.map((s) => (
                  <TableRow key={s.id}>
                    <TableCell className="font-mono text-xs" dir="ltr">/t/{s.code}</TableCell>
                    <TableCell className="font-medium">{s.name}</TableCell>
                    <TableCell className="text-muted-foreground">{t(`stands.types.${s.type}`)}</TableCell>
                    <TableCell>{s.customer}</TableCell>
                    <TableCell className="text-center tabular-nums">{f.n(s.reads)}</TableCell>
                    <TableCell>
                      <Switch
                        checked={s.active}
                        disabled={update.isPending}
                        onCheckedChange={(active) => update.mutate({ id: s.id, active })}
                        aria-label={t("admin.active")}
                      />
                    </TableCell>
                    <TableCell>
                      <Button variant="ghost" size="sm" onClick={() => setMoving(s)}>
                        {t("admin.move")}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        )}
      </CardContent>
      <CreateStandsDialog open={creating} onOpenChange={setCreating} />
      <MoveStandDialog stand={moving} onClose={() => setMoving(null)} />
    </Card>
  );
}

// ---------- audit ----------

function Audit() {
  const { t, i18n } = useTranslation();
  const f = useFmt();
  const [page, setPage] = useState(1);
  const { data, isLoading } = useQuery(adminAuditQuery(page));
  const label = (a: string) => (i18n.exists(`admin.actions.${a}`) ? t(`admin.actions.${a}`) : a);
  const detail = (d: Record<string, unknown>) =>
    [d.name, d.pubId, d.code, d.reason, Array.isArray(d.codes) ? (d.codes as string[]).join("، ") : null].filter(Boolean).join(" · ");
  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4">
        {isLoading || !data ? (
          <TableSkeleton />
        ) : data.entries.length === 0 ? (
          <Empty>{t("admin.noAudit")}</Empty>
        ) : (
          <>
            <ul className="divide-y rounded-lg border text-sm">
              {data.entries.map((e) => (
                <li key={e.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="font-medium">{label(e.action)}</p>
                    {detail(e.details) && <p className="text-muted-foreground">{detail(e.details)}</p>}
                  </div>
                  <div className="text-xs text-muted-foreground sm:text-end">
                    <p dir="ltr">{e.adminEmail}</p>
                    <p>{f.dateTime(e.at)}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex justify-end gap-1">
              <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
                {t("admin.newer")}
              </Button>
              <Button variant="outline" size="sm" disabled={data.entries.length < 50} onClick={() => setPage(page + 1)}>
                {t("admin.older")}
              </Button>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}

export function AdminPage() {
  const { t } = useTranslation();
  const { bare } = useLocalePath();
  const section = sectionFromPath(bare);
  return (
    <Page>
      <PageHeader title={t(`admin.tabs.${section}`)} description={t(`admin.desc.${section}`)} />
      {section === "overview" && <Overview />}
      {section === "accounts" && <Accounts />}
      {section === "orders" && <Orders />}
      {section === "stands" && <Stands />}
      {section === "audit" && <Audit />}
      {section === "users" && <Users />}
      {section === "plans" && <Plans />}
      {section === "store" && <StoreAdmin />}
      {section === "announcements" && <Announcements />}
      {section === "settings" && <PlatformSettingsPage />}
      {section === "system" && <System />}
    </Page>
  );
}
