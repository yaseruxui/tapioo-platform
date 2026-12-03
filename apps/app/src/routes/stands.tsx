import { useQuery } from "@tanstack/react-query";
import { STAND_TYPES, type StandBody, type StandType } from "@tapioo/shared";
import { BarChart3, Check, Copy, Download, Gauge, Link2, Loader2, MapPin, MoreHorizontal, Nfc, Pencil, Plus, QrCode, Radio, Trash2, Trophy } from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import { Bars, Tile, Timeline } from "@/components/survey/AnalyticsTab";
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { membersQuery } from "@/lib/account";
import { meQuery } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { standAnalyticsQuery, standsQuery, standUrl, useDeleteStand, useSaveStand, useToggleStand, type Stand } from "@/lib/stands";
import { surveysQuery, todayIn, zonedDayStart } from "@/lib/surveys";
import { cn } from "@/lib/utils";

export function StandsPage() {
  const { t } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const isOwner = me?.user.role === "owner";
  const [editing, setEditing] = useState<Stand | "new" | null>(null);
  const [tab, setTab] = useState("list");

  return (
    <Page>
      <PageHeader
        title={t("nav.stands")}
        description={t("stands.subtitle")}
        action={
          isOwner && (
            <Button size="lg" onClick={() => setEditing("new")}>
              <Plus />
              {t("stands.new")}
            </Button>
          )
        }
      />
      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="mb-4">
          <TabsTrigger value="list" className="px-4">
            <Radio />
            {t("stands.tabs.list")}
          </TabsTrigger>
          <TabsTrigger value="stats" className="px-4">
            <BarChart3 />
            {t("stands.tabs.stats")}
          </TabsTrigger>
        </TabsList>
        <TabsContent value="list">
          <StandsList onEdit={setEditing} onNew={() => setEditing("new")} isOwner={isOwner} />
        </TabsContent>
        <TabsContent value="stats">
          <StandsStats />
        </TabsContent>
      </Tabs>
      <StandSheet value={editing} onClose={() => setEditing(null)} />
    </Page>
  );
}

const TYPE_ICON: Record<StandType, typeof Nfc> = { nfc_card: Nfc, table_stand: QrCode, sticker: QrCode, wall_sign: QrCode };

// ---------- list ----------

