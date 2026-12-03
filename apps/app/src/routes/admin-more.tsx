import { useQuery } from "@tanstack/react-query";
import {
  FEATURES,
  LIMIT_KEYS,
  PLAN_IDS,
  type Feature,
  type LimitKey,
  type PlanCatalog,
  type PlanConfig,
  type PlanId,
  type PlatformSettings,
} from "@tapioo/shared";
import { CheckCircle2, Database, LogOut, Megaphone, Send, Star, UserCheck, UserX, XCircle } from "lucide-react";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FormError, SaveBar, useErrorText } from "@/components/form";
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import {
  adminProductsQuery,
  adminSettingsQuery,
  adminSystemQuery,
  adminUsersQuery,
  useAnnounce,
  useSavePlan,
  useSaveProduct,
  useSaveSettings,
  useSetUserStatus,
  useSignOutUser,
  type AdminCustomerDetail,
  type AdminProduct,
  type AdminUser,
} from "@/lib/admin";
import { meQuery } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { AccountPicker, Block, Empty, Pager, SearchBox, TableSkeleton, useDebounced, useFmt } from "./admin";

// Prices are kept in piastres; people type pounds.
const toPounds = (p: number | null) => (p === null ? "" : String(p / 100));
const toPiastres = (v: string) => Math.round(Number(v) * 100);
const validPounds = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) >= 0;

function FormSkeleton() {
  return (
    <div className="space-y-3">
      <Skeleton className="h-10" />
      <Skeleton className="h-28" />
      <Skeleton className="h-10 w-32" />
    </div>
  );
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

function useSettingsForm() {
  const { data } = useQuery(adminSettingsQuery);
  const save = useSaveSettings();
  const [form, setForm] = useState<PlatformSettings | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (data && !form) setForm(data);
  }, [data, form]);
  const submit = (next: PlatformSettings) => {
    setSaved(false);
    save.mutate(next, {
      onSuccess: (v) => {
        setForm(v);
        setSaved(true);
      },
    });
  };
  return { form, setForm, submit, save, saved };
}

// ---------- one account's plan (inside the account sheet) ----------

type Mode = "plan" | "custom" | "unlimited";

