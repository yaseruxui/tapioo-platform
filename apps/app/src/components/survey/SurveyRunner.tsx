import { middlePageOf, whatsappLink, type LocalText, type SurveyContent, type SurveyQuestion } from "@tapioo/shared";
import { Angry, Check, ExternalLink, MessageCircle, ClipboardList, ChevronLeft, ChevronRight, Frown, Heart, Laugh, Loader2, Meh, Smile, Star } from "lucide-react";
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";

/** What the respondent page receives: the survey without weights or option scores. */
export type RunnerQuestion = Omit<SurveyQuestion, "weight" | "isClassification" | "options"> & {
  weight?: number;
  options?: { id: string; label: LocalText; scorePercent?: number }[];
};
export interface RunnerSurvey {
  title: LocalText;
  language: SurveyContent["language"];
  sections: { id: string; title: LocalText; next: SurveyContent["sections"][number]["next"]; questions: RunnerQuestion[] }[];
  pages: SurveyContent["pages"];
  google: SurveyContent["google"];
  settings: { progressBar: boolean; allowBack: boolean };
}
export interface RunnerBrand {
  fontAr: string;
  fontEn: string;
  colors: { primary: string; background: string; card: string; text: string; buttonText: string };
  logoUrl?: string | null;
}
type Lang = "ar" | "en";
type Answer = number | string | string[] | Record<string, string> | null;

const UI = {
  ar: {
    start: "ابدأ",
    next: "التالي",
    back: "السابق",
    submit: "إرسال",
    sending: "جارٍ الإرسال…",
    skip: "تخطي",
    na: "لا ينطبق",
    required: "هذا السؤال مطلوب",
    other: "إجابة أخرى",
    otherPlaceholder: "اكتب إجابتك",
    chooseLang: "اختر اللغة",
    optional: "اختياري",
    google: "قيّمنا على جوجل",
    question: (i: number, n: number) => `السؤال ${i} من ${n}`,
    chars: (n: number, m: number) => `${n} / ${m}`,
    consentRequired: "يجب الموافقة قبل الإرسال",
    unsupported: "هذا النوع من الأسئلة غير مدعوم بعد",
    error: "تعذّر الإرسال، حاول مرة أخرى",
  },
  en: {
    start: "Start",
    next: "Next",
    back: "Back",
    submit: "Submit",
    sending: "Sending…",
    skip: "Skip",
    na: "Not applicable",
    required: "This question is required",
    other: "Other",
    otherPlaceholder: "Type your answer",
    chooseLang: "Choose a language",
    optional: "Optional",
    google: "Review us on Google",
    question: (i: number, n: number) => `Question ${i} of ${n}`,
    chars: (n: number, m: number) => `${n} / ${m}`,
    consentRequired: "Please agree before submitting",
    unsupported: "This question type isn't supported yet",
    error: "Couldn't send, please try again",
  },
};

const txt = (t: LocalText | undefined, lang: Lang) => (t ? t[lang] || t[lang === "ar" ? "en" : "ar"] || "" : "");

/** Order of questions the respondent walks through, following each section's "next" rule. */
function questionPath(s: RunnerSurvey): RunnerQuestion[] {
  const out: RunnerQuestion[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (i >= 0 && i < s.sections.length && !seen.has(s.sections[i]!.id)) {
    const sec = s.sections[i]!;
    seen.add(sec.id);
    out.push(...sec.questions);
    if (sec.next.type === "submit") break;
    if (sec.next.type === "section") i = s.sections.findIndex((x) => x.id === sec.next.sectionId);
    else i += 1;
  }
  return out;
}

const isEmpty = (v: Answer | undefined) =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) || (typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => !String(x).trim()));

const FACES = [Angry, Frown, Meh, Smile, Laugh];

