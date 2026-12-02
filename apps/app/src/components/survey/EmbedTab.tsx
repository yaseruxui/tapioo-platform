import { useQuery } from "@tanstack/react-query";
import { embedSettingsSchema, type EmbedSettings } from "@tapioo/shared";
import { Check, Code2, Copy, ExternalLink, Loader2, MessageSquareText, RefreshCw } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { embedQuery, embedSnippet, embedUrl, useResetEmbedToken, useSaveEmbed } from "@/lib/embed";
import type { SurveyDetail } from "@/lib/surveys";
import { EMBED_HEIGHT_MESSAGE } from "@/routes/embed-widget";

const NONE = "__none";

function Row({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 py-4 first:pt-0 last:pb-0 md:grid-cols-[minmax(0,14rem)_1fr] md:items-center md:gap-8">
      <div className="space-y-1">
        <p className="text-sm font-medium">{title}</p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Owner-only: choose which customer comments appear on the business's website, and get the code to paste there. */
export function EmbedTab({ survey }: { survey: SurveyDetail }) {
  const { t, i18n } = useTranslation();
  const ui = i18n.language === "en" ? "en" : "ar";
  const { data: widget, isLoading } = useQuery(embedQuery(survey.id));
  const save = useSaveEmbed(survey.id);
  const reset = useResetEmbedToken(survey.id);
  const errorText = useErrorText();
  const [confirmReset, setConfirmReset] = useState(false);
  const [copied, setCopied] = useState(false);
  const [previewKey, setPreviewKey] = useState(0);
  const [previewHeight, setPreviewHeight] = useState(420);
  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      const d = e.data as { type?: string; token?: string; height?: number } | null;
      if (e.origin !== window.location.origin || d?.type !== EMBED_HEIGHT_MESSAGE || d.token !== widget?.token || typeof d.height !== "number") return;
      setPreviewHeight(Math.min(1600, Math.max(160, d.height)));
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [widget?.token]);

  const questions = useMemo(() => survey.content.sections.flatMap((s) => s.questions), [survey.content]);
  const textQs = questions.filter((q) => q.type === "TEXT");
  const nameQs = questions.filter((q) => q.type === "PERSONAL_DATA" && q.fields?.some((f) => f.type === "text"));
  const label = (q: (typeof questions)[number], i: number) => q.text[ui] || q.text.ar || q.text.en || t("embed.questionN", { n: i + 1 });

  const [form, setForm] = useState<EmbedSettings | null>(null);
  useEffect(() => {
    if (isLoading || form) return;
    setForm(
      widget
        ? { ...widget }
        : embedSettingsSchema.parse({ textQuestionId: textQs[0]?.id ?? "x", nameQuestionId: nameQs[0]?.id ?? null }),
    );
  }, [isLoading, widget, form, textQs, nameQs]);

  const langs: ("ar" | "en")[] = survey.content.language === "both" ? ["ar", "en"] : [survey.content.language === "en" ? "en" : "ar"];
  const [snippetLang, setSnippetLang] = useState<"ar" | "en">(langs[0]!);

  if (isLoading || !form)
    return (
      <div className="space-y-4">
        <Skeleton className="h-72 rounded-xl" />
        <Skeleton className="h-40 rounded-xl" />
      </div>
    );

  if (textQs.length === 0)
    return (
      <Card className="shadow-none">
        <CardContent className="grid place-items-center gap-3 py-12 text-center">
          <div className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
            <MessageSquareText className="size-6" />
          </div>
          <p className="font-medium">{t("embed.noTextTitle")}</p>
          <p className="max-w-sm text-sm text-muted-foreground">{t("embed.noTextHint")}</p>
        </CardContent>
      </Card>
    );

  const set = (patch: Partial<EmbedSettings>) => setForm((f) => ({ ...f!, ...patch }));
  const err = errorText(save.error);
  const dirty = !widget || JSON.stringify(embedSettingsSchema.parse(widget)) !== JSON.stringify(form);
  const snippet = widget ? embedSnippet(widget.token, langs.length > 1 ? snippetLang : undefined) : "";
  const num = (v: string, min: number, max: number, fallback: number) => {
    const n = Number.parseInt(v, 10);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
  };

  return (
    <div className="space-y-4">
      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-base">{t("embed.title")}</CardTitle>
          <CardDescription>{t("embed.subtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save.mutateAsync(form).then(() => setPreviewKey((k) => k + 1)).catch(() => undefined);
            }}
          >
            <div className="divide-y">
              <Row title={t("embed.active")} hint={t("embed.activeHint")}>
                <Switch checked={form.active} onCheckedChange={(active) => set({ active })} aria-label={t("embed.active")} />
              </Row>
              <Row title={t("embed.textQuestion")} hint={t("embed.textQuestionHint")}>
                <Select value={form.textQuestionId} onValueChange={(v) => set({ textQuestionId: v })}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {textQs.map((q) => (
                      <SelectItem key={q.id} value={q.id}>
                        {label(q, questions.indexOf(q))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
              <Row title={t("embed.nameQuestion")} hint={t("embed.nameQuestionHint")}>
                <Select value={form.nameQuestionId ?? NONE} onValueChange={(v) => set({ nameQuestionId: v === NONE ? null : v })}>
                  <SelectTrigger className="h-10 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>{t("embed.noName")}</SelectItem>
                    {nameQs.map((q) => (
                      <SelectItem key={q.id} value={q.id}>
                        {label(q, questions.indexOf(q))}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
              <Row title={t("embed.minStars")} hint={t("embed.minStarsHint")}>
                <Select value={String(form.minStars)} onValueChange={(v) => set({ minStars: Number(v) })}>
                  <SelectTrigger className="h-10 w-full sm:w-48">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {t("embed.starsAndUp", { count: n })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Row>
              <Row title={t("embed.minLength")} hint={t("embed.minLengthHint")}>
                <Input type="number" inputMode="numeric" min={0} max={300} value={form.minLength} onChange={(e) => set({ minLength: num(e.target.value, 0, 300, 0) })} className="h-10 w-full sm:w-48" />
              </Row>
              <Row title={t("embed.maxItems")}>
                <Input type="number" inputMode="numeric" min={1} max={50} value={form.maxItems} onChange={(e) => set({ maxItems: num(e.target.value, 1, 50, 1) })} className="h-10 w-full sm:w-48" />
              </Row>
              <Row title={t("embed.showDate")}>
                <Switch checked={form.showDate} onCheckedChange={(showDate) => set({ showDate })} aria-label={t("embed.showDate")} />
              </Row>
            </div>
            <p className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">{t("embed.privacy")}</p>
            {err && <FormError text={err.message} />}
            <div className="flex justify-end">
              <Button type="submit" disabled={save.isPending || !dirty}>
                {save.isPending && <Loader2 className="animate-spin" />}
                {widget ? t("common.save") : t("embed.create")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {widget && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Code2 className="size-4" />
              {t("embed.code")}
            </CardTitle>
            <CardDescription>{t("embed.codeHint")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {survey.status === "DRAFT" && <p className="rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">{t("embed.draftHint")}</p>}
            {!widget.active && <p className="rounded-lg border bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">{t("embed.offHint")}</p>}
            {langs.length > 1 && (
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium">{t("embed.language")}</span>
                <Select value={snippetLang} onValueChange={(v) => setSnippetLang(v as "ar" | "en")}>
                  <SelectTrigger className="h-9 w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ar">العربية</SelectItem>
                    <SelectItem value="en">English</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            <Textarea readOnly dir="ltr" value={snippet} rows={5} className="font-mono text-xs break-all" onFocus={(e) => e.currentTarget.select()} aria-label={t("embed.code")} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() =>
                  void navigator.clipboard
                    .writeText(snippet)
                    .then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    })
                    .catch(() => undefined)
                }
              >
                {copied ? <Check /> : <Copy />}
                {copied ? t("embed.copied") : t("embed.copy")}
              </Button>
              <Button type="button" variant="outline" asChild>
                <a href={embedUrl(widget.token, langs.length > 1 ? snippetLang : undefined)} target="_blank" rel="noopener">
                  <ExternalLink />
                  {t("embed.open")}
                </a>
              </Button>
              <Button type="button" variant="ghost" className="text-muted-foreground" onClick={() => setConfirmReset(true)}>
                <RefreshCw />
                {t("embed.reset")}
              </Button>
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">{t("embed.preview")}</p>
              <div className="overflow-hidden rounded-xl border bg-muted/30 p-1">
                <iframe
                  key={`${widget.token}-${previewKey}-${snippetLang}`}
                  src={embedUrl(widget.token, langs.length > 1 ? snippetLang : undefined)}
                  title={t("embed.preview")}
                  style={{ height: previewHeight }}
                  className="w-full border-0"
                />
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={confirmReset} onOpenChange={setConfirmReset}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("embed.resetTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("embed.resetConfirm")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={reset.isPending}
              onClick={(e) => {
                e.preventDefault();
                void reset.mutateAsync().finally(() => setConfirmReset(false));
              }}
            >
              {reset.isPending && <Loader2 className="animate-spin" />}
              {t("embed.reset")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
