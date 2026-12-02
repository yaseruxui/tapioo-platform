import { useQuery } from "@tanstack/react-query";
import { ArrowDownRight, ArrowUpRight, EyeOff, Filter, Gauge, MessageSquareText, Plus, Star, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScoreBadge } from "@/components/survey/ResultsTab";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { meQuery } from "@/lib/auth";
import { formatDate, formatDateTime } from "@/lib/format";
import { analyticsQuery, todayIn, wordResultsQuery, zonedDayStart, type QuestionCard, type ResultFilters, type SurveyDetail } from "@/lib/surveys";
import { cn } from "@/lib/utils";

type Range = "7" | "30" | "90" | "365";
type LT = { ar: string; en: string };

/** Percent change, or null when there is nothing to compare with. */
const change = (now: number | null, before: number | null) => (now == null || before == null || before === 0 ? null : Math.round(((now - before) / before) * 100));

function Delta({ value, suffix = "%" }: { value: number | null; suffix?: string }) {
  const { t } = useTranslation();
  if (value == null) return <span className="text-xs text-muted-foreground">{t("analytics.noCompare")}</span>;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium", up ? "text-success" : "text-destructive")}>
      <Icon className="size-3.5" />
      <span dir="ltr">
        {up ? "+" : ""}
        {value}
        {suffix}
      </span>
      <span className="ms-1 font-normal text-muted-foreground">{t("analytics.vsPrevious")}</span>
    </span>
  );
}

export function Tile({ label, value, sub, icon: Icon }: { label: string; value: React.ReactNode; sub?: React.ReactNode; icon: typeof Star }) {
  return (
    <Card className="gap-2 px-5 py-4 shadow-none">
      <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
        <Icon className="size-4" />
        {label}
      </p>
      <p className="font-display text-3xl font-bold tabular-nums">{value}</p>
      {sub}
    </Card>
  );
}