function RatingInput({ q, value, onChange }: { q: RunnerQuestion; value: Answer | undefined; onChange: (v: number) => void }) {
  const max = q.max ?? 5;
  const shape = q.shape ?? "star";
  const current = typeof value === "number" ? value : 0;
  return (
    <div className="flex flex-wrap justify-center gap-2" role="radiogroup">
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => {
        const on = shape === "face" || shape === "number" ? n === current : n <= current;
        const label = `${n}`;
        if (shape === "number") {
          return (
            <button key={n} type="button" role="radio" aria-checked={n === current} aria-label={label} onClick={() => onChange(n)}
              className="grid size-12 place-items-center rounded-xl border-2 text-lg font-bold transition"
              style={on ? { background: "var(--s-primary)", color: "var(--s-button-text)", borderColor: "var(--s-primary)" } : { borderColor: "color-mix(in srgb, var(--s-text) 15%, transparent)" }}>
              {n}
            </button>
          );
        }
        const Icon = shape === "heart" ? Heart : shape === "face" ? FACES[Math.round(((n - 1) / Math.max(1, max - 1)) * 4)]! : Star;
        return (
          <button key={n} type="button" role="radio" aria-checked={n === current} aria-label={label} onClick={() => onChange(n)}
            className="rounded-lg p-1 transition hover:scale-110">
            <Icon className="size-10" strokeWidth={1.6}
              style={{ color: on ? "var(--s-primary)" : "color-mix(in srgb, var(--s-text) 30%, transparent)", fill: on && shape !== "face" ? "var(--s-primary)" : "transparent" }} />
          </button>
        );
      })}
    </div>
  );
}

function ScaleInput({ q, value, onChange, lang }: { q: RunnerQuestion; value: Answer | undefined; onChange: (v: number) => void; lang: Lang }) {
  const lo = q.startAtZero ? 0 : 1;
  const max = q.max ?? 10;
  return (
    <div className="space-y-2">
      <div className="grid gap-1" dir="ltr" role="radiogroup" style={{ gridTemplateColumns: `repeat(${max - lo + 1}, minmax(0, 1fr))` }}>
        {Array.from({ length: max - lo + 1 }, (_, i) => i + lo).map((n) => {
          const on = value === n;
          return (
            <button key={n} type="button" role="radio" aria-checked={on} onClick={() => onChange(n)}
              className="grid h-11 min-w-0 place-items-center rounded-lg border text-sm font-semibold tabular-nums transition"
              style={on ? { background: "var(--s-primary)", color: "var(--s-button-text)", borderColor: "var(--s-primary)" } : { borderColor: "color-mix(in srgb, var(--s-text) 15%, transparent)" }}>
              {n}
            </button>
          );
        })}
      </div>
      {(q.minLabel || q.maxLabel) && (
        <div className="flex justify-between text-xs opacity-60" dir="ltr">
          <span>{txt(q.minLabel, lang)}</span>
          <span>{txt(q.maxLabel, lang)}</span>
        </div>
      )}
    </div>
  );
}