export function AccountPlan({ data }: { data: AdminCustomerDetail }) {
  const { t, i18n } = useTranslation();
  const f = useFmt();
  const errorText = useErrorText();
  const { data: settings } = useQuery(adminSettingsQuery);
  const save = useSavePlan();
  const [plan, setPlan] = useState(data.customer.plan);
  const [features, setFeatures] = useState<Partial<Record<Feature, boolean>>>(data.overrides.features);
  const [limits, setLimits] = useState<Record<LimitKey, { mode: Mode; value: string }>>(() =>
    Object.fromEntries(
      LIMIT_KEYS.map((k) => {
        const v = data.overrides.limits[k];
        return [k, typeof v !== "number" ? { mode: "plan", value: "" } : v < 0 ? { mode: "unlimited", value: "" } : { mode: "custom", value: String(v) }];
      }),
    ) as Record<LimitKey, { mode: Mode; value: string }>,
  );
  const [saved, setSaved] = useState(false);
  const base = settings?.plans[plan as PlanId];
  const name = (id: PlanId) => (settings ? (i18n.language === "ar" ? settings.plans[id].nameAr : settings.plans[id].nameEn) : id);
  const limitText = (n: number | null | undefined) => (n === null ? t("admin.plans.unlimited") : n === undefined ? "—" : f.n(n));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setSaved(false);
    const outLimits: Record<string, number> = {};
    for (const k of LIMIT_KEYS) {
      const l = limits[k];
      if (l.mode === "unlimited") outLimits[k] = -1;
      else if (l.mode === "custom" && l.value !== "") outLimits[k] = Math.max(0, Math.round(Number(l.value)));
    }
    const outFeatures = Object.fromEntries(Object.entries(features).filter(([, v]) => typeof v === "boolean")) as Record<string, boolean>;
    save.mutate({ id: data.customer.id, plan, features: outFeatures, limits: outLimits }, { onSuccess: () => setSaved(true) });
  };

  return (
    <Block title={t("admin.plans.accountTitle")}>
      <form onSubmit={submit} className="space-y-4 rounded-lg border p-4">
        <div className="space-y-2">
          <Label>{t("admin.plan")}</Label>
          <Select value={plan} onValueChange={setPlan}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PLAN_IDS.map((id) => (
                <SelectItem key={id} value={id}>
                  {name(id)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <p className="text-sm font-medium">{t("admin.plans.features")}</p>
          {FEATURES.map((ft) => {
            const v = features[ft];
            return (
              <div key={ft} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span>{t(`admin.plans.feature.${ft}`)}</span>
                <Select
                  value={v === undefined ? "plan" : v ? "on" : "off"}
                  onValueChange={(x) => setFeatures({ ...features, [ft]: x === "plan" ? undefined : x === "on" })}
                >
                  <SelectTrigger size="sm" className="w-40">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="plan">
                      {t("admin.plans.followPlan", { v: base ? (base.features[ft] ? t("admin.plans.on") : t("admin.plans.off")) : "" })}
                    </SelectItem>
                    <SelectItem value="on">{t("admin.plans.on")}</SelectItem>
                    <SelectItem value="off">{t("admin.plans.off")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            );
          })}
        </div>

        <div className="space-y-1">
          <p className="text-sm font-medium">{t("admin.plans.limits")}</p>
          {LIMIT_KEYS.map((k) => {
            const l = limits[k];
            return (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 py-1.5 text-sm">
                <span className="min-w-0">
                  <span className="block">{t(`admin.plans.limit.${k}`)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {t("admin.plans.used", { used: f.n(data.usage[k]), max: limitText(data.entitlements.limits[k]) })}
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  {l.mode === "custom" && (
                    <Input
                      type="number"
                      min={0}
                      className="h-8 w-20"
                      value={l.value}
                      onChange={(e) => setLimits({ ...limits, [k]: { mode: "custom", value: e.target.value } })}
                      aria-label={t(`admin.plans.limit.${k}`)}
                    />
                  )}
                  <Select value={l.mode} onValueChange={(m) => setLimits({ ...limits, [k]: { mode: m as Mode, value: l.value } })}>
                    <SelectTrigger size="sm" className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="plan">{t("admin.plans.followPlan", { v: limitText(base?.limits[k]) })}</SelectItem>
                      <SelectItem value="custom">{t("admin.plans.custom")}</SelectItem>
                      <SelectItem value="unlimited">{t("admin.plans.unlimited")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            );
          })}
        </div>
        {save.error && <FormError text={errorText(save.error)!.message} />}
        <SaveBar pending={save.isPending} saved={saved} />
      </form>
    </Block>
  );
}

// ---------- plans (the catalog shown on the marketing site and the dashboard) ----------

function PlanCard({ id, value, onChange }: { id: PlanId; value: PlanConfig; onChange: (v: PlanConfig) => void }) {
  const { t } = useTranslation();
  const set = <K extends keyof PlanConfig>(k: K, v: PlanConfig[K]) => onChange({ ...value, [k]: v });
  const [monthly, setMonthly] = useState(toPounds(value.monthly));
  const [yearly, setYearly] = useState(toPounds(value.yearly));
  return (
    <Card className={cn("shadow-none", value.highlighted && "border-primary")}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          {value.nameAr || id}
          {value.highlighted && <Star className="size-4 fill-primary text-primary" />}
          {!value.visible && <Badge variant="secondary">{t("admin.plans.hidden")}</Badge>}
        </CardTitle>
        <CardDescription className="font-mono text-xs" dir="ltr">
          {id}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-nar`}>{t("admin.plans.nameAr")}</Label>
            <Input id={`${id}-nar`} value={value.nameAr} maxLength={40} onChange={(e) => set("nameAr", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-nen`}>{t("admin.plans.nameEn")}</Label>
            <Input id={`${id}-nen`} dir="ltr" value={value.nameEn} maxLength={40} onChange={(e) => set("nameEn", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-dar`}>{t("admin.plans.descAr")}</Label>
            <Input id={`${id}-dar`} value={value.descAr} maxLength={160} onChange={(e) => set("descAr", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-den`}>{t("admin.plans.descEn")}</Label>
            <Input id={`${id}-den`} dir="ltr" value={value.descEn} maxLength={160} onChange={(e) => set("descEn", e.target.value)} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor={`${id}-m`}>{t("admin.plans.monthly")}</Label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch
                  checked={value.monthly === null}
                  onCheckedChange={(on) => {
                    set("monthly", on ? null : toPiastres(monthly || "0"));
                  }}
                />
                {t("admin.plans.contactUs")}
              </label>
            </div>
            <Input
              id={`${id}-m`}
              type="number"
              min={0}
              step="0.01"
              disabled={value.monthly === null}
              value={value.monthly === null ? "" : monthly}
              onChange={(e) => {
                setMonthly(e.target.value);
                if (validPounds(e.target.value)) set("monthly", toPiastres(e.target.value));
              }}
            />
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor={`${id}-y`}>{t("admin.plans.yearly")}</Label>
              <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Switch checked={value.yearly === null} onCheckedChange={(on) => set("yearly", on ? null : toPiastres(yearly || "0"))} />
                {t("admin.plans.noYearly")}
              </label>
            </div>
            <Input
              id={`${id}-y`}
              type="number"
              min={0}
              step="0.01"
              disabled={value.yearly === null}
              value={value.yearly === null ? "" : yearly}
              onChange={(e) => {
                setYearly(e.target.value);
                if (validPounds(e.target.value)) set("yearly", toPiastres(e.target.value));
              }}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-par`}>{t("admin.plans.perksAr")}</Label>
            <Textarea
              id={`${id}-par`}
              rows={4}
              value={value.perksAr.join("\n")}
              onChange={(e) => set("perksAr", e.target.value.split("\n").slice(0, 12))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${id}-pen`}>{t("admin.plans.perksEn")}</Label>
            <Textarea
              id={`${id}-pen`}
              dir="ltr"
              rows={4}
              value={value.perksEn.join("\n")}
              onChange={(e) => set("perksEn", e.target.value.split("\n").slice(0, 12))}
            />
          </div>
          <p className="text-xs text-muted-foreground sm:col-span-2">{t("admin.plans.perksHint")}</p>
        </div>

        <div className="grid gap-x-6 sm:grid-cols-2">
          <div className="divide-y">
            <p className="pb-1 text-sm font-semibold">{t("admin.plans.features")}</p>
            {FEATURES.map((ft) => (
              <Row key={ft} label={t(`admin.plans.feature.${ft}`)}>
                <Switch checked={value.features[ft]} onCheckedChange={(on) => set("features", { ...value.features, [ft]: on })} />
              </Row>
            ))}
          </div>
          <div className="divide-y">
            <p className="pb-1 text-sm font-semibold">{t("admin.plans.limits")}</p>
            {LIMIT_KEYS.map((k) => (
              <Row key={k} label={t(`admin.plans.limit.${k}`)}>
                <Input
                  type="number"
                  min={0}
                  className="h-8 w-24"
                  placeholder={t("admin.plans.unlimited")}
                  value={value.limits[k] ?? ""}
                  onChange={(e) =>
                    set("limits", { ...value.limits, [k]: e.target.value === "" ? null : Math.max(0, Math.round(Number(e.target.value))) })
                  }
                  aria-label={t(`admin.plans.limit.${k}`)}
                />
              </Row>
            ))}
            <p className="pt-2 text-xs text-muted-foreground">{t("admin.plans.limitsHint")}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-6 border-t pt-4">
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={value.visible} onCheckedChange={(on) => set("visible", on)} />
            {t("admin.plans.visible")}
          </label>
          <label className="flex items-center gap-2 text-sm">
            <Switch checked={value.highlighted} onCheckedChange={(on) => set("highlighted", on)} />
            {t("admin.plans.highlighted")}
          </label>
        </div>
      </CardContent>
    </Card>
  );
}

export function Plans() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { form, setForm, submit, save, saved } = useSettingsForm();
  if (!form) return <FormSkeleton />;
  const setPlan = (id: PlanId, v: PlanConfig) => {
    let plans: PlanCatalog = { ...form.plans, [id]: v };
    // Only one plan is "most popular".
    if (v.highlighted && !form.plans[id].highlighted)
      plans = Object.fromEntries(PLAN_IDS.map((p) => [p, { ...plans[p], highlighted: p === id }])) as PlanCatalog;
    setForm({ ...form, plans });
  };
  const clean = (): PlatformSettings => ({
    ...form,
    plans: Object.fromEntries(
      PLAN_IDS.map((p) => [
        p,
        { ...form.plans[p], perksAr: form.plans[p].perksAr.map((x) => x.trim()).filter(Boolean), perksEn: form.plans[p].perksEn.map((x) => x.trim()).filter(Boolean) },
      ]),
    ) as PlanCatalog,
  });
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(clean());
      }}
    >
      <p className="rounded-lg bg-primary/5 p-3 text-sm">{t("admin.plans.where")}</p>
      <div className="grid gap-4 xl:grid-cols-2">
        {PLAN_IDS.map((id) => (
          <PlanCard key={id} id={id} value={form.plans[id]} onChange={(v) => setPlan(id, v)} />
        ))}
      </div>
      {save.error && <FormError text={errorText(save.error)!.message} />}
      <div className="sticky bottom-0 bg-background/90 pb-2 backdrop-blur">
        <SaveBar pending={save.isPending} saved={saved} />
      </div>
    </form>
  );
}