/** Daily responses as thin bars, one per day, with a native hover tooltip. */
export function Timeline({ data, tz, lang }: { data: { date: string; count: number; avgScore?: number | null }[]; tz: string; lang: string }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...data.map((d) => d.count));
  const label = (d: string) => formatDate(`${d}T12:00:00Z`, "UTC", lang);
  return (
    <div>
      <div className="flex h-40 items-end gap-[2px]" dir="ltr" role="img" aria-label={t("analytics.timeline")}>
        {data.map((d) => (
          <div
            key={d.date}
            className="group relative flex h-full min-w-0 flex-1 items-end"
            title={`${label(d.date)}: ${t("results.count", { count: d.count })}${d.avgScore != null ? ` · ★ ${d.avgScore.toFixed(1)}` : ""}`}
          >
            <div
              className={cn("w-full rounded-t-[4px] bg-primary transition-colors group-hover:bg-primary/70", d.count === 0 && "bg-muted")}
              style={{ height: d.count === 0 ? 2 : `${Math.max(4, (d.count / max) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground" dir="ltr">
        <span dir={lang === "ar" ? "rtl" : "ltr"}>{data[0] && label(data[0].date)}</span>
        <span dir={lang === "ar" ? "rtl" : "ltr"}>{data.at(-1) && label(data.at(-1)!.date)}</span>
      </div>
      <span className="sr-only">{tz}</span>
    </div>
  );
}

/** Horizontal bars with the count and share beside each. */
export function Bars({ rows }: { rows: { key: string; label: React.ReactNode; count: number }[] }) {
  const total = rows.reduce((a, r) => a + r.count, 0);
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    // One grid for all rows, so every bar starts and ends at the same place.
    <ul className="grid grid-cols-[minmax(3rem,max-content)_minmax(3rem,1fr)_auto] items-center gap-x-3 gap-y-2 text-sm">
      {rows.map((r) => (
        <li key={r.key} className="contents">
          <span className="min-w-0 max-w-56 truncate">{r.label}</span>
          <div className="h-3 overflow-hidden rounded-full bg-muted" title={`${r.count}`}>
            <div className="h-full rounded-full bg-primary" style={{ width: `${(r.count / max) * 100}%` }} />
          </div>
          <span className="text-end tabular-nums text-muted-foreground">
            {r.count}
            <span className="ms-1 text-xs">({total ? Math.round((r.count / total) * 100) : 0}%)</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

function NpsBar({ nps }: { nps: NonNullable<Extract<QuestionCard, { kind: "scale" }>["nps"]> }) {
  const { t } = useTranslation();
  const seg = [
    { key: "detractors", n: nps.detractors, cls: "bg-destructive" },
    { key: "passives", n: nps.passives, cls: "bg-muted-foreground/40" },
    { key: "promoters", n: nps.promoters, cls: "bg-success" },
  ];
  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-medium">NPS</span>
        <span className="font-display text-2xl font-bold tabular-nums" dir="ltr">
          {nps.nps ?? "—"}
        </span>
      </div>
      {nps.total > 0 && (
        <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" dir="ltr">
          {seg.map((s) => (s.n ? <div key={s.key} className={s.cls} style={{ flexGrow: s.n }} title={`${t(`analytics.nps.${s.key}`)}: ${s.n}`} /> : null))}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 text-xs">
        {[...seg].reverse().map((s) => (
          <div key={s.key} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-sm", s.cls)} />
            <span className="text-muted-foreground">{t(`analytics.nps.${s.key}`)}</span>
            <span className="ms-auto tabular-nums">{nps.total ? Math.round((s.n / nps.total) * 100) : 0}%</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function WordCloud({ words, hidden, onPick, onHide }: { words: { word: string; count: number }[]; hidden: Set<string>; onPick: (w: string) => void; onHide: (w: string) => void }) {
  const { t } = useTranslation();
  const shown = words.filter((w) => !hidden.has(w.word)).slice(0, 40);
  if (!shown.length) return <p className="text-sm text-muted-foreground">{t("analytics.noWords")}</p>;
  const max = Math.max(...shown.map((w) => w.count));
  const min = Math.min(...shown.map((w) => w.count));
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 py-2">
      {shown.map((w) => {
        const k = max === min ? 0.5 : (w.count - min) / (max - min);
        return (
          <span key={w.word} className="group inline-flex items-center">
            <button
              type="button"
              onClick={() => onPick(w.word)}
              className="rounded px-1 text-primary transition hover:bg-primary/10"
              style={{ fontSize: `${0.8 + k * 1.1}rem`, opacity: 0.6 + k * 0.4, fontWeight: k > 0.6 ? 700 : 500 }}
              title={t("analytics.wordTimes", { count: w.count })}
            >
              {w.word}
            </button>
            <button
              type="button"
              onClick={() => onHide(w.word)}
              className="hidden rounded p-0.5 text-muted-foreground group-hover:inline-flex hover:bg-muted"
              aria-label={t("analytics.hideWord", { word: w.word })}
            >
              <X className="size-3" />
            </button>
          </span>
        );
      })}
    </div>
  );
}

function QuestionCardView({
  card,
  index,
  lang,
  hiddenWords,
  onPickWord,
  onHideWord,
  onHide,
}: {
  card: QuestionCard;
  index: number;
  lang: "ar" | "en";
  hiddenWords: Set<string>;
  onPickWord: (w: string) => void;
  onHideWord: (w: string) => void;
  onHide: () => void;
}) {
  const { t } = useTranslation();
  const text = (x: LT) => x[lang] || x.ar || x.en;
  return (
    <Card className="gap-4 shadow-none">
      <CardHeader className="flex flex-row items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-muted-foreground">
            {index + 1}. {t(`questionTypes.${card.type}`)}
          </p>
          <CardTitle className="text-base leading-relaxed">{text(card.text)}</CardTitle>
          <p className="text-xs text-muted-foreground">
            {t("analytics.answered", { count: card.answered })}
            {card.notApplicable > 0 && ` · ${t("analytics.na", { count: card.notApplicable })}`}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="size-8 shrink-0" onClick={onHide} aria-label={t("analytics.hideQuestion")} title={t("analytics.hideQuestion")}>
          <EyeOff />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {card.kind === "scale" && (
          <>
            {card.avg != null && (
              <p className="text-sm">
                {t("analytics.average")}: <span className="font-semibold tabular-nums">{card.avg.toFixed(1)}</span>
                <span className="text-muted-foreground"> / {card.max}</span>
              </p>
            )}
            {card.nps && <NpsBar nps={card.nps} />}
            <div className="flex h-28 items-end gap-1" dir="ltr">
              {(() => {
                const max = Math.max(1, ...card.distribution.map((d) => d.count));
                return card.distribution.map((d) => (
                  <div key={d.value} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" title={`${d.value}: ${d.count}`}>
                    <span className="text-[10px] tabular-nums text-muted-foreground">{d.count || ""}</span>
                    <div className={cn("w-full rounded-t-[4px]", d.count ? "bg-primary" : "bg-muted")} style={{ height: d.count ? `${Math.max(6, (d.count / max) * 100)}%` : 2 }} />
                    <span className="text-xs tabular-nums">{d.value}</span>
                  </div>
                ));
              })()}
            </div>
          </>
        )}
        {card.kind === "choice" && (
          <Bars
            rows={[
              ...card.options.map((o) => ({ key: o.id, label: text(o.label), count: o.count })),
              ...(card.other ? [{ key: "other", label: t("analytics.other"), count: card.other }] : []),
            ]}
          />
        )}
        {card.kind === "text" && <WordCloud words={card.words} hidden={hiddenWords} onPick={onPickWord} onHide={onHideWord} />}
        {card.kind === "count" && <p className="text-sm text-muted-foreground">{t("analytics.countOnly")}</p>}
      </CardContent>
    </Card>
  );
}

/** Question+value pairs that can filter the analytics (scales and choices). */
function filterChoices(survey: SurveyDetail, lang: "ar" | "en") {
  const out: { questionId: string; label: string; values: { value: string | number; label: string }[] }[] = [];
  survey.content.sections
    .flatMap((s) => s.questions)
    .forEach((q, i) => {
      const label = `${i + 1}. ${q.text[lang] || q.text.ar}`;
      if (q.type === "RATING" || q.type === "OPINION_SCALE") {
        const min = q.type === "OPINION_SCALE" && q.startAtZero ? 0 : 1;
        const max = q.max ?? 5;
        out.push({ questionId: q.id, label, values: Array.from({ length: max - min + 1 }, (_, k) => ({ value: min + k, label: String(min + k) })) });
      } else if (q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") {
        out.push({ questionId: q.id, label, values: (q.options ?? []).map((o) => ({ value: o.id, label: o.label[lang] || o.label.ar })) });
      }
    });
  return out;
}

export function AnalyticsTab({ survey }: { survey: SurveyDetail }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const lang = i18n.language === "en" ? "en" : "ar";
  const [range, setRange] = useState<Range>("30");
  const [answerFilters, setAnswerFilters] = useState<{ questionId: string; values: (string | number)[] }[]>([]);
  const [pickQ, setPickQ] = useState<string>("");
  const [hiddenQs, setHiddenQs] = useState<Set<string>>(new Set());
  const [hiddenWords, setHiddenWords] = useState<Set<string>>(new Set());
  const [word, setWord] = useState<{ qid: string; word: string } | null>(null);

  const filters: ResultFilters = useMemo(
    () => ({ from: zonedDayStart(todayIn(tz, Number(range) - 1), tz), to: zonedDayStart(todayIn(tz), tz, true), filters: answerFilters }),
    [range, tz, answerFilters],
  );
  const { data, isLoading, isFetching } = useQuery(analyticsQuery(survey.id, filters));
  const choices = useMemo(() => filterChoices(survey, lang), [survey, lang]);
  const picked = choices.find((c) => c.questionId === pickQ);
  const words = useQuery({ ...wordResultsQuery(survey.id, word?.qid ?? "", word?.word ?? "", filters), enabled: !!word });

  if (isLoading || !data) return <Skeleton className="h-96 w-full rounded-xl" />;
  const o = data.overview;
  const npsCard = data.questions.find((q): q is Extract<QuestionCard, { kind: "scale" }> => q.kind === "scale" && !!q.nps);
  const addFilter = (questionId: string, value: string | number) => {
    const existing = answerFilters.find((f) => f.questionId === questionId);
    setAnswerFilters(
      existing
        ? answerFilters.map((f) => (f.questionId === questionId && !f.values.includes(value) ? { ...f, values: [...f.values, value] } : f))
        : [...answerFilters, { questionId, values: [value] }],
    );
    setPickQ("");
  };
  const valueLabel = (qid: string, v: string | number) => choices.find((c) => c.questionId === qid)?.values.find((x) => x.value === v)?.label ?? String(v);

  return (
    <div className={cn("space-y-4 transition-opacity", isFetching && "opacity-70")}>
      {/* Filters */}
      <Card className="gap-3 p-3 shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={range} onValueChange={(v) => setRange(v as Range)}>
            <SelectTrigger className="h-9 w-40" aria-label={t("analytics.range")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(["7", "30", "90", "365"] as const).map((r) => (
                <SelectItem key={r} value={r}>
                  {t(`analytics.ranges.${r}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {choices.length > 0 && (
            <>
              <Select value={pickQ} onValueChange={setPickQ}>
                <SelectTrigger className="h-9 w-56 max-w-full" aria-label={t("analytics.filterByAnswer")}>
                  <Filter className="size-4" />
                  <SelectValue placeholder={t("analytics.filterByAnswer")} />
                </SelectTrigger>
                <SelectContent>
                  {choices.map((c) => (
                    <SelectItem key={c.questionId} value={c.questionId}>
                      <span className="block max-w-64 truncate">{c.label}</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {picked && (
                <Select value="" onValueChange={(v) => addFilter(picked.questionId, picked.values.find((x) => String(x.value) === v)!.value)}>
                  <SelectTrigger className="h-9 w-40">
                    <Plus className="size-4" />
                    <SelectValue placeholder={t("analytics.pickAnswer")} />
                  </SelectTrigger>
                  <SelectContent>
                    {picked.values.map((v) => (
                      <SelectItem key={String(v.value)} value={String(v.value)}>
                        {v.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </>
          )}
          {hiddenQs.size > 0 && (
            <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setHiddenQs(new Set())}>
              {t("analytics.showHidden", { count: hiddenQs.size })}
            </Button>
          )}
        </div>
        {answerFilters.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {answerFilters.flatMap((f) =>
              f.values.map((v) => (
                <Badge key={`${f.questionId}-${v}`} variant="secondary" className="gap-1 py-1">
                  <span className="max-w-48 truncate">{choices.find((c) => c.questionId === f.questionId)?.label}</span>: {valueLabel(f.questionId, v)}
                  <button
                    type="button"
                    aria-label={t("results.clear")}
                    onClick={() =>
                      setAnswerFilters(answerFilters.map((x) => (x.questionId === f.questionId ? { ...x, values: x.values.filter((y) => y !== v) } : x)).filter((x) => x.values.length))
                    }
                  >
                    <X className="size-3" />
                  </button>
                </Badge>
              )),
            )}
          </div>
        )}
      </Card>

      {/* Headline numbers */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Tile icon={MessageSquareText} label={t("responses.total")} value={o.total} sub={<Delta value={change(o.total, data.previous.total)} />} />
        <Tile
          icon={Star}
          label={t("responses.avg")}
          value={o.avgScore == null ? "—" : o.avgScore.toFixed(1)}
          sub={<Delta value={o.avgScore != null && data.previous.avgScore != null ? Math.round((o.avgScore - data.previous.avgScore) * 10) / 10 : null} suffix="" />}
        />
        <Tile icon={Gauge} label="NPS" value={<span dir="ltr">{npsCard?.nps?.nps ?? "—"}</span>} sub={<span className="text-xs text-muted-foreground">{npsCard ? t("analytics.npsFrom", { count: npsCard.nps!.total }) : t("analytics.noNps")}</span>} />
      </div>

      {o.total === 0 ? (
        <Card className="items-center gap-2 py-12 text-center shadow-none">
          <p className="font-semibold">{t("analytics.empty")}</p>
          <p className="text-sm text-muted-foreground">{t("analytics.emptyHint")}</p>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card className="gap-4 shadow-none">
              <CardHeader>
                <CardTitle className="text-base">{t("analytics.timeline")}</CardTitle>
              </CardHeader>
              <CardContent>
                <Timeline data={o.timeline} tz={tz} lang={i18n.language} />
              </CardContent>
            </Card>
            <Card className="gap-4 shadow-none">
              <CardHeader>
                <CardTitle className="text-base">{t("analytics.stars")}</CardTitle>
              </CardHeader>
              <CardContent>
                <Bars
                  rows={[...o.starDistribution].reverse().map((s) => ({
                    key: String(s.stars),
                    label: (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        {s.stars} <Star className="size-3.5 fill-star text-star" />
                      </span>
                    ),
                    count: s.count,
                  }))}
                />
              </CardContent>
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {data.questions.map((card, i) =>
              hiddenQs.has(card.id) ? null : (
                <QuestionCardView
                  key={card.id}
                  card={card}
                  index={i}
                  lang={lang}
                  hiddenWords={hiddenWords}
                  onPickWord={(w) => setWord({ qid: card.id, word: w })}
                  onHideWord={(w) => setHiddenWords(new Set([...hiddenWords, w]))}
                  onHide={() => setHiddenQs(new Set([...hiddenQs, card.id]))}
                />
              ),
            )}
          </div>

          <Card className="gap-3 shadow-none">
            <CardHeader>
              <CardTitle className="text-base">{t("analytics.latest")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ul className="divide-y text-sm">
                {data.latest.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-3 py-2">
                    <span dir="ltr">{r.pubId}</span>
                    <span className="text-muted-foreground">{formatDateTime(r.submittedAt, tz, i18n.language)}</span>
                    <ScoreBadge score={r.score} />
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        </>
      )}

      <Dialog open={!!word} onOpenChange={(v) => !v && setWord(null)}>
        <DialogContent className="max-h-[85svh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("analytics.wordTitle", { word: word?.word })}</DialogTitle>
          </DialogHeader>
          {words.isLoading ? (
            <Skeleton className="h-32" />
          ) : (
            <ul className="space-y-2">
              {words.data?.results.map((r) => (
                <li key={r.id} className="rounded-lg border p-3 text-sm">
                  <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span dir="ltr">{r.pubId}</span>
                    <ScoreBadge score={r.score} />
                  </div>
                  <p className="whitespace-pre-wrap">{r.text}</p>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