function ChoiceInput({ q, value, onChange, lang, multi }: { q: RunnerQuestion; value: Answer | undefined; onChange: (v: string | string[]) => void; lang: Lang; multi: boolean }) {
  const ui = UI[lang];
  const selected: string[] = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  const otherVal = selected.find((x) => x.startsWith("other:"));
  const toggle = (id: string) => {
    if (!multi) return onChange(id);
    const has = selected.some((x) => x === id || (id === "other:" && x.startsWith("other:")));
    onChange(has ? selected.filter((x) => x !== id && !(id === "other:" && x.startsWith("other:"))) : [...selected, id]);
  };
  const row = (id: string, label: string, on: boolean, extra?: ReactNode) => (
    <button key={id} type="button" role={multi ? "checkbox" : "radio"} aria-checked={on} onClick={() => toggle(id)}
      className="flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-start text-sm font-medium transition"
      style={{ borderColor: on ? "var(--s-primary)" : "color-mix(in srgb, var(--s-text) 12%, transparent)", background: on ? "color-mix(in srgb, var(--s-primary) 8%, transparent)" : "transparent" }}>
      <span className={`grid size-5 shrink-0 place-items-center border-2 ${multi ? "rounded-md" : "rounded-full"}`}
        style={{ borderColor: on ? "var(--s-primary)" : "color-mix(in srgb, var(--s-text) 25%, transparent)", background: on ? "var(--s-primary)" : "transparent" }}>
        {on && <Check className="size-3" style={{ color: "var(--s-button-text)" }} strokeWidth={3} />}
      </span>
      <span className="flex-1">{label}</span>
      {extra}
    </button>
  );
  return (
    <div className="space-y-2" role={multi ? "group" : "radiogroup"}>
      {q.options?.map((o) => row(o.id, txt(o.label, lang), selected.includes(o.id)))}
      {q.allowOther && (
        <>
          {row("other:", ui.other, !!otherVal)}
          {otherVal !== undefined && (
            <input autoFocus value={otherVal.slice(6)} maxLength={190} placeholder={ui.otherPlaceholder}
              onChange={(e) => {
                const v = `other:${e.target.value}`;
                onChange(multi ? [...selected.filter((x) => !x.startsWith("other:")), v] : v);
              }}
              className="w-full rounded-xl border bg-transparent px-4 py-3 text-sm outline-none focus:border-[var(--s-primary)]"
              style={{ borderColor: "color-mix(in srgb, var(--s-text) 15%, transparent)" }} />
          )}
        </>
      )}
    </div>
  );
}

function PersonalInput({ q, value, onChange, lang, consent, setConsent }: { q: RunnerQuestion; value: Answer | undefined; onChange: (v: Record<string, string>) => void; lang: Lang; consent: boolean; setConsent: (b: boolean) => void }) {
  const v = (value && typeof value === "object" && !Array.isArray(value) ? value : {}) as Record<string, string>;
  return (
    <div className="space-y-3">
      {q.fields?.map((f) => (
        <label key={f.id} className="block space-y-1.5">
          <span className="text-sm font-medium">
            {txt(f.label, lang)}
            {f.optional && <span className="ms-1 text-xs opacity-50">({UI[lang].optional})</span>}
          </span>
          <input
            type={f.type === "phone" ? "tel" : f.type === "number" ? "number" : f.type}
            dir={f.type === "phone" || f.type === "email" || f.type === "number" ? "ltr" : undefined}
            value={v[f.id] ?? ""}
            maxLength={190}
            onChange={(e) => onChange({ ...v, [f.id]: e.target.value })}
            className="h-11 w-full rounded-xl border bg-transparent px-3 text-sm outline-none focus:border-[var(--s-primary)]"
            style={{ borderColor: "color-mix(in srgb, var(--s-text) 15%, transparent)" }}
          />
        </label>
      ))}
      {q.consent && txt(q.consent, lang) && (
        <label className="flex items-start gap-2.5 pt-1 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-[var(--s-primary)]" />
          <span className="opacity-80">{txt(q.consent, lang)}</span>
        </label>
      )}
    </div>
  );
}

export function brandStyle(brand: RunnerBrand, lang: Lang): CSSProperties {
  return {
    "--s-primary": brand.colors.primary,
    "--s-bg": brand.colors.background,
    "--s-card": brand.colors.card,
    "--s-text": brand.colors.text,
    "--s-button-text": brand.colors.buttonText,
    background: brand.colors.background,
    color: brand.colors.text,
    fontFamily: `"${lang === "ar" ? brand.fontAr : brand.fontEn}", "IBM Plex Sans Arabic", sans-serif`,
  } as CSSProperties;
}

