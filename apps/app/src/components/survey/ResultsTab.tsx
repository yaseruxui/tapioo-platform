import { useQuery } from "@tanstack/react-query";
import type { SaleRef, SurveyQuestion } from "@tapioo/shared";
import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Download,
  EyeOff,
  Search,
  Star,
  X,
} from "lucide-react";
import { FormError, useErrorText } from "@/components/form";
import { useLocalePath } from "@/components/Shell";
import { complaintByResultQuery, useOpenComplaint } from "@/lib/complaints";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { meQuery } from "@/lib/auth";
import { formatDateTime, formatMoney } from "@/lib/format";
import {
  exportUrl,
  resultsPageQuery,
  useMarkViewed,
  zonedDayStart,
  type ResultFilters,
  type ResultRow,
  type SurveyDetail,
} from "@/lib/surveys";
import { cn } from "@/lib/utils";

/** Plain text for one stored answer. */
export function answerText(
  q: SurveyQuestion | undefined,
  v: unknown,
  lang: "ar" | "en",
): string {
  if (v === "NA") return lang === "ar" ? "لا ينطبق" : "N/A";
  if (v == null || v === "") return "—";
  const label = (id: string) => {
    if (id.startsWith("other:")) return id.slice(6);
    const o = q?.options?.find((x) => x.id === id);
    return o ? o.label[lang] || o.label.ar || o.label.en : id;
  };
  if (Array.isArray(v))
    return v.map((x) => label(String(x))).join(lang === "ar" ? "، " : ", ");
  if (typeof v === "object") {
    const parts = Object.entries(v as Record<string, string>)
      .filter(([, x]) => String(x).trim())
      .map(([k, x]) => {
        const f = q?.fields?.find((ff) => ff.id === k);
        return `${f ? f.label[lang] || f.label.ar : k}: ${x}`;
      });
    return parts.length ? parts.join(" · ") : "—";
  }
  if (typeof v === "string" && q?.options) return label(v);
  if (typeof v === "number" && q?.type === "RATING")
    return `${v} / ${q.max ?? 5}`;
  return String(v);
}

export function ScoreBadge({ score }: { score: number | null }) {
  if (score == null) return <span className="text-muted-foreground">—</span>;
  return (
    <span className="inline-flex items-center gap-1 tabular-nums">
      <Star className="size-3.5 fill-star text-star" />
      {score.toFixed(1)}
    </span>
  );
}

