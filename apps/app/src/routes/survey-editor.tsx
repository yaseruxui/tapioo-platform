import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import type { QuestionType, Section, SurveyContent, SurveyQuestion } from "@tapioo/shared";
import { newId, newQuestion, validateForLaunch } from "@tapioo/shared";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  Flag,
  Loader2,
  Lock,
  Plus,
  Rocket,
  Save,
  Share2,
  Star,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
import { Page } from "@/components/Page";
import { useLocalePath } from "@/components/Shell";
import { ADDABLE_TYPES, LocalInput, QUESTION_META, QuestionEditor, langsOf } from "@/components/survey/QuestionEditor";
import { ShareDialog } from "@/components/survey/ShareDialog";
import { SurveyRunner, type RunnerBrand } from "@/components/survey/SurveyRunner";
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
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { brandQuery } from "@/lib/account";
import { meQuery } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import { surveyQuery, surveyResultsQuery, useSaveSurvey, useSurveyAction, type ResultRow, type SurveyDetail } from "@/lib/surveys";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/routes/surveys";

const DEFAULT_BRAND: RunnerBrand = {
  fontAr: "IBM Plex Sans Arabic",
  fontEn: "IBM Plex Sans Arabic",
  colors: { primary: "#2f6bfb", background: "#f5f7fb", card: "#ffffff", text: "#0a1220", buttonText: "#ffffff" },
};

type Tab = "questions" | "settings" | "pages" | "responses";
const TABS: Tab[] = ["questions", "settings", "pages", "responses"];

export function SurveyEditorPage() {
  const { surveyId } = useParams({ strict: false }) as { surveyId: string };
  const { data, isLoading, error } = useQuery(surveyQuery(surveyId));
  const { t } = useTranslation();
  const { to } = useLocalePath();
  if (isLoading)
    return (
      <Page>
        <Skeleton className="mb-6 h-10 w-72" />
        <Skeleton className="h-96 w-full rounded-xl" />
      </Page>
    );
  if (error || !data)
    return (
      <Page>
        <Card className="items-center gap-3 py-16 text-center shadow-none">
          <p className="font-semibold">{t("editor.notFound")}</p>
          <Button asChild variant="outline">
            <Link to={to("/surveys")}>{t("editor.backToList")}</Link>
          </Button>
        </Card>
      </Page>
    );
  return <Editor key={data.id} survey={data} />;
}

type Draft = { name: string; content: SurveyContent; endDate: string | null; maxResults: number | null };
const draftOf = (s: SurveyDetail): Draft => ({ name: s.name, content: s.content, endDate: s.endDate, maxResults: s.maxResults });