export function SurveyRunner({
  survey,
  brand,
  orgName,
  onSubmit,
  initialLang,
  compact,
  resetKey,
}: {
  survey: RunnerSurvey;
  brand: RunnerBrand;
  orgName: string;
  /** Live mode sends answers; preview mode leaves it out. Throw with a message to show an error. */
  onSubmit?: (lang: Lang, answers: Record<string, Answer>, consent: boolean) => Promise<void>;
  initialLang?: Lang;
  compact?: boolean;
  resetKey?: unknown;
}) {
  const fixed: Lang | null = survey.language === "both" ? null : survey.language;
  const [lang, setLang] = useState<Lang | null>(fixed ?? initialLang ?? null);
  const [stage, setStage] = useState<"intro" | "questions" | "done">("intro");
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [middleDone, setMiddleDone] = useState(false);
  const path = useMemo(() => questionPath(survey), [survey]);
  const middle = middlePageOf(survey);
  const middleButtons = middle.enabled ? middle.buttons.filter((b) => b.visible) : [];

  useEffect(() => {
    setStage("intro");
    setIndex(0);
    setAnswers({});
    setConsent(false);
    setError(null);
    setMiddleDone(false);
    setLang(fixed ?? initialLang ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, survey.language]);

  const L: Lang = lang ?? "ar";
  const ui = UI[L];
  const dir = L === "ar" ? "rtl" : "ltr";
  const q = path[index];
  const needsIntro = survey.pages.instruction.enabled && !!txt(survey.pages.instruction.text, L);
  const Prev = L === "ar" ? ChevronRight : ChevronLeft;
  const NextI = L === "ar" ? ChevronLeft : ChevronRight;

  const set = (v: Answer) => {
    setError(null);
    setAnswers((a) => ({ ...a, [q!.id]: v }));
  };

  const goNext = async () => {
    if (!q) return;
    const v = answers[q.id];
    if (!q.optional && isEmpty(v)) return setError(ui.required);
    if (q.type === "PERSONAL_DATA" && q.consent && txt(q.consent, L) && !isEmpty(v) && !consent) return setError(ui.consentRequired);
    if (index < path.length - 1) {
      setIndex(index + 1);
      setError(null);
      return;
    }
    if (!onSubmit) return setStage("done");
    setSending(true);
    try {
      const clean = Object.fromEntries(Object.entries(answers).filter(([, a]) => !isEmpty(a)));
      await onSubmit(L, clean, consent);
      setStage("done");
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : ui.error);
    } finally {
      setSending(false);
    }
  };

  const card = "rounded-3xl p-5 shadow-sm sm:p-6";
  const primaryBtn = "inline-flex h-12 w-full items-center justify-center gap-2 rounded-2xl px-5 text-base font-semibold transition active:scale-[0.99] disabled:opacity-60";
  const header = (
    <div className="mb-5 flex items-center gap-3">
      {brand.logoUrl ? (
        <img src={brand.logoUrl} alt="" className="size-11 rounded-xl object-contain" />
      ) : (
        <div className="grid size-11 shrink-0 place-items-center rounded-xl text-lg font-bold" style={{ background: "var(--s-primary)", color: "var(--s-button-text)" }}>
          {orgName.trim().charAt(0)}
        </div>
      )}
      <div className="min-w-0">
        <p className="truncate font-bold">{orgName}</p>
        <p className="truncate text-sm opacity-60">{txt(survey.title, L)}</p>
      </div>
    </div>
  );

  let body: ReactNode;
  if (!lang) {
    body = (
      <div className={card} style={{ background: "var(--s-card)" }}>
        <p className="mb-4 text-center font-semibold">اختر اللغة · Choose a language</p>
        <div className="grid grid-cols-2 gap-3">
          {(["ar", "en"] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLang(l)} className={primaryBtn} style={{ background: "var(--s-primary)", color: "var(--s-button-text)" }}>
              {l === "ar" ? "العربية" : "English"}
            </button>
          ))}
        </div>
      </div>
    );
  } else if (stage === "intro" && needsIntro) {
    body = (
      <div className={card} style={{ background: "var(--s-card)" }}>
        <p className="mb-6 whitespace-pre-line leading-relaxed">{txt(survey.pages.instruction.text, L)}</p>
        <button type="button" onClick={() => setStage("questions")} className={primaryBtn} style={{ background: "var(--s-primary)", color: "var(--s-button-text)" }}>
          {ui.start}
        </button>
      </div>
    );
  } else if (stage !== "done" && !middleDone && middleButtons.length > 0 && !(stage === "intro" && needsIntro)) {
    // Middle page: every visible button, same size and style for every customer (no review gating).
    const linkOf = (b: (typeof middleButtons)[number]) =>
      b.kind === "google" ? survey.google.reviewUrl : b.kind === "whatsapp" ? whatsappLink(b.url) : b.kind === "custom" ? b.url : null;
    const iconOf = { google: Star, survey: ClipboardList, whatsapp: MessageCircle, custom: ExternalLink };
    body = (
      <div className={card} style={{ background: "var(--s-card)" }}>
        {txt(middle.text, L) && <p className="mb-5 text-center text-lg leading-relaxed font-semibold whitespace-pre-line">{txt(middle.text, L)}</p>}
        <div className="space-y-3">
          {middleButtons.map((b) => {
            const Icon = iconOf[b.kind];
            const inner = (
              <>
                <Icon className="size-5 shrink-0" />
                <span className="flex-1 text-start">{txt(b.label, L)}</span>
              </>
            );
            const cls = "flex min-h-14 w-full items-center gap-3 rounded-2xl border-2 px-4 py-3 text-base font-semibold transition active:scale-[0.99]";
            const style = { borderColor: "var(--s-primary)", color: "var(--s-primary)" };
            if (b.kind === "survey")
              return (
                <button key={b.id} type="button" className={cls} style={style} onClick={() => { setMiddleDone(true); setStage("questions"); }}>
                  {inner}
                </button>
              );
            const href = linkOf(b);
            return href ? (
              <a key={b.id} href={href} target="_blank" rel="noopener noreferrer" className={cls} style={style}>
                {inner}
              </a>
            ) : (
              <span key={b.id} className={`${cls} opacity-50`} style={style}>
                {inner}
              </span>
            );
          })}
        </div>
      </div>
    );
  } else if (stage === "done") {
    const ty = survey.pages.thankYou;
    body = (
      <div className={`${card} text-center`} style={{ background: "var(--s-card)" }}>
        <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full" style={{ background: "color-mix(in srgb, var(--s-primary) 12%, transparent)" }}>
          <Check className="size-8" style={{ color: "var(--s-primary)" }} strokeWidth={2.5} />
        </div>
        <h2 className="text-xl font-bold">{txt(ty.title, L)}</h2>
        {txt(ty.message, L) && <p className="mt-2 whitespace-pre-line opacity-70">{txt(ty.message, L)}</p>}
        <div className="mt-6 space-y-2.5">
          {/* Shown to every respondent whatever their score: no review gating (Google policy, spec §11). */}
          {survey.google.reviewUrl && (
            <a href={survey.google.reviewUrl} target="_blank" rel="noopener noreferrer" className={primaryBtn} style={{ background: "var(--s-primary)", color: "var(--s-button-text)" }}>
              {ui.google}
            </a>
          )}
          {ty.buttonUrl && txt(ty.buttonLabel, L) && (
            <a href={ty.buttonUrl} target="_blank" rel="noopener noreferrer" className={`${primaryBtn} border-2`} style={{ borderColor: "var(--s-primary)", color: "var(--s-primary)" }}>
              {txt(ty.buttonLabel, L)}
            </a>
          )}
        </div>
      </div>
    );
  } else if (!q) {
    body = null;
  } else {
    const value = answers[q.id];
    body = (
      <div className={card} style={{ background: "var(--s-card)" }}>
        {survey.settings.progressBar && (
          <div className="mb-5">
            <div className="mb-1.5 flex justify-between text-xs opacity-60">
              <span>{ui.question(index + 1, path.length)}</span>
              {q.optional && <span>{ui.optional}</span>}
            </div>
            <div className="h-1.5 overflow-hidden rounded-full" style={{ background: "color-mix(in srgb, var(--s-text) 10%, transparent)" }}>
              <div className="h-full rounded-full transition-all" style={{ width: `${((index + 1) / path.length) * 100}%`, background: "var(--s-primary)" }} />
            </div>
          </div>
        )}
        <h2 className="mb-5 text-lg leading-relaxed font-semibold">{txt(q.text, L)}</h2>
        <div className="mb-5">
          {q.type === "RATING" && <RatingInput q={q} value={value} onChange={set} />}
          {q.type === "OPINION_SCALE" && <ScaleInput q={q} value={value} onChange={set} lang={L} />}
          {(q.type === "SINGLE_CHOICE" || q.type === "MULTIPLE_CHOICE") && (
            <ChoiceInput q={q} value={value} onChange={set} lang={L} multi={q.type === "MULTIPLE_CHOICE"} />
          )}
          {q.type === "TEXT" && (
            <div>
              <textarea value={typeof value === "string" ? value : ""} maxLength={q.maxLength ?? 1000} rows={4} onChange={(e) => set(e.target.value)}
                className="w-full resize-none rounded-xl border bg-transparent p-3 text-sm outline-none focus:border-[var(--s-primary)]"
                style={{ borderColor: "color-mix(in srgb, var(--s-text) 15%, transparent)" }} />
              <p className="mt-1 text-end text-xs opacity-50" dir="ltr">{ui.chars(typeof value === "string" ? value.length : 0, q.maxLength ?? 1000)}</p>
            </div>
          )}
          {q.type === "PERSONAL_DATA" && (
            <PersonalInput q={q} value={value} onChange={set} lang={L} consent={consent} setConsent={(b) => { setConsent(b); setError(null); }} />
          )}
          {q.type === "MEDIA_UPLOAD" && <p className="text-sm opacity-60">{ui.unsupported}</p>}
          {q.showNA && (
            <button type="button" onClick={() => set("NA")} className="mt-3 w-full rounded-xl border-2 py-2.5 text-sm font-medium transition"
              style={{ borderColor: value === "NA" ? "var(--s-primary)" : "color-mix(in srgb, var(--s-text) 12%, transparent)", color: value === "NA" ? "var(--s-primary)" : undefined }}>
              {ui.na}
            </button>
          )}
        </div>
        {error && <p role="alert" className="mb-3 text-sm font-medium text-red-600">{error}</p>}
        <div className="flex gap-2">
          {survey.settings.allowBack && index > 0 && (
            <button type="button" onClick={() => { setIndex(index - 1); setError(null); }} aria-label={ui.back}
              className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl border-2" style={{ borderColor: "color-mix(in srgb, var(--s-text) 12%, transparent)" }}>
              <Prev className="size-5" />
            </button>
          )}
          <button type="button" disabled={sending} onClick={() => void goNext()} className={primaryBtn} style={{ background: "var(--s-primary)", color: "var(--s-button-text)" }}>
            {sending && <Loader2 className="size-4 animate-spin" />}
            {sending ? ui.sending : index === path.length - 1 ? ui.submit : q.optional && isEmpty(value) ? ui.skip : ui.next}
            {!sending && index < path.length - 1 && <NextI className="size-4" />}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div dir={dir} lang={L} style={brandStyle(brand, L)} className={compact ? "min-h-full px-3 py-5" : "min-h-svh px-4 py-8 sm:py-14"}>
      <div className="mx-auto w-full max-w-md">
        {header}
        {body}
        <p className="mt-6 text-center text-xs opacity-40" dir="ltr">Powered by Tapioo</p>
      </div>
    </div>
  );
}
