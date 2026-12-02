import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ApiRequestError } from "@/lib/api";
import { cn } from "@/lib/utils";

/** Turns an API error into a message in the current UI language, plus the field it belongs to. */
export function useErrorText() {
  const { t, i18n } = useTranslation();
  return (err: unknown): { message: string; field?: string } | null => {
    if (!err) return null;
    if (!(err instanceof ApiRequestError)) return { message: t("errors.network") };
    const { code, param, message } = err.body;
    if (code === "invalid_input" && param) {
      const key = `errors.fields.${param}`;
      // Arabic UI can show the server's own Arabic message; English uses our copy.
      return { field: param, message: i18n.exists(key) ? t(key) : i18n.language === "ar" ? message : t("errors.generic") };
    }
    const key = `errors.${code}`;
    if (i18n.exists(key)) return { message: t(key), field: param };
    return { message: i18n.language === "ar" ? message : t("errors.generic") };
  };
}

export function FormError({ text }: { text: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      {text}
    </div>
  );
}

export function Field({
  id,
  label,
  error,
  hint,
  aside,
  className,
  ...input
}: React.ComponentProps<typeof Input> & { id: string; label: string; error?: string; hint?: string; aside?: ReactNode }) {
  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center justify-between">
        <Label htmlFor={id}>{label}</Label>
        {aside}
      </div>
      <Input id={id} name={id} aria-invalid={error ? true : undefined} className="h-11" {...input} />
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

/** Save button with a short "saved" confirmation next to it. */
export function SaveBar({ pending, saved, disabled, label, extra }: { pending: boolean; saved: boolean; disabled?: boolean; label?: string; extra?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap items-center gap-3 border-t pt-5">
      <Button type="submit" disabled={pending || disabled} className="h-10 min-w-28">
        {pending && <Loader2 className="animate-spin" />}
        {label ?? t("common.save")}
      </Button>
      {saved && !pending && (
        <span role="status" className="inline-flex items-center gap-1.5 text-sm text-success">
          <CheckCircle2 className="size-4" />
          {t("common.saved")}
        </span>
      )}
      {extra && <div className="ms-auto">{extra}</div>}
    </div>
  );
}
