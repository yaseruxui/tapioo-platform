import type { LocalText, QuestionType, SurveyContent, SurveyQuestion } from "@tapioo/shared";
import { isScored, newId, PERSONAL_FIELD_TYPES, RATING_SHAPES } from "@tapioo/shared";
import {
  AlignLeft,
  ArrowDown,
  ArrowUp,
  CircleDot,
  Copy,
  Gauge,
  ListChecks,
  Plus,
  Star,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

export const QUESTION_META: Partial<Record<QuestionType, { icon: LucideIcon; tone: string }>> = {
  RATING: { icon: Star, tone: "bg-star/10 text-star" },
  OPINION_SCALE: { icon: Gauge, tone: "bg-success/10 text-success" },
  SINGLE_CHOICE: { icon: CircleDot, tone: "bg-primary/10 text-primary" },
  MULTIPLE_CHOICE: { icon: ListChecks, tone: "bg-[#4536f1]/10 text-[#4536f1]" },
  TEXT: { icon: AlignLeft, tone: "bg-[#1ebff4]/10 text-[#0e9fcc]" },
  PERSONAL_DATA: { icon: UserRound, tone: "bg-warning/10 text-warning" },
};
/** Types the editor offers. Media upload needs file storage and comes later. */
export const ADDABLE_TYPES = Object.keys(QUESTION_META) as QuestionType[];

type Langs = ("ar" | "en")[];
export const langsOf = (c: SurveyContent): Langs => (c.language === "both" ? ["ar", "en"] : [c.language]);

/** One input per survey language. With two languages each gets a small tag. */
export function LocalInput({
  value,
  onChange,
  langs,
  placeholder,
  multiline,
  maxLength,
  id,
  invalid,
}: {
  value: LocalText | undefined;
  onChange: (v: LocalText) => void;
  langs: Langs;
  placeholder?: string;
  multiline?: boolean;
  maxLength?: number;
  id?: string;
  invalid?: boolean;
}) {
  const v = value ?? { ar: "", en: "" };
  return (
    <div className="space-y-2">
      {langs.map((l, i) => {
        const common = {
          id: i === 0 ? id : undefined,
          dir: l === "ar" ? "rtl" : "ltr",
          lang: l,
          value: v[l],
          maxLength,
          placeholder,
          "aria-invalid": invalid && !v[l]?.trim() ? true : undefined,
        } as const;
        // The language tag sits at the end of the text, which depends on the input's own direction.
        const pad = l === "ar" ? "pl-10" : "pr-10";
        return (
          <div key={l} className="relative">
            {multiline ? (
              <Textarea {...common} rows={3} onChange={(e) => onChange({ ...v, [l]: e.target.value })} className={cn(langs.length > 1 && pad)} />
            ) : (
              <Input {...common} onChange={(e) => onChange({ ...v, [l]: e.target.value })} className={cn("h-10", langs.length > 1 && pad)} />
            )}
            {langs.length > 1 && (
              <span
                className={cn(
                  "pointer-events-none absolute top-2.5 rounded bg-muted px-1 text-[10px] font-semibold uppercase text-muted-foreground",
                  l === "ar" ? "left-2" : "right-2",
                )}
              >
                {l}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function Toggle({ id, label, checked, onChange, disabled }: { id: string; label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
      <Label htmlFor={id} className="text-sm font-normal">
        {label}
      </Label>
    </div>
  );
}

function NumberField({ id, label, value, onChange, min, max, suffix }: { id: string; label: string; value: number | undefined; onChange: (n: number) => void; min: number; max: number; suffix?: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <div className="relative">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          value={value ?? ""}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (!Number.isNaN(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
          className={cn("h-9 tabular-nums", suffix && "pr-8")}
          dir="ltr"
        />
        {suffix && <span className="pointer-events-none absolute right-2.5 top-2 text-sm text-muted-foreground">{suffix}</span>}
      </div>
    </div>
  );
}

export function QuestionEditor({
  q,
  index,
  total,
  langs,
  locked,
  readOnly,
  invalid,
  onChange,
  onMove,
  onDuplicate,
  onDelete,
}: {
  q: SurveyQuestion;
  index: number;
  total: number;
  langs: Langs;
  /** After launch: no adding/removing options or fields, no type change. */
  locked: boolean;
  readOnly: boolean;
  invalid?: boolean;
  onChange: (q: SurveyQuestion) => void;
  onMove: (dir: -1 | 1) => void;
  onDuplicate: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const meta = QUESTION_META[q.type] ?? QUESTION_META.TEXT!;
  const Icon = meta.icon;
  const set = (patch: Partial<SurveyQuestion>) => onChange({ ...q, ...patch });
  const scored = isScored(q);
  const canScore = !["TEXT", "PERSONAL_DATA", "MEDIA_UPLOAD"].includes(q.type);
  const isChoice = q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE";
  const p = `q-${q.id}`;

  return (
    <Card className={cn("gap-0 py-0 shadow-none", invalid && "border-destructive/50")}>
      <div className="flex items-center gap-3 border-b px-4 py-3">
        <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-xs font-bold tabular-nums">{index + 1}</span>
        <div className={`grid size-7 shrink-0 place-items-center rounded-md ${meta.tone}`}>
          <Icon className="size-4" />
        </div>
        <p className="min-w-0 flex-1 truncate text-sm font-medium">{t(`questionTypes.${q.type}`)}</p>
        {scored && (
          <Badge variant="secondary" className="hidden tabular-nums sm:inline-flex">
            {t("editor.weightBadge", { n: q.weight })}
          </Badge>
        )}
        {q.isClassification && (
          <Badge variant="outline" className="hidden sm:inline-flex">
            {t("editor.classification")}
          </Badge>
        )}
        {!readOnly && (
          <div className="flex items-center">
            <Button type="button" variant="ghost" size="icon" className="size-8" disabled={locked || index === 0} onClick={() => onMove(-1)} aria-label={t("editor.moveUp")}>
              <ArrowUp />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-8" disabled={locked || index === total - 1} onClick={() => onMove(1)} aria-label={t("editor.moveDown")}>
              <ArrowDown />
            </Button>
            <Button type="button" variant="ghost" size="icon" className="size-8" disabled={locked} onClick={onDuplicate} aria-label={t("surveys.duplicate")}>
              <Copy />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="size-8 text-destructive hover:text-destructive"
              disabled={locked}
              onClick={onDelete}
              aria-label={t("common.delete")}
            >
              <Trash2 />
            </Button>
          </div>
        )}
      </div>

      <fieldset disabled={readOnly} className="space-y-5 p-4">
        <div className="space-y-2">
          <Label htmlFor={`${p}-text`}>{t("editor.questionText")}</Label>
          <LocalInput id={`${p}-text`} value={q.text} onChange={(text) => set({ text })} langs={langs} maxLength={500} invalid={invalid} placeholder={t("editor.questionPlaceholder")} />
        </div>

        {q.type === "RATING" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("editor.shape")}</Label>
              <Select value={q.shape ?? "star"} onValueChange={(v) => set({ shape: v as SurveyQuestion["shape"] })} disabled={readOnly}>
                <SelectTrigger className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RATING_SHAPES.filter((s) => s !== "thumb").map((s) => (
                    <SelectItem key={s} value={s}>
                      {t(`editor.shapes.${s}`)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <NumberField id={`${p}-max`} label={t("editor.symbols")} value={q.max} min={3} max={10} onChange={(max) => set({ max })} />
          </div>
        )}

        {q.type === "OPINION_SCALE" && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-3">
              <NumberField id={`${p}-max`} label={t("editor.scaleEnd")} value={q.max} min={5} max={10} onChange={(max) => set({ max })} />
              <div className="pb-1.5">
                <Toggle id={`${p}-zero`} label={t("editor.startAtZero")} checked={!!q.startAtZero} onChange={(startAtZero) => set({ startAtZero })} disabled={readOnly} />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t("editor.minLabel")}</Label>
                <LocalInput value={q.minLabel} onChange={(minLabel) => set({ minLabel })} langs={langs} maxLength={60} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">{t("editor.maxLabel")}</Label>
                <LocalInput value={q.maxLabel} onChange={(maxLabel) => set({ maxLabel })} langs={langs} maxLength={60} />
              </div>
            </div>
          </div>
        )}

        {isChoice && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>{t("editor.options")}</Label>
              {scored && <span className="text-xs text-muted-foreground">{t("editor.optionScore")}</span>}
            </div>
            <ul className="space-y-2">
              {(q.options ?? []).map((o, oi) => (
                <li key={o.id} className="flex items-start gap-2">
                  <span className="mt-2.5 grid size-5 shrink-0 place-items-center rounded-full border text-[10px] text-muted-foreground">{oi + 1}</span>
                  <div className="min-w-0 flex-1">
                    <LocalInput
                      value={o.label}
                      langs={langs}
                      maxLength={200}
                      invalid={invalid}
                      placeholder={t("editor.optionPlaceholder", { n: oi + 1 })}
                      onChange={(label) => set({ options: q.options!.map((x) => (x.id === o.id ? { ...x, label } : x)) })}
                    />
                  </div>
                  {scored && (
                    <div className="relative w-20 shrink-0">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        dir="ltr"
                        aria-label={t("editor.optionScore")}
                        value={o.scorePercent}
                        onChange={(e) => {
                          const n = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                          set({ options: q.options!.map((x) => (x.id === o.id ? { ...x, scorePercent: n } : x)) });
                        }}
                        className="h-10 pr-6 tabular-nums"
                      />
                      <span className="pointer-events-none absolute right-2 top-2.5 text-sm text-muted-foreground">%</span>
                    </div>
                  )}
                  {!readOnly && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mt-0.5 size-9 shrink-0"
                      disabled={locked || (q.options?.length ?? 0) <= 2}
                      onClick={() => set({ options: q.options!.filter((x) => x.id !== o.id) })}
                      aria-label={t("common.delete")}
                    >
                      <X />
                    </Button>
                  )}
                </li>
              ))}
            </ul>
            {!readOnly && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={locked || (q.options?.length ?? 0) >= 20}
                onClick={() => set({ options: [...(q.options ?? []), { id: newId("o"), label: { ar: "", en: "" }, scorePercent: 0 }] })}
              >
                <Plus />
                {t("editor.addOption")}
              </Button>
            )}
            <Toggle id={`${p}-other`} label={t("editor.allowOther")} checked={!!q.allowOther} onChange={(allowOther) => set({ allowOther })} disabled={readOnly || locked} />
          </div>
        )}

        {q.type === "TEXT" && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <NumberField id={`${p}-len`} label={t("editor.maxLength")} value={q.maxLength ?? 1000} min={10} max={1000} onChange={(maxLength) => set({ maxLength })} />
          </div>
        )}

        {q.type === "PERSONAL_DATA" && (
          <div className="space-y-3">
            <Label>{t("editor.fields")}</Label>
            <ul className="space-y-2">
              {(q.fields ?? []).map((f) => (
                <li key={f.id} className="flex flex-wrap items-start gap-2 rounded-lg border bg-muted/20 p-2.5 sm:flex-nowrap">
                  <Select
                    value={f.type}
                    disabled={readOnly || locked}
                    onValueChange={(v) => set({ fields: q.fields!.map((x) => (x.id === f.id ? { ...x, type: v as typeof f.type } : x)) })}
                  >
                    <SelectTrigger className="h-10 w-full sm:w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PERSONAL_FIELD_TYPES.map((ft) => (
                        <SelectItem key={ft} value={ft}>
                          {t(`editor.fieldTypes.${ft}`)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="min-w-0 flex-1">
                    <LocalInput value={f.label} langs={langs} maxLength={100} onChange={(label) => set({ fields: q.fields!.map((x) => (x.id === f.id ? { ...x, label } : x)) })} />
                  </div>
                  <div className="flex h-10 items-center gap-1">
                    <Toggle
                      id={`${p}-${f.id}-opt`}
                      label={t("editor.optional")}
                      checked={f.optional}
                      disabled={readOnly}
                      onChange={(optional) => set({ fields: q.fields!.map((x) => (x.id === f.id ? { ...x, optional } : x)) })}
                    />
                    {!readOnly && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9"
                        disabled={locked || (q.fields?.length ?? 0) <= 1}
                        onClick={() => set({ fields: q.fields!.filter((x) => x.id !== f.id) })}
                        aria-label={t("common.delete")}
                      >
                        <X />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {!readOnly && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={locked || (q.fields?.length ?? 0) >= 8}
                onClick={() => set({ fields: [...(q.fields ?? []), { id: newId("f"), type: "text", label: { ar: "", en: "" }, optional: true }] })}
              >
                <Plus />
                {t("editor.addField")}
              </Button>
            )}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground">{t("editor.consent")}</Label>
              <LocalInput value={q.consent} onChange={(consent) => set({ consent })} langs={langs} maxLength={300} multiline />
              <p className="text-xs text-muted-foreground">{t("editor.consentHint")}</p>
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-t pt-4">
          <Toggle id={`${p}-optional`} label={t("editor.optional")} checked={q.optional} onChange={(optional) => set({ optional })} disabled={readOnly} />
          {canScore && <Toggle id={`${p}-na`} label={t("editor.showNA")} checked={q.showNA} onChange={(showNA) => set({ showNA })} disabled={readOnly} />}
          {canScore && (
            <Toggle
              id={`${p}-class`}
              label={t("editor.classification")}
              checked={q.isClassification}
              disabled={readOnly}
              // Classification questions describe the respondent; they never count toward the score (Mojarib bug #1).
              onChange={(isClassification) => set({ isClassification, weight: isClassification ? 0 : q.weight || 1 })}
            />
          )}
          {canScore && !q.isClassification && (
            <div className="flex items-center gap-2">
              <Label htmlFor={`${p}-w`} className="text-sm font-normal">
                {t("editor.weight")}
              </Label>
              <Input
                id={`${p}-w`}
                type="number"
                min={0}
                max={100}
                dir="ltr"
                value={q.weight}
                onChange={(e) => set({ weight: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })}
                className="h-8 w-20 tabular-nums"
              />
            </div>
          )}
        </div>
      </fieldset>
    </Card>
  );
}
