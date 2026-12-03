import { useQuery } from "@tanstack/react-query";
import { Check, Copy, Loader2, Sparkles } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { aiStatusQuery, useSuggestReply } from "@/lib/ai";

/** Drafts a reply to the customer that the employee edits and copies. Nothing is sent from here. */
export function SuggestReply({ complaintId }: { complaintId: string }) {
  const { t, i18n } = useTranslation();
  const { data: enabled } = useQuery(aiStatusQuery);
  const suggest = useSuggestReply(complaintId);
  const errorText = useErrorText();
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const err = errorText(suggest.error);

  return (
    <section className="space-y-2 rounded-lg border border-dashed p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          <Sparkles className="size-4 text-primary" />
          {t("ai.replyTitle")}
        </h3>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!enabled || suggest.isPending}
          onClick={() => void suggest.mutateAsync(i18n.language === "en" ? "en" : "ar").then(setText).catch(() => undefined)}
        >
          {suggest.isPending ? <Loader2 className="animate-spin" /> : <Sparkles />}
          {text ? t("ai.again") : t("ai.suggest")}
        </Button>
      </div>
      {!enabled && <p className="text-xs text-muted-foreground">{t("ai.notEnabled")}</p>}
      {err && <FormError text={err.message} />}
      {text && (
        <>
          <Textarea dir="auto" value={text} onChange={(e) => setText(e.target.value)} rows={4} aria-label={t("ai.replyTitle")} />
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">{t("ai.replyHint")}</p>
            <Button
              type="button"
              size="sm"
              onClick={() =>
                void navigator.clipboard
                  .writeText(text)
                  .then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1500);
                  })
                  .catch(() => undefined)
              }
            >
              {copied ? <Check /> : <Copy />}
              {copied ? t("embed.copied") : t("ai.copy")}
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
