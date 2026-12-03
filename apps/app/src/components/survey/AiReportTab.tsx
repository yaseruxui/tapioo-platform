import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Lightbulb, Loader2, MessageSquareQuote, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { aiReportsQuery, aiStatusQuery, useRunAiReport, type SavedAiReport } from "@/lib/ai";
import { formatDateTime } from "@/lib/format";
import { meQuery } from "@/lib/auth";
import type { SurveyDetail } from "@/lib/surveys";
import { cn } from "@/lib/utils";

const RANGES = ["30", "90", "all"] as const;
type Range = (typeof RANGES)[number];

const SENTIMENT: Record<string, string> = {
  positive: "border-success/30 bg-success/10 text-success",
  mixed: "border-warning/40 bg-warning/10 text-foreground",
  negative: "border-destructive/30 bg-destructive/10 text-destructive",
};

/** What customers are saying, read from the survey's comments by AI. Contact details are removed before anything is sent. */
export function AiReportTab({ survey }: { survey: SurveyDetail }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "ar";
  const { data: enabled, isLoading: statusLoading } = useQuery(aiStatusQuery);
  const { data: reports, isLoading } = useQuery({ ...aiReportsQuery(survey.id), enabled: !!enabled });
  const { data: me } = useQuery(meQuery);
  const run = useRunAiReport(survey.id);
  const errorText = useErrorText();
  const [range, setRange] = useState<Range>("30");
  const [shownId, setShownId] = useState<string | null>(null);
  const err = errorText(run.error);
  const tz = me?.customer.timezone ?? "Africa/Cairo";

  if (statusLoading) return <Skeleton className="h-60 rounded-xl" />;
  if (!enabled)
    return (
      <Card className="shadow-none">
        <CardContent className="grid place-items-center gap-3 py-12 text-center">
          <div className="grid size-12 place-items-center rounded-full bg-primary/10 text-primary">
            <Sparkles className="size-6" />
          </div>
          <p className="font-medium">{t("ai.reportTitle")}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{t("ai.notEnabledLong")}</p>
        </CardContent>
      </Card>
    );

  const shown = reports?.find((r) => r.id === shownId) ?? reports?.[0];
  const generate = () => {
    const from = range === "all" ? undefined : new Date(Date.now() - Number(range) * 86_400_000).toISOString();
    void run.mutateAsync({ from, language: lang }).then((r) => setShownId(r.id)).catch(() => undefined);
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            {t("ai.reportTitle")}
          </CardTitle>
          <CardDescription>{t("ai.reportHint")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Select value={range} onValueChange={(v) => setRange(v as Range)}>
              <SelectTrigger className="h-9 w-44" aria-label={t("ai.range")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RANGES.map((r) => (
                  <SelectItem key={r} value={r}>
                    {t(`ai.ranges.${r}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button onClick={generate} disabled={run.isPending}>
              {run.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
              {run.isPending ? t("ai.generating") : t("ai.generate")}
            </Button>
            {reports && reports.length > 1 && (
              <Select value={shown?.id} onValueChange={setShownId}>
                <SelectTrigger className="ms-auto h-9 w-56" aria-label={t("ai.history")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reports.map((r) => (
                    <SelectItem key={r.id} value={r.id}>
                      {formatDateTime(r.createdAt, tz, lang)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
          {err && <FormError text={err.message} />}
        </CardContent>
      </Card>

      {isLoading ? (
        <Skeleton className="h-60 rounded-xl" />
      ) : !shown ? (
        <Card className="shadow-none">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">{t("ai.noReports")}</CardContent>
        </Card>
      ) : (
        <ReportView r={shown} tz={tz} />
      )}
    </div>
  );
}

function ReportView({ r, tz }: { r: SavedAiReport; tz: string }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language === "en" ? "en" : "ar";
  const rep = r.report;
  return (
    <div dir={r.language === "ar" ? "rtl" : "ltr"} lang={r.language} className="space-y-4">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">{t("ai.summary")}</CardTitle>
          <CardDescription>
            {t("ai.basedOn", { responses: r.responses, comments: r.comments })} · {formatDateTime(r.createdAt, tz, lang)}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="leading-relaxed whitespace-pre-line">{rep.summary}</p>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <ListCard title={t("ai.strengths")} icon={<ThumbsUp className="size-4 text-success" />} items={rep.strengths} empty={t("ai.none")} />
        <ListCard title={t("ai.issues")} icon={<ThumbsDown className="size-4 text-destructive" />} items={rep.issues} empty={t("ai.none")} />
      </div>

      {rep.topics.length > 0 && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("ai.topics")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {rep.topics.map((tp) => (
                <li key={tp.name} className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex min-w-0 items-center gap-2 sm:w-56 sm:shrink-0">
                    <span className="truncate font-medium">{tp.name}</span>
                    <Badge variant="outline" className={cn("shrink-0", SENTIMENT[tp.sentiment])}>
                      {t(`ai.sentiment.${tp.sentiment}`)}
                    </Badge>
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-xs text-muted-foreground">{t("ai.mentions", { count: tp.mentions })}</p>
                    {tp.quote && (
                      <p className="flex gap-1.5 text-sm text-muted-foreground">
                        <MessageSquareQuote className="mt-0.5 size-4 shrink-0" />
                        <span dir="auto">«{tp.quote}»</span>
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}

      <ListCard title={t("ai.actions")} icon={<Lightbulb className="size-4 text-primary" />} items={rep.actions} empty={t("ai.none")} check />
      <p className="text-xs text-muted-foreground">{t("ai.disclaimer")}</p>
    </div>
  );
}

function ListCard({ title, icon, items, empty, check }: { title: string; icon: React.ReactNode; items: string[]; empty: string; check?: boolean }) {
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {icon}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{empty}</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {items.map((x) => (
              <li key={x} className="flex gap-2">
                {check ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : <span className="mt-2 size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />}
                <span>{x}</span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