function StandsList({ onEdit, onNew, isOwner }: { onEdit: (s: Stand) => void; onNew: () => void; isOwner: boolean }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: stands, isLoading } = useQuery(standsQuery);
  const toggle = useToggleStand();
  const [qrFor, setQrFor] = useState<Stand | null>(null);
  const [deleting, setDeleting] = useState<Stand | null>(null);
  const tz = me?.customer.timezone ?? "Africa/Cairo";

  if (isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (!stands?.length)
    return (
      <Card className="items-center gap-3 px-6 py-14 text-center shadow-none">
        <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Nfc className="size-7" />
        </div>
        <h2 className="text-lg font-semibold">{t("stands.emptyTitle")}</h2>
        <p className="max-w-md text-sm text-muted-foreground">{t("stands.emptyHint")}</p>
        {isOwner && (
          <Button className="mt-2" onClick={onNew}>
            <Plus />
            {t("stands.new")}
          </Button>
        )}
      </Card>
    );

  const destination = (s: Stand) =>
    s.destinationType === "url" ? (
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        <Link2 className="size-3.5 shrink-0" />
        <span className="truncate" dir="ltr">
          {s.destinationUrl?.replace(/^https?:\/\//, "")}
        </span>
      </span>
    ) : (
      <span className="truncate">{s.surveyName ?? <span className="text-warning">{t("stands.noSurvey")}</span>}</span>
    );

  return (
    <>
      <Card className="gap-0 overflow-hidden py-0 shadow-none">
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-5">{t("stands.cols.stand")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("stands.cols.destination")}</TableHead>
                <TableHead className="hidden lg:table-cell">{t("stands.cols.location")}</TableHead>
                <TableHead className="text-end">{t("stands.cols.reads")}</TableHead>
                <TableHead className="hidden sm:table-cell">{t("stands.cols.status")}</TableHead>
                <TableHead className="w-12 pe-4">
                  <span className="sr-only">{t("common.actions")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {stands.map((s) => {
                const Icon = TYPE_ICON[s.type];
                return (
                  <TableRow key={s.id} className={cn(!s.active && "opacity-60")}>
                    <TableCell className="ps-5">
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Icon className="size-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium">{s.name}</p>
                          <p className="truncate text-xs text-muted-foreground">
                            {t(`stands.types.${s.type}`)} · <span dir="ltr" className="font-mono">{s.code}</span>
                          </p>
                          <div className="mt-0.5 max-w-52 text-xs md:hidden">{destination(s)}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden max-w-56 md:table-cell">{destination(s)}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <div className="text-sm">{s.location ?? <span className="text-muted-foreground">—</span>}</div>
                      {s.holderName && <div className="text-xs text-muted-foreground">{t("stands.holder", { name: s.holderName })}</div>}
                    </TableCell>
                    <TableCell className="text-end" title={s.lastReadAt ? t("stands.lastRead", { at: formatDateTime(s.lastReadAt, tz, i18n.language) }) : undefined}>
                      <div className="font-semibold tabular-nums">{s.reads30}</div>
                      <div className="text-xs text-muted-foreground">{t("stands.last30")}</div>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Switch checked={s.active} onCheckedChange={(active) => toggle.mutate({ id: s.id, active })} aria-label={t("stands.activeLabel")} />
                    </TableCell>
                    <TableCell className="pe-4">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={t("common.actions")}>
                            <MoreHorizontal />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onSelect={() => setQrFor(s)}>
                            <QrCode />
                            {t("stands.links")}
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => onEdit(s)}>
                            <Pencil />
                            {t("stands.edit")}
                          </DropdownMenuItem>
                          <DropdownMenuItem className="sm:hidden" onSelect={() => toggle.mutate({ id: s.id, active: !s.active })}>
                            <Radio />
                            {s.active ? t("stands.disable") : t("stands.enable")}
                          </DropdownMenuItem>
                          {isOwner && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(s)}>
                                <Trash2 />
                                {t("common.delete")}
                              </DropdownMenuItem>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      </Card>
      <LinksDialog stand={qrFor} onClose={() => setQrFor(null)} />
      <DeleteDialog stand={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}

function CopyRow({ label, value, icon: Icon }: { label: string; value: string; icon: typeof Nfc }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Icon className="size-4 text-muted-foreground" />
        {label}
      </p>
      <div className="flex gap-2">
        <Input readOnly value={value} dir="ltr" className="h-10 font-mono text-sm" onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-10 shrink-0"
          aria-label={t("share.copy")}
          onClick={() =>
            void navigator.clipboard
              .writeText(value)
              .then(() => {
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              })
              .catch(() => undefined)
          }
        >
          {copied ? <Check className="text-success" /> : <Copy />}
        </Button>
      </div>
    </div>
  );
}

/** The fixed links to program on the NFC chip and print as QR. They never change, whatever the destination. */
function LinksDialog({ stand, onClose }: { stand: Stand | null; onClose: () => void }) {
  const { t } = useTranslation();
  const [qr, setQr] = useState<string | null>(null);
  const qrLink = stand ? standUrl(stand.code, "qr") : "";
  useEffect(() => {
    if (!stand) return setQr(null);
    void QRCode.toDataURL(qrLink, { width: 800, margin: 2, errorCorrectionLevel: "M" }).then(setQr);
  }, [stand, qrLink]);
  return (
    <Dialog open={!!stand} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t("stands.linksTitle", { name: stand?.name })}</DialogTitle>
          <DialogDescription>{t("stands.linksHint")}</DialogDescription>
        </DialogHeader>
        {stand && (
          <div className="space-y-4">
            <CopyRow label={t("stands.nfcLink")} value={standUrl(stand.code, "nfc")} icon={Nfc} />
            <div className="flex flex-col items-center gap-3 rounded-xl border bg-muted/30 p-4">
              {qr ? <img src={qr} alt={t("share.qrAlt")} className="size-48 rounded-lg bg-white p-1" /> : <div className="size-48" />}
              <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                {qrLink}
              </p>
              <Button asChild variant="secondary" size="sm" disabled={!qr}>
                <a href={qr ?? undefined} download={`${stand.code}-qr.png`}>
                  <Download />
                  {t("share.downloadQr")}
                </a>
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function DeleteDialog({ stand, onClose }: { stand: Stand | null; onClose: () => void }) {
  const { t } = useTranslation();
  const del = useDeleteStand();
  return (
    <AlertDialog open={!!stand} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("stands.deleteTitle", { name: stand?.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("stands.deleteDesc")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={del.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (stand) del.mutate(stand.id, { onSuccess: onClose });
            }}
          >
            {t("common.delete")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- editor ----------

type Draft = { name: string; type: StandType; destinationType: "survey" | "url"; surveyId: string; destinationUrl: string; location: string; holderId: string };
const NONE = "none";

function StandSheet({ value, onClose }: { value: Stand | "new" | null; onClose: () => void }) {
  const { i18n } = useTranslation();
  return (
    <Sheet open={!!value} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side={i18n.language === "ar" ? "left" : "right"} className="w-full gap-0 sm:max-w-lg">
        {value && <StandEditor key={value === "new" ? "new" : value.id} stand={value === "new" ? null : value} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function StandEditor({ stand, onClose }: { stand: Stand | null; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { data: surveys } = useQuery(surveysQuery);
  const { data: members } = useQuery(membersQuery);
  const save = useSaveStand();
  const [d, setD] = useState<Draft>({
    name: stand?.name ?? "",
    type: stand?.type ?? "table_stand",
    destinationType: stand?.destinationType ?? "survey",
    surveyId: stand?.surveyId ?? "",
    destinationUrl: stand?.destinationUrl ?? "",
    location: stand?.location ?? "",
    holderId: stand?.holderId ?? NONE,
  });
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const err = errorText(save.error);
  const fieldErr = (f: string) => (err?.field === f ? err.message : undefined);
  const launched = surveys?.surveys.filter((s) => s.status !== "DRAFT") ?? [];

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const body: StandBody = {
      name: d.name.trim(),
      type: d.type,
      destinationType: d.destinationType,
      surveyId: d.destinationType === "survey" ? d.surveyId || null : null,
      destinationUrl: d.destinationType === "url" ? d.destinationUrl.trim() : null,
      location: d.location.trim() || null,
      holderId: d.holderId === NONE ? null : d.holderId,
    };
    save.mutate({ id: stand?.id, body }, { onSuccess: onClose });
  };
  const invalid = d.name.trim().length < 2 || (d.destinationType === "survey" ? !d.surveyId : !/^https?:\/\/\S+\.\S+/.test(d.destinationUrl.trim()));

  return (
    <form onSubmit={submit} className="flex h-full flex-col" noValidate>
      <SheetHeader className="border-b">
        <SheetTitle>{stand ? t("stands.edit") : t("stands.new")}</SheetTitle>
        <SheetDescription>{stand ? t("stands.editDesc") : t("stands.newDesc")}</SheetDescription>
      </SheetHeader>
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <Field id="st-name" label={t("stands.fields.name")} placeholder={t("stands.fields.namePlaceholder")} value={d.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} error={fieldErr("name")} />
        <div className="space-y-2">
          <Label>{t("stands.fields.type")}</Label>
          <Select value={d.type} onValueChange={(v) => set({ type: v as StandType })}>
            <SelectTrigger className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STAND_TYPES.map((ty) => (
                <SelectItem key={ty} value={ty}>
                  {t(`stands.types.${ty}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <section className="space-y-3">
          <Label>{t("stands.fields.destination")}</Label>
          <RadioGroup value={d.destinationType} onValueChange={(v) => set({ destinationType: v as Draft["destinationType"] })} className="grid grid-cols-2 gap-2">
            {(["survey", "url"] as const).map((v) => (
              <Label key={v} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                <RadioGroupItem value={v} />
                {t(`stands.dest.${v}`)}
              </Label>
            ))}
          </RadioGroup>
          {d.destinationType === "survey" ? (
            <>
              <Select value={d.surveyId} onValueChange={(v) => set({ surveyId: v })}>
                <SelectTrigger className="h-11 w-full" aria-invalid={!!fieldErr("surveyId")}>
                  <SelectValue placeholder={t("stands.pickSurvey")} />
                </SelectTrigger>
                <SelectContent>
                  {launched.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!launched.length && <p className="text-xs text-warning">{t("stands.noLaunched")}</p>}
            </>
          ) : (
            <Field id="st-url" dir="ltr" type="url" label={t("stands.fields.url")} hint={t("stands.urlHint")} placeholder="https://" value={d.destinationUrl} onChange={(e) => set({ destinationUrl: e.target.value })} error={fieldErr("destinationUrl")} />
          )}
          {stand && <p className="text-xs text-muted-foreground">{t("stands.noReprint")}</p>}
        </section>

        <Field id="st-location" label={t("stands.fields.location")} hint={t("common.optional")} placeholder={t("stands.fields.locationPlaceholder")} value={d.location} onChange={(e) => set({ location: e.target.value })} maxLength={120} />
        <div className="space-y-2">
          <Label>{t("stands.fields.holder")}</Label>
          <Select value={d.holderId} onValueChange={(v) => set({ holderId: v })}>
            <SelectTrigger className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>{t("stands.noHolder")}</SelectItem>
              {members?.map((m) => (
                <SelectItem key={m.id} value={m.id}>
                  {m.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
      <SheetFooter className="border-t">
        {err && !["name", "destinationUrl"].includes(err.field ?? "") && <FormError text={err.message} />}
        <div className="flex gap-2">
          <Button type="submit" className="flex-1" disabled={invalid || save.isPending}>
            {save.isPending ? <Loader2 className="animate-spin" /> : <Check />}
            {stand ? t("stands.save") : t("stands.create")}
          </Button>
          <Button type="button" variant="outline" onClick={onClose}>
            {t("common.cancel")}
          </Button>
        </div>
      </SheetFooter>
    </form>
  );
}

// ---------- stats ----------

const RANGES = [7, 30, 90, 365] as const;

function StandsStats() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const range = { from: zonedDayStart(todayIn(tz, days - 1), tz), to: zonedDayStart(todayIn(tz), tz, true) };
  const { data, isLoading } = useQuery({ ...standAnalyticsQuery(range), enabled: !!me });

  return (
    <div className="space-y-4">
      <Select value={String(days)} onValueChange={(v) => setDays(Number(v) as typeof days)}>
        <SelectTrigger className="w-44 bg-card" aria-label={t("analytics.range")}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {RANGES.map((r) => (
            <SelectItem key={r} value={String(r)}>
              {t("stands.lastDays", { count: r })}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {isLoading || !data ? (
        <Skeleton className="h-72 w-full rounded-xl" />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Tile label={t("stands.stats.total")} value={data.total} icon={Radio} />
            <Tile label={t("stands.stats.active")} value={`${data.activeStands}/${data.standsCount}`} icon={Nfc} />
            <Tile label={t("stands.stats.avg")} value={data.avgPerDay} icon={Gauge} />
            <Tile label={t("stands.stats.top")} value={<span className="block truncate text-xl">{data.top?.name ?? "—"}</span>} sub={data.top && <p className="text-xs text-muted-foreground">{t("stands.readsCount", { count: data.top.reads })}</p>} icon={Trophy} />
          </div>
          <Card className="shadow-none">
            <CardHeader>
              <CardTitle className="text-base">{t("stands.stats.timeline")}</CardTitle>
            </CardHeader>
            <CardContent>
              <Timeline data={data.timeline} tz={tz} lang={i18n.language} />
            </CardContent>
          </Card>
          <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="text-base">{t("stands.stats.byStand")}</CardTitle>
              </CardHeader>
              <CardContent>
                {data.ranking.length ? (
                  <Bars
                    rows={data.ranking.map((r) => ({
                      key: r.id,
                      label: (
                        <span className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate">{r.name}</span>
                          {r.location && (
                            <span className="hidden items-center gap-0.5 text-xs text-muted-foreground sm:flex">
                              <MapPin className="size-3" />
                              {r.location}
                            </span>
                          )}
                          {!r.active && <Badge variant="secondary">{t("stands.off")}</Badge>}
                        </span>
                      ),
                      count: r.reads,
                    }))}
                  />
                ) : (
                  <p className="text-sm text-muted-foreground">{t("stands.emptyTitle")}</p>
                )}
              </CardContent>
            </Card>
            <Card className="shadow-none">
              <CardHeader>
                <CardTitle className="text-base">{t("stands.stats.byChannel")}</CardTitle>
              </CardHeader>
              <CardContent>
                <Bars rows={(["nfc", "qr", "link"] as const).map((ch) => ({ key: ch, label: t(`stands.channels.${ch}`), count: data.channels[ch] ?? 0 }))} />
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