function Editor({ survey }: { survey: SurveyDetail }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { to } = useLocalePath();
  const search = useSearch({ strict: false }) as { tab?: string };
  const tab: Tab = TABS.includes(search.tab as Tab) ? (search.tab as Tab) : "questions";
  const setTab = (v: string) => void navigate({ to: ".", search: v === "questions" ? {} : { tab: v }, replace: true } as never);
  const { data: me } = useQuery(meQuery);
  const isOwner = me?.user.role === "owner";
  const { data: brandTheme } = useQuery({ ...brandQuery, enabled: isOwner });
  const brand: RunnerBrand = brandTheme ? { fontAr: brandTheme.fontAr, fontEn: brandTheme.fontEn, colors: brandTheme.colors } : DEFAULT_BRAND;

  const [draft, setDraft] = useState<Draft>(() => draftOf(survey));
  const [baseline, setBaseline] = useState(() => JSON.stringify(draftOf(survey)));
  const dirty = JSON.stringify(draft) !== baseline;
  const save = useSaveSurvey(survey.id);
  const launch = useSurveyAction(survey.id, "launch");
  const complete = useSurveyAction(survey.id, "complete");
  const errorText = useErrorText();
  const [saved, setSaved] = useState(false);
  const [issues, setIssues] = useState<string[] | null>(null);
  const [confirmLaunch, setConfirmLaunch] = useState(false);
  const [confirmComplete, setConfirmComplete] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const status = survey.status;
  const readOnly = !isOwner || status === "COMPLETE";
  const locked = status !== "DRAFT"; // structure is fixed once launched
  const c = draft.content;
  const langs = langsOf(c);
  const setContent = (fn: (c: SurveyContent) => SurveyContent) => setDraft((d) => ({ ...d, content: fn(d.content) }));
  const invalidPaths = useMemo(() => (issues ? new Set(validateForLaunch(c).map((i) => i.path)) : new Set<string>()), [issues, c]);

  // Warn before leaving with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  const doSave = async () => {
    const s = await save.mutateAsync(draft);
    const next = draftOf({ ...survey, ...s });
    setDraft(next);
    setBaseline(JSON.stringify(next));
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  };

  const startLaunch = () => {
    const found = validateForLaunch(c);
    if (found.length) {
      setIssues(found.map((i) => i.message));
      return;
    }
    setIssues(null);
    setConfirmLaunch(true);
  };
  const doLaunch = async () => {
    if (dirty) await doSave();
    await launch.mutateAsync();
    setConfirmLaunch(false);
    setShareOpen(true);
  };

  const updateSection = (si: number, fn: (s: Section) => Section) =>
    setContent((cc) => ({ ...cc, sections: cc.sections.map((s, i) => (i === si ? fn(s) : s)) }));
  const updateQuestion = (si: number, qi: number, q: SurveyQuestion) =>
    updateSection(si, (s) => ({ ...s, questions: s.questions.map((x, i) => (i === qi ? q : x)) }));
  const addQuestion = (si: number, type: QuestionType) => updateSection(si, (s) => ({ ...s, questions: [...s.questions, newQuestion(type)] }));
  const moveQuestion = (si: number, qi: number, dir: -1 | 1) =>
    updateSection(si, (s) => {
      const qs = [...s.questions];
      const [x] = qs.splice(qi, 1);
      qs.splice(qi + dir, 0, x!);
      return { ...s, questions: qs };
    });

  const actionError = errorText(save.error ?? launch.error ?? complete.error);
  const Back = i18n.dir() === "rtl" ? ArrowRight : ArrowLeft;
  const totalQuestions = c.sections.reduce((n, s) => n + s.questions.length, 0);

  const preview = (
    <SurveyRunner
      compact
      survey={{ ...c, settings: { progressBar: c.settings.progressBar, allowBack: c.settings.allowBack } }}
      brand={brand}
      orgName={(i18n.language === "en" && me?.customer.orgNameEn) || me?.customer.orgNameAr || ""}
      initialLang={i18n.language === "en" ? "en" : "ar"}
      resetKey={c.language}
    />
  );

  return (
    <div className="mx-auto w-full max-w-7xl">
      {/* Header */}
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0 space-y-1.5">
          <Link to={to("/surveys")} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
            <Back className="size-4" />
            {t("nav.surveys")}
          </Link>
          <h1 className="truncate text-2xl font-bold md:text-3xl">{draft.name || t("editor.untitled")}</h1>
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge status={status} />
            <span dir="ltr">{survey.pubId}</span>
            <span>·</span>
            <span>{t(`surveys.types.${survey.type}`)}</span>
            {dirty && <Badge variant="outline" className="border-warning/40 text-warning">{t("editor.unsaved")}</Badge>}
            {saved && !dirty && (
              <span className="inline-flex items-center gap-1 text-success">
                <CheckCircle2 className="size-4" />
                {t("common.saved")}
              </span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" className="lg:hidden" onClick={() => setPreviewOpen(true)}>
            <Eye />
            {t("editor.preview")}
          </Button>
          {survey.shareCode && status !== "DRAFT" && (
            <Button variant="outline" onClick={() => setShareOpen(true)}>
              <Share2 />
              {t("share.title")}
            </Button>
          )}
          {isOwner && status !== "COMPLETE" && (
            <Button variant={status === "DRAFT" ? "outline" : "default"} disabled={!dirty || save.isPending} onClick={() => void doSave().catch(() => {})}>
              {save.isPending ? <Loader2 className="animate-spin" /> : <Save />}
              {t("common.save")}
            </Button>
          )}
          {isOwner && status === "LAUNCHING" && (
            <Button variant="outline" onClick={() => setConfirmComplete(true)}>
              <Flag />
              {t("editor.complete")}
            </Button>
          )}
          {isOwner && status !== "LAUNCHING" && (
            <Button onClick={startLaunch} disabled={launch.isPending}>
              {launch.isPending ? <Loader2 className="animate-spin" /> : <Rocket />}
              {status === "COMPLETE" ? t("editor.relaunch") : t("editor.launch")}
            </Button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="mb-4">
          <FormError text={actionError.message} />
        </div>
      )}
      {issues && issues.length > 0 && (
        <div role="alert" className="mb-4 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-sm">
          <p className="mb-2 flex items-center gap-2 font-semibold text-destructive">
            <AlertTriangle className="size-4" />
            {t("editor.fixBeforeLaunch")}
          </p>
          <ul className="list-disc space-y-1 ps-6 text-destructive/90">
            {issues.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      {locked && isOwner && status === "LAUNCHING" && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          <Lock className="mt-0.5 size-4 shrink-0" />
          {t("editor.lockedHint")}
        </div>
      )}
      {status === "COMPLETE" && (
        <div className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          <Flag className="mt-0.5 size-4 shrink-0" />
          {t("editor.completeHint")}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Tabs value={tab} onValueChange={setTab} className="min-w-0 gap-4">
          <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
            <TabsList>
              {TABS.map((k) => (
                <TabsTrigger key={k} value={k} className="px-4">
                  {t(`editor.tabs.${k}`)}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          <TabsContent value="questions" className="space-y-6">
            {c.sections.map((sec, si) => (
              <div key={sec.id} className="space-y-3">
                {(c.sections.length > 1 || !locked) && (
                  <SectionHeader
                    index={si}
                    section={sec}
                    sections={c.sections}
                    langs={langs}
                    readOnly={readOnly}
                    locked={locked}
                    onChange={(s) => updateSection(si, () => s)}
                    onDelete={() => setContent((cc) => ({ ...cc, sections: cc.sections.filter((_, i) => i !== si) }))}
                  />
                )}
                {sec.questions.map((q, qi) => (
                  <QuestionEditor
                    key={q.id}
                    q={q}
                    index={qi}
                    total={sec.questions.length}
                    langs={langs}
                    locked={locked}
                    readOnly={readOnly}
                    invalid={[...invalidPaths].some((p) => p.startsWith(`sections.${si}.questions.${qi}.`))}
                    onChange={(nq) => updateQuestion(si, qi, nq)}
                    onMove={(d) => moveQuestion(si, qi, d)}
                    onDuplicate={() =>
                      updateSection(si, (s) => {
                        const copy: SurveyQuestion = {
                          ...structuredClone(q),
                          id: newId("q"),
                          options: q.options?.map((o) => ({ ...o, id: newId("o") })),
                          fields: q.fields?.map((f) => ({ ...f, id: newId("f") })),
                        };
                        const qs = [...s.questions];
                        qs.splice(qi + 1, 0, copy);
                        return { ...s, questions: qs };
                      })
                    }
                    onDelete={() => updateSection(si, (s) => ({ ...s, questions: s.questions.filter((_, i) => i !== qi) }))}
                  />
                ))}
                {!readOnly && !locked && <AddQuestion onAdd={(type) => addQuestion(si, type)} disabled={sec.questions.length >= 50} />}
              </div>
            ))}
            {!readOnly && !locked && (
              <Button
                variant="outline"
                className="w-full border-dashed"
                disabled={c.sections.length >= 20}
                onClick={() =>
                  setContent((cc) => ({ ...cc, sections: [...cc.sections, { id: newId("s"), title: { ar: "", en: "" }, next: { type: "next" }, questions: [] }] }))
                }
              >
                <Plus />
                {t("editor.addSection")}
              </Button>
            )}
            <p className="text-center text-xs text-muted-foreground">{t("editor.questionCount", { count: totalQuestions })}</p>
          </TabsContent>

          <TabsContent value="settings">
            <SettingsTab draft={draft} setDraft={setDraft} readOnly={readOnly} locked={locked} invalidPaths={invalidPaths} />
          </TabsContent>

          <TabsContent value="pages">
            <PagesTab content={c} setContent={setContent} readOnly={readOnly} invalidPaths={invalidPaths} />
          </TabsContent>

          <TabsContent value="responses">
            <ResponsesTab survey={survey} />
          </TabsContent>
        </Tabs>

        {/* Live preview */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 space-y-2">
            <p className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
              <Eye className="size-4" />
              {t("editor.livePreview")}
            </p>
            <div className="h-[680px] overflow-hidden rounded-[2rem] border-[6px] border-foreground/85 bg-background shadow-xl">
              <div className="h-full overflow-y-auto">{preview}</div>
            </div>
          </div>
        </aside>
      </div>

      <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
        <DialogContent className="h-[90svh] max-w-[calc(100%-1rem)] gap-0 overflow-hidden p-0 sm:max-w-md">
          <DialogHeader className="border-b px-4 py-3">
            <DialogTitle className="text-base">{t("editor.livePreview")}</DialogTitle>
          </DialogHeader>
          <div className="min-h-0 flex-1 overflow-y-auto">{preview}</div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmLaunch} onOpenChange={setConfirmLaunch}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{status === "COMPLETE" ? t("editor.relaunchTitle") : t("editor.launchTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("editor.launchHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={launch.isPending}
              onClick={(e) => {
                e.preventDefault();
                void doLaunch().catch(() => setConfirmLaunch(false));
              }}
            >
              {launch.isPending && <Loader2 className="animate-spin" />}
              {status === "COMPLETE" ? t("editor.relaunch") : t("editor.launch")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmComplete} onOpenChange={setConfirmComplete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("editor.completeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("editor.completeConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => complete.mutate()}>{t("editor.complete")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {survey.shareCode && <ShareDialog code={survey.shareCode} name={draft.name} open={shareOpen} onOpenChange={setShareOpen} />}
    </div>
  );
}

function AddQuestion({ onAdd, disabled }: { onAdd: (t: QuestionType) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="w-full border-dashed bg-transparent" disabled={disabled}>
          <Plus />
          {t("editor.addQuestion")}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="center" className="w-64">
        {ADDABLE_TYPES.map((type) => {
          const { icon: Icon, tone } = QUESTION_META[type]!;
          return (
            <DropdownMenuItem key={type} onSelect={() => onAdd(type)} className="gap-3 py-2">
              <span className={`grid size-7 place-items-center rounded-md ${tone}`}>
                <Icon className="size-4" />
              </span>
              {t(`questionTypes.${type}`)}
            </DropdownMenuItem>
          );
        })}
        <DropdownMenuItem disabled className="gap-3 py-2">
          <span className="grid size-7 place-items-center rounded-md bg-muted" />
          {t("questionTypes.MEDIA_UPLOAD")} · {t("common.soon")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SectionHeader({
  index,
  section,
  sections,
  langs,
  readOnly,
  locked,
  onChange,
  onDelete,
}: {
  index: number;
  section: Section;
  sections: Section[];
  langs: ("ar" | "en")[];
  readOnly: boolean;
  locked: boolean;
  onChange: (s: Section) => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const nextValue = section.next.type === "section" ? `s:${section.next.sectionId}` : section.next.type;
  return (
    <div className="rounded-xl border border-primary/20 bg-primary/[0.03] p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-primary">{t("editor.section", { n: index + 1 })}</p>
        {!readOnly && !locked && sections.length > 1 && (
          <Button variant="ghost" size="sm" className="h-8 text-destructive hover:text-destructive" onClick={onDelete}>
            <Trash2 />
            {t("editor.deleteSection")}
          </Button>
        )}
      </div>
      <fieldset disabled={readOnly} className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <LocalInput value={section.title} onChange={(title) => onChange({ ...section, title })} langs={langs} maxLength={120} placeholder={t("editor.sectionTitle")} />
        {sections.length > 1 && (
          <div className="space-y-1">
            <Select
              value={nextValue}
              disabled={readOnly || locked}
              onValueChange={(v) => onChange({ ...section, next: v.startsWith("s:") ? { type: "section", sectionId: v.slice(2) } : { type: v as "next" | "submit" } })}
            >
              <SelectTrigger className="h-10 w-full" aria-label={t("editor.afterSection")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="next">{t("editor.next.next")}</SelectItem>
                {sections.map((s, i) =>
                  s.id === section.id ? null : (
                    <SelectItem key={s.id} value={`s:${s.id}`}>
                      {t("editor.next.goTo", { n: i + 1 })}
                    </SelectItem>
                  ),
                )}
                <SelectItem value="submit">{t("editor.next.submit")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}
      </fieldset>
    </div>
  );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,14rem)_1fr] md:gap-8">
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function SettingsTab({
  draft,
  setDraft,
  readOnly,
  locked,
  invalidPaths,
}: {
  draft: Draft;
  setDraft: React.Dispatch<React.SetStateAction<Draft>>;
  readOnly: boolean;
  locked: boolean;
  invalidPaths: Set<string>;
}) {
  const { t } = useTranslation();
  const c = draft.content;
  const langs = langsOf(c);
  const setC = (patch: Partial<SurveyContent>) => setDraft((d) => ({ ...d, content: { ...d.content, ...patch } }));
  const setS = (patch: Partial<SurveyContent["settings"]>) => setC({ settings: { ...c.settings, ...patch } });
  // datetime-local wants "YYYY-MM-DDTHH:mm" in local time.
  const localValue = draft.endDate ? new Date(new Date(draft.endDate).getTime() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16) : "";

  return (
    <Card className="shadow-none">
      <CardContent>
        <fieldset disabled={readOnly} className="divide-y">
          <Row title={t("editor.name")} hint={t("editor.nameHint")}>
            <Input value={draft.name} maxLength={120} onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))} className="h-10" />
          </Row>
          <Row title={t("editor.title")} hint={t("editor.titleHint")}>
            <LocalInput value={c.title} onChange={(title) => setC({ title })} langs={langs} maxLength={150} invalid={invalidPaths.has("title")} />
          </Row>
          <Row title={t("editor.language")} hint={locked ? t("editor.languageLocked") : t("editor.languageHint")}>
            <Select value={c.language} disabled={readOnly || locked} onValueChange={(v) => setC({ language: v as SurveyContent["language"] })}>
              <SelectTrigger className="h-10 w-full sm:w-60">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(["ar", "en", "both"] as const).map((l) => (
                  <SelectItem key={l} value={l}>
                    {t(`editor.languages.${l}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
          <Row title={t("editor.endDate")} hint={t("editor.endDateHint")}>
            <div className="flex gap-2">
              <Input
                type="datetime-local"
                dir="ltr"
                value={localValue}
                onChange={(e) => setDraft((d) => ({ ...d, endDate: e.target.value ? new Date(e.target.value).toISOString() : null }))}
                className="h-10 w-full sm:w-60"
              />
              {draft.endDate && !readOnly && (
                <Button type="button" variant="ghost" onClick={() => setDraft((d) => ({ ...d, endDate: null }))}>
                  {t("common.clear")}
                </Button>
              )}
            </div>
          </Row>
          <Row title={t("editor.maxResults")} hint={t("editor.maxResultsHint")}>
            <Input
              type="number"
              min={1}
              dir="ltr"
              value={draft.maxResults ?? ""}
              placeholder={t("editor.unlimited")}
              onChange={(e) => setDraft((d) => ({ ...d, maxResults: e.target.value ? Math.max(1, Math.floor(Number(e.target.value))) : null }))}
              className="h-10 w-full tabular-nums sm:w-60"
            />
          </Row>
          <Row title={t("editor.google")} hint={t("editor.googleHint")}>
            <Input
              dir="ltr"
              type="url"
              placeholder="https://g.page/r/…/review"
              value={c.google.reviewUrl}
              aria-invalid={invalidPaths.has("google.reviewUrl") || undefined}
              onChange={(e) => setC({ google: { reviewUrl: e.target.value.trim() } })}
              className="h-10"
            />
          </Row>
          <Row title={t("editor.behaviour")}>
            <div className="space-y-3">
              <SwitchRow id="pb" label={t("editor.progressBar")} checked={c.settings.progressBar} onChange={(progressBar) => setS({ progressBar })} disabled={readOnly} />
              <SwitchRow id="back" label={t("editor.allowBack")} checked={c.settings.allowBack} onChange={(allowBack) => setS({ allowBack })} disabled={readOnly} />
            </div>
          </Row>
          <Row title={t("editor.complaintThreshold")} hint={t("editor.complaintThresholdHint")}>
            <Select
              value={c.settings.complaintThreshold == null ? "off" : String(c.settings.complaintThreshold)}
              disabled={readOnly}
              onValueChange={(v) => setS({ complaintThreshold: v === "off" ? null : Number(v) })}
            >
              <SelectTrigger className="h-10 w-full sm:w-60">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="off">{t("editor.off")}</SelectItem>
                {[1, 2, 3, 4].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {t("editor.atOrBelow", { n })}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Row>
        </fieldset>
      </CardContent>
    </Card>
  );
}

function SwitchRow({ id, label, checked, onChange, disabled }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
      <Label htmlFor={id} className="font-normal">
        {label}
      </Label>
    </div>
  );
}

function PagesTab({
  content: c,
  setContent,
  readOnly,
  invalidPaths,
}: {
  content: SurveyContent;
  setContent: (fn: (c: SurveyContent) => SurveyContent) => void;
  readOnly: boolean;
  invalidPaths: Set<string>;
}) {
  const { t } = useTranslation();
  const langs = langsOf(c);
  const setPages = (patch: Partial<SurveyContent["pages"]>) => setContent((cc) => ({ ...cc, pages: { ...cc.pages, ...patch } }));
  const ty = c.pages.thankYou;
  return (
    <fieldset disabled={readOnly} className="space-y-4">
      <Card className="shadow-none">
        <CardHeader>
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <CardTitle className="text-base">{t("editor.instruction")}</CardTitle>
              <CardDescription>{t("editor.instructionHint")}</CardDescription>
            </div>
            <Switch
              checked={c.pages.instruction.enabled}
              aria-label={t("editor.instruction")}
              disabled={readOnly}
              onCheckedChange={(enabled) => setPages({ instruction: { ...c.pages.instruction, enabled } })}
            />
          </div>
        </CardHeader>
        {c.pages.instruction.enabled && (
          <CardContent>
            <LocalInput multiline value={c.pages.instruction.text} langs={langs} maxLength={1000} onChange={(text) => setPages({ instruction: { ...c.pages.instruction, text } })} />
          </CardContent>
        )}
      </Card>
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">{t("editor.thankYou")}</CardTitle>
          <CardDescription>{t("editor.thankYouHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-1.5">
            <Label>{t("editor.thankTitle")}</Label>
            <LocalInput value={ty.title} langs={langs} maxLength={120} invalid={invalidPaths.has("pages.thankYou.title")} onChange={(title) => setPages({ thankYou: { ...ty, title } })} />
          </div>
          <div className="space-y-1.5">
            <Label>{t("editor.thankMessage")}</Label>
            <LocalInput multiline value={ty.message} langs={langs} maxLength={500} onChange={(message) => setPages({ thankYou: { ...ty, message } })} />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>{t("editor.buttonLabel")}</Label>
              <LocalInput value={ty.buttonLabel} langs={langs} maxLength={40} onChange={(buttonLabel) => setPages({ thankYou: { ...ty, buttonLabel } })} />
            </div>
            <div className="space-y-1.5">
              <Label>{t("editor.buttonUrl")}</Label>
              <Input dir="ltr" type="url" placeholder="https://" value={ty.buttonUrl ?? ""} onChange={(e) => setPages({ thankYou: { ...ty, buttonUrl: e.target.value.trim() } })} className="h-10" />
            </div>
          </div>
        </CardContent>
      </Card>
    </fieldset>
  );
}

/** Plain text for one stored answer. */
function answerText(q: SurveyQuestion | undefined, v: unknown, lang: "ar" | "en"): string {
  if (v === "NA") return lang === "ar" ? "لا ينطبق" : "N/A";
  if (v == null || v === "") return "—";
  const label = (id: string) => {
    const o = q?.options?.find((x) => x.id === id);
    return o ? o.label[lang] || o.label.ar || o.label.en : id;
  };
  if (Array.isArray(v)) return v.map((x) => label(String(x))).join("، ");
  if (typeof v === "object") {
    return Object.entries(v as Record<string, string>)
      .filter(([, x]) => String(x).trim())
      .map(([k, x]) => {
        const f = q?.fields?.find((ff) => ff.id === k);
        return `${f ? f.label[lang] || f.label.ar : k}: ${x}`;
      })
      .join(" · ");
  }
  if (typeof v === "string" && q?.options) return label(v);
  if (typeof v === "number" && q?.type === "RATING") return `${v} / ${q.max ?? 5}`;
  return String(v);
}

function ResponsesTab({ survey }: { survey: SurveyDetail }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data, isLoading } = useQuery(surveyResultsQuery(survey.id));
  const [open, setOpen] = useState<ResultRow | null>(null);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const lang = i18n.language === "en" ? "en" : "ar";
  const questions = survey.content.sections.flatMap((s) => s.questions);

  if (isLoading) return <Skeleton className="h-48 w-full rounded-xl" />;
  if (!data || data.total === 0)
    return (
      <Card className="items-center gap-2 py-14 text-center shadow-none">
        <p className="font-semibold">{t("responses.empty")}</p>
        <p className="max-w-sm text-sm text-muted-foreground">{survey.status === "DRAFT" ? t("responses.emptyDraft") : t("responses.emptyLive")}</p>
      </Card>
    );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3">
        <Card className="gap-1 px-5 py-4 shadow-none">
          <p className="text-sm text-muted-foreground">{t("responses.total")}</p>
          <p className="font-display text-2xl font-bold tabular-nums">{data.total}</p>
        </Card>
        <Card className="gap-1 px-5 py-4 shadow-none">
          <p className="text-sm text-muted-foreground">{t("responses.avg")}</p>
          <p className="inline-flex items-center gap-1.5 font-display text-2xl font-bold tabular-nums">
            {data.avgScore == null ? "—" : data.avgScore.toFixed(1)}
            {data.avgScore != null && <Star className="size-5 fill-star text-star" />}
          </p>
        </Card>
      </div>
      <Card className="overflow-hidden py-0 shadow-none">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableHead className="ps-5">{t("responses.number")}</TableHead>
              <TableHead>{t("responses.date")}</TableHead>
              <TableHead className="text-center">{t("responses.score")}</TableHead>
              <TableHead className="hidden sm:table-cell">{t("responses.source")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.results.map((r) => (
              <TableRow key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                <TableCell className="ps-5 font-medium" dir="ltr">
                  <span className={cn(lang === "ar" && "block text-end")}>{r.pubId}</span>
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">{formatDateTime(r.submittedAt, tz, i18n.language)}</TableCell>
                <TableCell className="text-center tabular-nums">{r.score == null ? "—" : r.score.toFixed(1)}</TableCell>
                <TableCell className="hidden sm:table-cell">
                  <Badge variant="secondary">{t(`responses.sources.${r.source}`, { defaultValue: r.source })}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      {data.total > data.results.length && <p className="text-center text-xs text-muted-foreground">{t("responses.latestOnly", { n: data.results.length })}</p>}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle dir="ltr" className="text-start">
              {open?.pubId}
            </DialogTitle>
          </DialogHeader>
          {open && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2 text-sm text-muted-foreground">
                <span>{formatDateTime(open.submittedAt, tz, i18n.language)}</span>
                <span>·</span>
                <span>{t(`responses.sources.${open.source}`, { defaultValue: open.source })}</span>
                {open.score != null && (
                  <>
                    <span>·</span>
                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                      <Star className="size-3.5 fill-star text-star" />
                      {open.score.toFixed(1)}
                    </span>
                  </>
                )}
              </div>
              <ol className="space-y-3">
                {questions.map((q, i) => (
                  <li key={q.id} className="rounded-lg border p-3">
                    <p className="text-xs text-muted-foreground">
                      {i + 1}. {q.text[lang] || q.text.ar || q.text.en}
                    </p>
                    <p className="mt-1 text-sm font-medium whitespace-pre-wrap">{answerText(q, open.answers[q.id], lang)}</p>
                  </li>
                ))}
              </ol>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
