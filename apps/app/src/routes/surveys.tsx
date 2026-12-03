import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import type { SurveyStatus, SurveyType } from "@tapioo/shared";
import { CREATABLE_SURVEY_TYPES } from "@tapioo/shared";
import {
  BarChart3,
  ClipboardList,
  Copy,
  Loader2,
  Mail,
  MapPin,
  MessageSquareText,
  MoreHorizontal,
  Nfc,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Share2,
  Sparkles,
  Star,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import { useLocalePath } from "@/components/Shell";
import { ShareDialog } from "@/components/survey/ShareDialog";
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
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { meQuery } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import {
  surveyQuery,
  surveysQuery,
  useCreateSurvey,
  useDeleteSurvey,
  usePinSurvey,
  useSurveyAction,
  type SurveySummary,
} from "@/lib/surveys";
import { cn } from "@/lib/utils";

export const TYPE_META: Record<SurveyType, { icon: LucideIcon; tone: string; ai?: boolean }> = {
  BASIC: { icon: ClipboardList, tone: "bg-primary/10 text-primary" },
  GMB_STANDARD: { icon: MapPin, tone: "bg-success/10 text-success" },
  GMB_INTEGRATION: { icon: MessageSquareText, tone: "bg-[#4536f1]/10 text-[#4536f1]", ai: true },
  EMAIL: { icon: Mail, tone: "bg-warning/10 text-warning" },
};

export function StatusBadge({ status }: { status: SurveyStatus }) {
  const { t } = useTranslation();
  const cls = {
    DRAFT: "bg-muted text-muted-foreground",
    LAUNCHING: "bg-success/10 text-success",
    COMPLETE: "bg-primary/10 text-primary",
  }[status];
  return (
    <Badge variant="secondary" className={cn("gap-1.5 font-medium", cls)}>
      {status === "LAUNCHING" && <span className="size-1.5 rounded-full bg-success" />}
      {t(`surveys.status.${status}`)}
    </Badge>
  );
}

function StatCard({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string | null; tone: string }) {
  const { t } = useTranslation();
  return (
    <Card className="gap-3 py-5 shadow-none">
      <CardContent className="flex flex-col items-start gap-3 px-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
        <div className={`grid size-10 shrink-0 place-items-center rounded-xl sm:size-11 ${tone}`}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p
            className={cn("font-display text-2xl font-bold tabular-nums", value === null && "text-foreground/40")}
            title={value === null ? t("common.noData") : undefined}
          >
            {value ?? "—"}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

/** Type picker + name. Opens the editor once created. */
function CreateDialog({ open, onOpenChange, initialType }: { open: boolean; onOpenChange: (o: boolean) => void; initialType: SurveyType }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { to } = useLocalePath();
  const create = useCreateSurvey();
  const errorText = useErrorText();
  const [type, setType] = useState<SurveyType>(initialType);
  const [name, setName] = useState("");
  const [lastInitial, setLastInitial] = useState(initialType);
  if (lastInitial !== initialType) {
    setLastInitial(initialType);
    setType(initialType);
  }
  const err = errorText(create.error);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    create.mutate(
      { type, name: name.trim() },
      {
        onSuccess: (s) => {
          onOpenChange(false);
          setName("");
          void navigate({ href: to(`/surveys/${s.id}`) });
        },
      },
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <form onSubmit={submit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{t("surveys.create")}</DialogTitle>
            <DialogDescription>{t("surveys.createHint")}</DialogDescription>
          </DialogHeader>
          <div role="radiogroup" className="grid gap-3 sm:grid-cols-2">
            {(Object.keys(TYPE_META) as SurveyType[]).map((key) => {
              const { icon: Icon, tone, ai } = TYPE_META[key];
              const available = CREATABLE_SURVEY_TYPES.includes(key);
              const linked = key === "GMB_INTEGRATION";
              const selected = type === key;
              return (
                <button
                  key={key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  disabled={!available && !linked}
                  onClick={() => (linked ? void navigate({ href: to("/google-reviews") }) : setType(key))}
                  className={cn(
                    "flex items-start gap-3 rounded-xl border p-3.5 text-start transition",
                    selected ? "border-primary bg-primary/[0.04] ring-1 ring-primary" : "hover:border-primary/40",
                    !available && !linked && "cursor-not-allowed opacity-60",
                  )}
                >
                  <div className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone}`}>
                    <Icon className="size-4.5" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <p className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                      {t(`surveys.types.${key}`)}
                      {ai && (
                        <Badge variant="secondary" className="h-5 gap-1 bg-[#4536f1]/10 px-1.5 text-[#4536f1]">
                          <Sparkles className="size-3" />
                          AI
                        </Badge>
                      )}
                    </p>
                    <p className="text-xs leading-relaxed text-muted-foreground">{t(`surveys.types.${key}_hint`)}</p>
                    {linked ? (
                      <p className="text-xs font-medium text-primary">{t("surveys.types.GMB_INTEGRATION_open")}</p>
                    ) : (
                      !available && <p className="text-xs font-medium text-warning">{t(`surveys.types.${key}_needs`)}</p>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
          <div className="space-y-2">
            <Label htmlFor="survey-name">{t("surveys.name")}</Label>
            <Input
              id="survey-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("surveys.namePlaceholder")}
              maxLength={120}
              required
              minLength={2}
              className="h-11"
              autoFocus
            />
          </div>
          {err && <FormError text={err.message} />}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={create.isPending || name.trim().length < 2}>
              {create.isPending && <Loader2 className="animate-spin" />}
              {t("surveys.createAndEdit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Opens the share dialog for a launched survey; loads the code on demand. */
function ShareFor({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const { data } = useQuery(surveyQuery(id));
  if (!data?.shareCode) return null;
  return <ShareDialog code={data.shareCode} name={name} open onOpenChange={(o) => !o && onClose()} />;
}

function RowActions({ s, canEdit, onShare, onDelete }: { s: SurveySummary; canEdit: boolean; onShare: () => void; onDelete: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { to } = useLocalePath();
  const pin = usePinSurvey();
  const dup = useSurveyAction(s.id, "duplicate");
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="size-8" aria-label={t("common.actions")}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-48">
        <DropdownMenuItem onSelect={() => void navigate({ href: to(`/surveys/${s.id}`) })}>
          <Pencil />
          {canEdit ? t("common.edit") : t("common.view")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={s.status === "DRAFT"} onSelect={onShare}>
          <Share2 />
          {t("share.title")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void navigate({ href: to(`/surveys/${s.id}?tab=results`) })}>
          <BarChart3 />
          {t("editor.tabs.results")}
        </DropdownMenuItem>
        {canEdit && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => pin.mutate(s.id)}>
              {s.pinned ? <PinOff /> : <Pin />}
              {s.pinned ? t("surveys.unpin") : t("surveys.pin")}
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => dup.mutate()}>
              <Copy />
              {t("surveys.duplicate")}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={onDelete}>
              <Trash2 />
              {t("common.delete")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Filter = "all" | "active" | "draft" | "complete";
const FILTER_STATUS: Record<Filter, SurveyStatus | null> = { all: null, active: "LAUNCHING", draft: "DRAFT", complete: "COMPLETE" };

export function SurveysPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { to } = useLocalePath();
  const { data: me } = useQuery(meQuery);
  const { data, isLoading } = useQuery(surveysQuery);
  const del = useDeleteSurvey();
  const [createOpen, setCreateOpen] = useState(false);
  const [createType, setCreateType] = useState<SurveyType>("BASIC");
  const [filter, setFilter] = useState<Filter>("all");
  const [sharing, setSharing] = useState<SurveySummary | null>(null);
  const [deleting, setDeleting] = useState<SurveySummary | null>(null);
  const canEdit = me?.user.role === "owner";
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const lang = i18n.language;

  const surveys = data?.surveys ?? [];
  const counts: Record<Filter, number> = {
    all: surveys.length,
    active: surveys.filter((s) => s.status === "LAUNCHING").length,
    draft: surveys.filter((s) => s.status === "DRAFT").length,
    complete: surveys.filter((s) => s.status === "COMPLETE").length,
  };
  const shown = FILTER_STATUS[filter] ? surveys.filter((s) => s.status === FILTER_STATUS[filter]) : surveys;
  const fmtScore = (n: number | null | undefined) => (n == null ? null : n.toFixed(1));
  const openCreate = (type: SurveyType = "BASIC") => {
    setCreateType(type);
    setCreateOpen(true);
  };
  const open = (s: SurveySummary) => void navigate({ href: to(`/surveys/${s.id}`) });

  return (
    <Page>
      <PageHeader
        title={t("nav.surveys")}
        description={t("surveys.subtitle")}
        action={
          canEdit && (
            <Button size="lg" className="shrink-0" onClick={() => openCreate()}>
              <Plus />
              {t("surveys.create")}
            </Button>
          )
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard icon={ClipboardList} label={t("surveys.stats.active")} value={data ? String(counts.active) : null} tone="bg-primary/10 text-primary" />
        <StatCard
          icon={MessageSquareText}
          label={t("surveys.stats.responses")}
          value={data ? String(data.stats.responsesThisMonth) : null}
          tone="bg-[#1ebff4]/10 text-[#0e9fcc]"
        />
        <StatCard icon={Star} label={t("surveys.stats.rating")} value={fmtScore(data?.stats.avgScoreThisMonth)} tone="bg-star/10 text-star" />
        <StatCard icon={BarChart3} label={t("surveys.stats.total")} value={data ? String(counts.all) : null} tone="bg-success/10 text-success" />
      </div>

      {isLoading ? (
        <div className="space-y-3">
          <Skeleton className="h-10 w-80" />
          <Skeleton className="h-64 w-full rounded-xl" />
        </div>
      ) : surveys.length === 0 ? (
        <EmptyState canEdit={canEdit} onCreate={openCreate} />
      ) : (
        <>
          <Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="mb-4 min-w-0">
            <div className="scroll-strip -mx-4 px-4 md:mx-0 md:px-0">
              <TabsList>
                {(Object.keys(FILTER_STATUS) as Filter[]).map((k) => (
                  <TabsTrigger key={k} value={k} className="px-4">
                    {t(`surveys.tabs.${k}`)}
                    <span className="ms-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">{counts[k]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
          </Tabs>

          {shown.length === 0 ? (
            <Card className="items-center py-12 text-center text-sm text-muted-foreground shadow-none">{t("surveys.noneInTab")}</Card>
          ) : (
            <>
              {/* Desktop table */}
              <Card className="hidden overflow-hidden py-0 shadow-none md:block">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="ps-5">{t("surveys.col.name")}</TableHead>
                      <TableHead>{t("surveys.col.status")}</TableHead>
                      <TableHead className="text-center">{t("surveys.col.results")}</TableHead>
                      <TableHead className="text-center">{t("surveys.col.score")}</TableHead>
                      <TableHead>{t("surveys.col.updated")}</TableHead>
                      <TableHead className="w-12" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {shown.map((s) => {
                      const { icon: Icon, tone } = TYPE_META[s.type];
                      return (
                        <TableRow key={s.id} className="cursor-pointer" onClick={() => open(s)}>
                          <TableCell className="ps-5">
                            <div className="flex items-center gap-3">
                              <div className={`grid size-9 shrink-0 place-items-center rounded-lg ${tone}`}>
                                <Icon className="size-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="flex items-center gap-1.5 truncate font-medium">
                                  {s.name}
                                  {s.pinned && <Pin className="size-3.5 shrink-0 fill-primary text-primary" aria-label={t("surveys.pinned")} />}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  <span dir="ltr">{s.pubId}</span> · {t(`surveys.types.${s.type}`)}
                                </p>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={s.status} />
                          </TableCell>
                          <TableCell className="text-center tabular-nums">{s.results}</TableCell>
                          <TableCell className="text-center tabular-nums">
                            {s.avgScore == null ? (
                              <span className="text-muted-foreground">—</span>
                            ) : (
                              <span className="inline-flex items-center gap-1">
                                <Star className="size-3.5 fill-star text-star" />
                                {s.avgScore.toFixed(1)}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-sm text-muted-foreground">{formatDate(s.updatedAt, tz, lang)}</TableCell>
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <RowActions s={s} canEdit={canEdit} onShare={() => setSharing(s)} onDelete={() => setDeleting(s)} />
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </Card>

              {/* Phone cards */}
              <div className="grid gap-3 md:hidden">
                {shown.map((s) => {
                  const { icon: Icon, tone } = TYPE_META[s.type];
                  return (
                    <Card key={s.id} className="gap-0 py-0 shadow-none" onClick={() => open(s)}>
                      <div className="flex items-start gap-3 p-4">
                        <div className={`grid size-10 shrink-0 place-items-center rounded-lg ${tone}`}>
                          <Icon className="size-4.5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 font-medium">
                            <span className="truncate">{s.name}</span>
                            {s.pinned && <Pin className="size-3.5 shrink-0 fill-primary text-primary" />}
                          </p>
                          <p className="text-xs text-muted-foreground" dir="ltr">
                            {s.pubId}
                          </p>
                        </div>
                        <div onClick={(e) => e.stopPropagation()}>
                          <RowActions s={s} canEdit={canEdit} onShare={() => setSharing(s)} onDelete={() => setDeleting(s)} />
                        </div>
                      </div>
                      <Separator />
                      <div className="flex items-center justify-between gap-2 px-4 py-3 text-sm">
                        <StatusBadge status={s.status} />
                        <span className="text-muted-foreground">
                          {t("surveys.resultsCount", { count: s.results })}
                          {s.avgScore != null && ` · ★ ${s.avgScore.toFixed(1)}`}
                        </span>
                      </div>
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </>
      )}

      <CreateDialog open={createOpen} onOpenChange={setCreateOpen} initialType={createType} />
      {sharing && <ShareFor id={sharing.id} name={sharing.name} onClose={() => setSharing(null)} />}
      <AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("surveys.deleteTitle", { name: deleting?.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("surveys.deleteHint", { count: deleting?.results ?? 0 })}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => deleting && del.mutate(deleting.id, { onSettled: () => setDeleting(null) })}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Page>
  );
}

function EmptyState({ canEdit, onCreate }: { canEdit: boolean; onCreate: (t: SurveyType) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { to } = useLocalePath();
  const steps = [
    { icon: ClipboardList, title: t("surveys.steps.one"), hint: t("surveys.steps.oneHint") },
    { icon: Nfc, title: t("surveys.steps.two"), hint: t("surveys.steps.twoHint") },
    { icon: BarChart3, title: t("surveys.steps.three"), hint: t("surveys.steps.threeHint") },
  ];
  return (
    <Card className="overflow-hidden py-0 shadow-none">
      <div className="relative px-6 pt-12 pb-10 text-center">
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-primary/[0.06] to-transparent" />
        <div className="relative mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-brand-gradient shadow-lg shadow-primary/25">
          <ClipboardList className="size-7 text-white" />
        </div>
        <h2 className="relative text-xl font-bold">{t("surveys.empty")}</h2>
        <p className="relative mx-auto mt-2 max-w-md text-sm text-muted-foreground">
          {canEdit ? t("surveys.emptyHint") : t("surveys.emptyHintStaff")}
        </p>
      </div>

      <div className="grid gap-3 px-4 pb-6 sm:grid-cols-2 md:px-6 lg:grid-cols-4">
        {(Object.keys(TYPE_META) as SurveyType[]).map((key) => {
          const { icon: Icon, tone, ai } = TYPE_META[key];
          const linked = key === "GMB_INTEGRATION";
          const available = linked || (canEdit && CREATABLE_SURVEY_TYPES.includes(key));
          return (
            <button
              key={key}
              type="button"
              disabled={!available}
              onClick={() => (linked ? void navigate({ href: to("/google-reviews") }) : onCreate(key))}
              className="group flex flex-col items-start gap-3 rounded-xl border bg-card p-4 text-start transition enabled:hover:border-primary/40 enabled:hover:shadow-md disabled:cursor-not-allowed disabled:opacity-70"
            >
              <div className="flex w-full items-center justify-between">
                <div className={`grid size-10 place-items-center rounded-lg ${tone}`}>
                  <Icon className="size-5" />
                </div>
                {ai && (
                  <Badge variant="secondary" className="gap-1 bg-[#4536f1]/10 text-[#4536f1]">
                    <Sparkles className="size-3" />
                    AI
                  </Badge>
                )}
              </div>
              <div>
                <p className="font-semibold">{t(`surveys.types.${key}`)}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(`surveys.types.${key}_hint`)}</p>
              </div>
              <span className={cn("mt-auto inline-flex items-center gap-1 text-xs font-medium", available ? "text-primary" : "text-warning")}>
                {linked ? t("surveys.types.GMB_INTEGRATION_open") : CREATABLE_SURVEY_TYPES.includes(key) ? t("surveys.types.start") : t(`surveys.types.${key}_needs`)}
              </span>
            </button>
          );
        })}
      </div>

      <Separator />
      <div className="bg-muted/40 px-4 py-6 md:px-6">
        <p className="mb-4 text-sm font-semibold">{t("surveys.steps.title")}</p>
        <ol className="grid gap-4 md:grid-cols-3">
          {steps.map((s, i) => (
            <li key={i} className="flex items-start gap-3">
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-background text-sm font-bold text-primary ring-1 ring-border">
                {i + 1}
              </span>
              <div>
                <p className="text-sm font-medium">{s.title}</p>
                <p className="text-xs text-muted-foreground">{s.hint}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Card>
  );
}