/** Detail of one response, opened from the results table or the analytics page. */
export function ResultDialog({
  survey,
  result,
  onClose,
}: {
  survey: SurveyDetail;
  result: ResultRow | null;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const lang = i18n.language === "en" ? "en" : "ar";
  const questions = survey.content.sections.flatMap((s) => s.questions);
  return (
    <Dialog open={!!result} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle dir="ltr" className="text-start">
            {result?.pubId}
          </DialogTitle>
        </DialogHeader>
        {result && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
              <span>
                {formatDateTime(result.submittedAt, tz, i18n.language)}
              </span>
              <span>·</span>
              <span>
                {t(`responses.sources.${result.source}`, {
                  defaultValue: result.source,
                })}
              </span>
              <span>·</span>
              <span className="font-medium text-foreground">
                <ScoreBadge score={result.score} />
              </span>
            </div>
            {result.sale && <SaleInfo sale={result.sale} />}
            <ComplaintLink rid={result.id} />
            <ol className="space-y-3">
              {questions.map((q, i) => (
                <li key={q.id} className="rounded-lg border p-3">
                  <p className="text-xs text-muted-foreground">
                    {i + 1}. {q.text[lang] || q.text.ar || q.text.en}
                  </p>
                  <p className="mt-1 text-sm font-medium whitespace-pre-wrap">
                    {answerText(q, result.answers[q.id], lang)}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Open a complaint from a response, or jump to the one already open. */
function ComplaintLink({ rid }: { rid: string }) {
  const { t } = useTranslation();
  const { to } = useLocalePath();
  const { data } = useQuery(complaintByResultQuery(rid));
  const open = useOpenComplaint();
  const errorText = useErrorText();
  const err = errorText(open.error);
  if (!data) return null;
  if (data.complaint)
    return (
      <Button asChild variant="outline" size="sm">
        <Link to={to(`/complaint-kanban?open=${data.complaint.id}`)}>
          <AlertTriangle />
          {t("complaints.viewComplaint", { pubId: data.complaint.pubId })}
        </Link>
      </Button>
    );
  return (
    <div className="space-y-2">
      <Button
        variant="outline"
        size="sm"
        disabled={open.isPending}
        onClick={() => open.mutate(rid)}
      >
        <AlertTriangle />
        {t("complaints.openFromResult")}
      </Button>
      {err && <FormError text={err.message} />}
    </div>
  );
}

export function ResultsTab({ survey }: { survey: SurveyDetail }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const lang = i18n.language === "en" ? "en" : "ar";
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [stars, setStars] = useState<number[]>([]);
  const [viewed, setViewed] = useState<"all" | "yes" | "no">("all");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<ResultRow | null>(null);
  const mark = useMarkViewed(survey.id);

  // Wait a moment after typing before searching.
  useEffect(() => {
    const h = setTimeout(() => setQ(search), 300);
    return () => clearTimeout(h);
  }, [search]);

  const filters: ResultFilters = {
    q: q || undefined,
    stars,
    viewed: viewed === "all" ? undefined : viewed,
    // Days are in the organization's time zone, not the browser's (Mojarib bug #16).
    from: fromDay ? zonedDayStart(fromDay, tz) : undefined,
    to: toDay ? zonedDayStart(toDay, tz, true) : undefined,
  };
  const filterKey = JSON.stringify(filters);
  useEffect(() => setPage(1), [filterKey]);
  const { data, isLoading, isFetching } = useQuery(
    resultsPageQuery(survey.id, filters, page),
  );
  const active = !!(q || stars.length || viewed !== "all" || fromDay || toDay);
  const firstText = survey.content.sections
    .flatMap((s) => s.questions)
    .find((x) => x.type === "TEXT");
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const Prev = lang === "ar" ? ChevronRight : ChevronLeft;
  const Next = lang === "ar" ? ChevronLeft : ChevronRight;

  const openRow = (r: ResultRow) => {
    setOpen(r);
    if (!r.viewed) mark.mutate({ rid: r.id, viewed: true });
  };
  const clear = () => {
    setSearch("");
    setStars([]);
    setViewed("all");
    setFromDay("");
    setToDay("");
  };

  if (isLoading) return <Skeleton className="h-64 w-full rounded-xl" />;
  if (data && data.total === 0 && !active)
    return (
      <Card className="items-center gap-2 py-14 text-center shadow-none">
        <p className="font-semibold">{t("responses.empty")}</p>
        <p className="max-w-sm text-sm text-muted-foreground">
          {survey.status === "DRAFT"
            ? t("responses.emptyDraft")
            : t("responses.emptyLive")}
        </p>
      </Card>
    );

  return (
    <div className="space-y-4">
      {/* Filters: one row above the table */}
      <Card className="gap-3 p-3 shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-48 flex-1">
            <Search className="pointer-events-none absolute start-3 top-2.5 size-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("results.search")}
              className="h-9 ps-9"
            />
          </div>
          <div
            className="flex items-center gap-1"
            role="group"
            aria-label={t("results.stars")}
          >
            {[5, 4, 3, 2, 1].map((n) => {
              const on = stars.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setStars(on ? stars.filter((x) => x !== n) : [...stars, n])
                  }
                  className={cn(
                    "inline-flex h-9 items-center gap-1 rounded-md border px-2.5 text-sm tabular-nums transition",
                    on
                      ? "border-primary bg-primary/10 text-primary"
                      : "hover:bg-muted",
                  )}
                >
                  {n}
                  <Star
                    className={cn(
                      "size-3.5",
                      on ? "fill-primary" : "fill-star text-star",
                    )}
                  />
                </button>
              );
            })}
          </div>
          <Select
            value={viewed}
            onValueChange={(v) => setViewed(v as typeof viewed)}
          >
            <SelectTrigger
              className="h-9 w-32"
              aria-label={t("results.viewed")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("results.viewedAll")}</SelectItem>
              <SelectItem value="no">{t("results.unread")}</SelectItem>
              <SelectItem value="yes">{t("results.read")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1.5 text-muted-foreground">
            {t("results.from")}
            <Input
              type="date"
              dir="ltr"
              value={fromDay}
              max={toDay || undefined}
              onChange={(e) => setFromDay(e.target.value)}
              className="h-9 w-40"
            />
          </label>
          <label className="flex items-center gap-1.5 text-muted-foreground">
            {t("results.to")}
            <Input
              type="date"
              dir="ltr"
              value={toDay}
              min={fromDay || undefined}
              onChange={(e) => setToDay(e.target.value)}
              className="h-9 w-40"
            />
          </label>
          {active && (
            <Button variant="ghost" size="sm" onClick={clear}>
              <X />
              {t("results.clear")}
            </Button>
          )}
          <Button asChild variant="outline" size="sm" className="ms-auto">
            <a href={exportUrl(survey.id, filters)} download>
              <Download />
              {t("results.export")}
            </a>
          </Button>
        </div>
      </Card>

      {data && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
          <span>{t("results.count", { count: data.total })}</span>
          {data.avgScore != null && (
            <span className="inline-flex items-center gap-1">
              {t("responses.avg")}: <ScoreBadge score={data.avgScore} />
            </span>
          )}
          {data.unviewed > 0 && (
            <span>{t("results.unreadCount", { count: data.unviewed })}</span>
          )}
          {!data.revealPersonal && (
            <span className="inline-flex items-center gap-1">
              <EyeOff className="size-3.5" />
              {t("results.personalHidden")}
            </span>
          )}
        </div>
      )}

      <Card
        className={cn(
          "overflow-hidden py-0 shadow-none transition-opacity",
          isFetching && "opacity-70",
        )}
      >
        {data && data.results.length === 0 ? (
          <p className="py-12 text-center text-sm text-muted-foreground">
            {t("results.noMatch")}
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/40 hover:bg-muted/40">
                <TableHead className="ps-5">{t("responses.number")}</TableHead>
                <TableHead>{t("responses.date")}</TableHead>
                <TableHead className="text-center">
                  {t("responses.score")}
                </TableHead>
                <TableHead className="hidden md:table-cell">
                  {firstText ? firstText.text[lang] || firstText.text.ar : ""}
                </TableHead>
                <TableHead className="hidden sm:table-cell">
                  {t("responses.source")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data?.results.map((r) => (
                <TableRow
                  key={r.id}
                  className={cn("cursor-pointer", !r.viewed && "font-medium")}
                  onClick={() => openRow(r)}
                >
                  <TableCell className="ps-5">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className={cn(
                          "size-2 shrink-0 rounded-full",
                          r.viewed ? "bg-transparent" : "bg-primary",
                        )}
                        aria-label={r.viewed ? undefined : t("results.unread")}
                      />
                      <span dir="ltr">{r.pubId}</span>
                    </span>
                  </TableCell>
                  <TableCell className="text-sm text-muted-foreground">
                    {formatDateTime(r.submittedAt, tz, i18n.language)}
                  </TableCell>
                  <TableCell className="text-center">
                    <ScoreBadge score={r.score} />
                  </TableCell>
                  <TableCell className="hidden max-w-72 truncate text-sm text-muted-foreground md:table-cell">
                    {firstText
                      ? answerText(firstText, r.answers[firstText.id], lang)
                      : ""}
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <Badge variant="secondary">
                      {t(`responses.sources.${r.source}`, {
                        defaultValue: r.source,
                      })}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-2 text-sm">
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            disabled={page <= 1}
            onClick={() => setPage(page - 1)}
            aria-label={t("results.prev")}
          >
            <Prev />
          </Button>
          <span className="tabular-nums text-muted-foreground">
            {t("results.page", { page, pages })}
          </span>
          <Button
            variant="outline"
            size="icon"
            className="size-8"
            disabled={page >= pages}
            onClick={() => setPage(page + 1)}
            aria-label={t("results.next")}
          >
            <Next />
          </Button>
        </div>
      )}

      <ResultDialog
        survey={survey}
        result={open}
        onClose={() => setOpen(null)}
      />
    </div>
  );
}

/** Invoice details from the POS, shown on a response. */
function SaleInfo({ sale }: { sale: SaleRef }) {
  const { t, i18n } = useTranslation();
  const rows = [
    ["order", sale.order],
    ["cashier", sale.cashier],
    ["branch", sale.branch],
    [
      "amount",
      sale.amount !== undefined
        ? formatMoney(Math.round(sale.amount * 100), i18n.language)
        : undefined,
    ],
  ].filter(([, v]) => v !== undefined) as [string, string][];
  return (
    <div className="rounded-lg border bg-muted/30 p-3 text-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="font-semibold">{t("pos.sale.title")}</span>
        <Badge variant="secondary">
          {t(sale.verified ? "pos.sale.verified" : "pos.sale.fromLink")}
        </Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{t(`pos.sale.${k}`)}</dt>
            <dd className="font-medium">
              <bdi>{v}</bdi>
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