// ---------- users across the platform ----------

export function Users() {
  const { t } = useTranslation();
  const f = useFmt();
  const errorText = useErrorText();
  const { data: me } = useQuery(meQuery);
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const dq = useDebounced(q);
  const { data, isLoading } = useQuery(adminUsersQuery({ q: dq, page }));
  const setStatus = useSetUserStatus();
  const signOut = useSignOutUser();
  const [confirm, setConfirm] = useState<{ user: AdminUser; action: "disable" | "enable" | "signOut" } | null>(null);
  const [done, setDone] = useState<string | null>(null);
  useEffect(() => setPage(1), [dq]);
  const err = errorText(setStatus.error ?? signOut.error);

  const run = () => {
    if (!confirm) return;
    const { user, action } = confirm;
    setDone(null);
    if (action === "signOut") signOut.mutate(user.id, { onSuccess: (r) => setDone(t("admin.people.signedOut", { name: user.name, n: r.sessions })) });
    else setStatus.mutate({ id: user.id, status: action === "disable" ? "disabled" : "active" });
  };

  return (
    <Card className="shadow-none">
      <CardContent className="space-y-4">
        <SearchBox value={q} onChange={setQ} placeholder={t("admin.people.search")} />
        {err && <FormError text={err.message} />}
        {done && (
          <p role="status" className="flex items-center gap-1.5 text-sm text-success">
            <CheckCircle2 className="size-4" />
            {done}
          </p>
        )}
        {isLoading || !data ? (
          <TableSkeleton />
        ) : data.users.length === 0 ? (
          <Empty>{t("admin.people.none")}</Empty>
        ) : (
          <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("admin.people.user")}</TableHead>
                    <TableHead>{t("admin.account")}</TableHead>
                    <TableHead>{t("admin.status")}</TableHead>
                    <TableHead>{t("admin.people.lastSeen")}</TableHead>
                    <TableHead className="text-end">{t("admin.people.actions")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.users.map((u) => {
                    const self = u.id === me?.user.id;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <p className="font-medium">{u.name}</p>
                          <p className="text-xs text-muted-foreground" dir="ltr">
                            {u.email}
                          </p>
                        </TableCell>
                        <TableCell>
                          <p>{u.customer}</p>
                          <p className="text-xs text-muted-foreground">{t(`user.${u.role}`)}</p>
                        </TableCell>
                        <TableCell>
                          <Badge variant="secondary" className={u.status === "disabled" ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}>
                            {t(`admin.people.status.${u.status === "disabled" ? "disabled" : "active"}`)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{u.lastSeen ? f.dateTime(u.lastSeen) : "—"}</TableCell>
                        <TableCell>
                          <div className="flex justify-end gap-1">
                            <Button variant="ghost" size="sm" disabled={self} onClick={() => setConfirm({ user: u, action: "signOut" })}>
                              <LogOut />
                              <span className="hidden lg:inline">{t("admin.people.signOut")}</span>
                            </Button>
                            {u.status === "disabled" ? (
                              <Button variant="ghost" size="sm" disabled={self} onClick={() => setConfirm({ user: u, action: "enable" })}>
                                <UserCheck />
                                <span className="hidden lg:inline">{t("admin.people.enable")}</span>
                              </Button>
                            ) : (
                              <Button variant="ghost" size="sm" className="text-destructive" disabled={self} onClick={() => setConfirm({ user: u, action: "disable" })}>
                                <UserX />
                                <span className="hidden lg:inline">{t("admin.people.disable")}</span>
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <Pager page={page} total={data.total} pageSize={data.pageSize} onPage={setPage} />
          </>
        )}
      </CardContent>
      <AlertDialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirm && t(`admin.people.confirm.${confirm.action}`, { name: confirm.user.name })}</AlertDialogTitle>
            <AlertDialogDescription>{confirm && t(`admin.people.confirmHint.${confirm.action}`)}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction className={confirm?.action === "disable" ? "bg-destructive text-white hover:bg-destructive/90" : undefined} onClick={run}>
              {confirm && t(`admin.people.${confirm.action}`)}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---------- store: product prices and fees ----------

function ProductRow({ p }: { p: AdminProduct }) {
  const { t } = useTranslation();
  const f = useFmt();
  const errorText = useErrorText();
  const save = useSaveProduct();
  const [price, setPrice] = useState(toPounds(p.price));
  const [active, setActive] = useState(p.active);
  const [saved, setSaved] = useState(false);
  const dirty = toPiastres(price) !== p.price || active !== p.active;
  const ok = validPounds(price) && toPiastres(price) >= 100;
  return (
    <TableRow>
      <TableCell>
        <p className="font-medium">{t(`store.products.${p.id}.name`)}</p>
        <p className="text-xs text-muted-foreground">
          {p.price !== p.defaultPrice ? t("admin.store.default", { v: f.money(p.defaultPrice) }) : t("admin.store.isDefault")}
        </p>
        {save.error && <p className="text-xs text-destructive">{errorText(save.error)!.message}</p>}
      </TableCell>
      <TableCell>
        <Input
          type="number"
          min={1}
          step="0.01"
          className="h-9 w-28"
          value={price}
          onChange={(e) => {
            setPrice(e.target.value);
            setSaved(false);
          }}
          aria-label={t("admin.store.price")}
          aria-invalid={!ok || undefined}
        />
      </TableCell>
      <TableCell>
        <Switch
          checked={active}
          onCheckedChange={(v) => {
            setActive(v);
            setSaved(false);
          }}
          aria-label={t("admin.store.active")}
        />
      </TableCell>
      <TableCell className="text-end">
        {saved && !dirty ? (
          <CheckCircle2 className="ms-auto size-4 text-success" />
        ) : (
          <Button size="sm" variant="outline" disabled={!dirty || !ok || save.isPending} onClick={() => save.mutate({ id: p.id, price: toPiastres(price), active }, { onSuccess: () => setSaved(true) })}>
            {t("common.save")}
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}

function PoundsField({ id, label, value, onChange, hint }: { id: string; label: string; value: number; onChange: (p: number) => void; hint?: string }) {
  const [v, setV] = useState(toPounds(value));
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="number"
        min={0}
        step="0.01"
        value={v}
        onChange={(e) => {
          setV(e.target.value);
          if (validPounds(e.target.value)) onChange(toPiastres(e.target.value));
        }}
      />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

function NumberField({ id, label, value, onChange, hint }: { id: string; label: string; value: number; onChange: (n: number) => void; hint?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} type="number" min={0} value={value} onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value) || 0)))} />
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StoreAdmin() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { data: products } = useQuery(adminProductsQuery);
  const { form, setForm, submit, save, saved } = useSettingsForm();
  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>{t("admin.store.products")}</CardTitle>
          <CardDescription>{t("admin.store.productsHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          {!products ? (
            <TableSkeleton />
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("admin.store.product")}</TableHead>
                    <TableHead>{t("admin.store.price")}</TableHead>
                    <TableHead>{t("admin.store.active")}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {products.map((p) => (
                    <ProductRow key={`${p.id}-${p.updatedAt}`} p={p} />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>{t("admin.store.fees")}</CardTitle>
          <CardDescription>{t("admin.store.feesHint")}</CardDescription>
        </CardHeader>
        <CardContent>
          {!form ? (
            <FormSkeleton />
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                submit(form);
              }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <PoundsField id="shipping" label={t("admin.store.shipping")} value={form.store.shipping} onChange={(v) => setForm({ ...form, store: { ...form.store, shipping: v } })} />
                <PoundsField id="designFee" label={t("admin.store.designFee")} value={form.store.designFee} onChange={(v) => setForm({ ...form, store: { ...form.store, designFee: v } })} />
                <NumberField
                  id="designFreeFrom"
                  label={t("admin.store.designFreeFrom")}
                  hint={t("admin.store.piecesHint")}
                  value={form.store.designFreeFrom}
                  onChange={(v) => setForm({ ...form, store: { ...form.store, designFreeFrom: v } })}
                />
                <div />
                <NumberField id="bulkPercent" label={t("admin.store.bulkPercent")} value={form.store.bulkPercent} onChange={(v) => setForm({ ...form, store: { ...form.store, bulkPercent: v } })} />
                <NumberField
                  id="bulkFrom"
                  label={t("admin.store.bulkFrom")}
                  hint={t("admin.store.piecesHint")}
                  value={form.store.bulkFrom}
                  onChange={(v) => setForm({ ...form, store: { ...form.store, bulkFrom: v } })}
                />
              </div>
              {save.error && <FormError text={errorText(save.error)!.message} />}
              <SaveBar pending={save.isPending} saved={saved} />
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ---------- system status ----------

export function System() {
  const { t } = useTranslation();
  const f = useFmt();
  const { data, isLoading, refetch, isFetching } = useQuery(adminSystemQuery);
  if (isLoading || !data) return <FormSkeleton />;
  const integrations = Object.entries(data.integrations) as [keyof typeof data.integrations, boolean][];
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>{t("admin.system.integrations")}</CardTitle>
          <CardDescription>{t("admin.system.integrationsHint")}</CardDescription>
        </CardHeader>
        <CardContent className="divide-y">
          {integrations.map(([k, on]) => (
            <Row key={k} label={t(`admin.system.int.${k}`)} hint={on ? undefined : t(`admin.system.missing.${k}`)}>
              {on ? (
                <span className="flex items-center gap-1.5 text-sm text-success">
                  <CheckCircle2 className="size-4" />
                  {t("admin.system.on")}
                </span>
              ) : (
                <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                  <XCircle className="size-4" />
                  {t("admin.system.off")}
                </span>
              )}
            </Row>
          ))}
        </CardContent>
      </Card>
      <Card className="shadow-none">
        <CardHeader className="flex items-center justify-between">
          <CardTitle>{t("admin.system.health")}</CardTitle>
          <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={isFetching}>
            {t("admin.system.refresh")}
          </Button>
        </CardHeader>
        <CardContent className="divide-y">
          <Row label={t("admin.system.database")}>
            <span className={cn("flex items-center gap-1.5 text-sm", data.database.ok ? "text-success" : "text-destructive")}>
              <Database className="size-4" />
              {data.database.ok ? t("admin.system.dbOk", { ms: f.n(data.database.ms) }) : t("admin.system.dbDown")}
            </span>
          </Row>
          <Row label={t("admin.system.lastAlert")}>
            <span className="text-sm text-muted-foreground">{data.lastAlertAt ? f.dateTime(data.lastAlertAt) : "—"}</span>
          </Row>
          <Row label={t("admin.system.lastGoogle")}>
            <span className="text-sm text-muted-foreground">{data.lastGoogleSyncAt ? f.dateTime(data.lastGoogleSyncAt) : "—"}</span>
          </Row>
          <Row label={t("admin.system.admins")} hint={t("admin.system.adminsHint")}>
            <span className="text-sm font-medium tabular-nums">{f.n(data.admins)}</span>
          </Row>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------- announcements ----------

export function Announcements() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const send = useAnnounce();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"all" | "one">("all");
  const [account, setAccount] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [sent, setSent] = useState<number | null>(null);
  const ready = title.trim().length >= 3 && body.trim().length >= 3 && (audience === "all" || !!account);
  return (
    <Card className="max-w-2xl shadow-none">
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            setSent(null);
            setConfirm(true);
          }}
        >
          <div className="space-y-1.5">
            <Label htmlFor="ann-title">{t("admin.announce.title")}</Label>
            <Input id="ann-title" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ann-body">{t("admin.announce.body")}</Label>
            <Textarea id="ann-body" rows={4} value={body} maxLength={1000} onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label>{t("admin.announce.to")}</Label>
            <RadioGroup value={audience} onValueChange={(v) => setAudience(v as "all" | "one")} className="flex gap-6">
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="all" />
                {t("admin.announce.all")}
              </label>
              <label className="flex items-center gap-2 text-sm">
                <RadioGroupItem value="one" />
                {t("admin.announce.one")}
              </label>
            </RadioGroup>
            {audience === "one" && <AccountPicker value={account} onChange={setAccount} />}
          </div>
          <p className="text-xs text-muted-foreground">{t("admin.announce.hint")}</p>
          {send.error && <FormError text={errorText(send.error)!.message} />}
          {sent !== null && (
            <p role="status" className="flex items-center gap-1.5 text-sm text-success">
              <CheckCircle2 className="size-4" />
              {t("admin.announce.sent", { n: sent })}
            </p>
          )}
          <Button type="submit" disabled={!ready || send.isPending}>
            <Megaphone />
            {t("admin.announce.review")}
          </Button>
        </form>
      </CardContent>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{audience === "all" ? t("admin.announce.confirmAll") : t("admin.announce.confirmOne", { name: account?.name })}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 rounded-lg border p-3 text-start">
                <p className="font-semibold text-foreground">{title}</p>
                <p className="whitespace-pre-line">{body}</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                send.mutate(
                  { title: title.trim(), body: body.trim(), customerId: audience === "one" ? account!.id : null },
                  {
                    onSuccess: (r) => {
                      setSent(r.recipients);
                      setTitle("");
                      setBody("");
                    },
                  },
                )
              }
            >
              <Send />
              {t("admin.announce.send")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

// ---------- platform settings ----------

export function PlatformSettingsPage() {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { form, setForm, submit, save, saved } = useSettingsForm();
  if (!form) return <FormSkeleton />;
  const err = errorText(save.error);
  return (
    <form
      className="max-w-2xl space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit(form);
      }}
    >
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>{t("admin.settings.access")}</CardTitle>
        </CardHeader>
        <CardContent className="divide-y">
          <Row label={t("admin.settings.signupsOpen")} hint={t("admin.settings.signupsHint")}>
            <Switch checked={form.signupsOpen} onCheckedChange={(v) => setForm({ ...form, signupsOpen: v })} aria-label={t("admin.settings.signupsOpen")} />
          </Row>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>{t("admin.settings.banner")}</CardTitle>
          <CardDescription>{t("admin.settings.bannerHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <Input value={form.banner.text} maxLength={200} placeholder={t("admin.settings.bannerPh")} onChange={(e) => setForm({ ...form, banner: { ...form.banner, text: e.target.value } })} aria-label={t("admin.settings.banner")} />
          <Select value={form.banner.tone} onValueChange={(v) => setForm({ ...form, banner: { ...form.banner, tone: v as "info" | "warning" } })}>
            <SelectTrigger className="w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="info">{t("admin.settings.tone.info")}</SelectItem>
              <SelectItem value="warning">{t("admin.settings.tone.warning")}</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle>{t("admin.settings.contact")}</CardTitle>
          <CardDescription>{t("admin.settings.contactHint")}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="wa">{t("admin.settings.whatsapp")}</Label>
            <Input id="wa" dir="ltr" placeholder="+201000000000" value={form.support.whatsapp} onChange={(e) => setForm({ ...form, support: { ...form.support, whatsapp: e.target.value } })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="se">{t("admin.settings.email")}</Label>
            <Input id="se" dir="ltr" type="email" placeholder="support@example.com" value={form.support.email} onChange={(e) => setForm({ ...form, support: { ...form.support, email: e.target.value } })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="terms">{t("admin.settings.terms")}</Label>
            <Input id="terms" dir="ltr" placeholder="https://" value={form.links.terms} onChange={(e) => setForm({ ...form, links: { ...form.links, terms: e.target.value } })} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="privacy">{t("admin.settings.privacy")}</Label>
            <Input id="privacy" dir="ltr" placeholder="https://" value={form.links.privacy} onChange={(e) => setForm({ ...form, links: { ...form.links, privacy: e.target.value } })} />
          </div>
        </CardContent>
      </Card>
      {err && <FormError text={err.message} />}
      <SaveBar pending={save.isPending} saved={saved} />
    </form>
  );
}
