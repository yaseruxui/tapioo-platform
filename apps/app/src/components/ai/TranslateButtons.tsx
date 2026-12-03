import { useQuery } from "@tanstack/react-query";
import type { SurveyContent } from "@tapioo/shared";
import { Languages, Loader2 } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
import { Button } from "@/components/ui/button";
import { aiStatusQuery, useTranslateSurvey } from "@/lib/ai";

/** Fills the empty side of every text from the other language, into the unsaved draft. The owner reviews, then saves. */
export function TranslateButtons({ surveyId, content, onDone }: { surveyId: string; content: SurveyContent; onDone: (c: SurveyContent) => void }) {
  const { t } = useTranslation();
  const { data: enabled } = useQuery(aiStatusQuery);
  const translate = useTranslateSurvey(surveyId);
  const errorText = useErrorText();
  const [result, setResult] = useState<number | null>(null);
  const [busy, setBusy] = useState<"en" | "ar" | null>(null);
  const err = errorText(translate.error);

  const run = (from: "ar" | "en", to: "ar" | "en") => {
    setBusy(to);
    setResult(null);
    void translate
      .mutateAsync({ content, from, to })
      .then((r) => {
        onDone(r.content);
        setResult(r.translated);
      })
      .catch(() => undefined)
      .finally(() => setBusy(null));
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" size="sm" disabled={!enabled || !!busy} onClick={() => run("ar", "en")}>
          {busy === "en" ? <Loader2 className="animate-spin" /> : <Languages />}
          {t("ai.fillEnglish")}
        </Button>
        <Button type="button" variant="outline" size="sm" disabled={!enabled || !!busy} onClick={() => run("en", "ar")}>
          {busy === "ar" ? <Loader2 className="animate-spin" /> : <Languages />}
          {t("ai.fillArabic")}
        </Button>
      </div>
      {!enabled && <p className="text-xs text-muted-foreground">{t("ai.notEnabled")}</p>}
      {result !== null && <p className="text-xs text-muted-foreground">{result ? t("ai.translated", { count: result }) : t("ai.nothingToTranslate")}</p>}
      {err && <FormError text={err.message} />}
    </div>
  );
}
