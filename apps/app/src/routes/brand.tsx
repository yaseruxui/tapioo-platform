import { useQuery } from "@tanstack/react-query";
import { ImageIcon, RotateCcw, Smartphone, Star, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { FormError, SaveBar, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { brandQuery, FONTS, useSaveBrand, type BrandColors, type BrandTheme } from "@/lib/account";
import { meQuery } from "@/lib/auth";

const DEFAULTS: Omit<BrandTheme, "updatedAt"> = {
  fontAr: "IBM Plex Sans Arabic",
  fontEn: "IBM Plex Sans Arabic",
  colors: { primary: "#2f6bfb", background: "#f5f7fb", card: "#ffffff", text: "#0a1220", buttonText: "#ffffff" },
  logo: null,
};
const COLOR_KEYS: (keyof BrandColors)[] = ["primary", "buttonText", "background", "card", "text"];
const HEX = /^#[0-9a-fA-F]{6}$/;

/** Loads a Google font once so the preview shows the real typeface. */
function useGoogleFont(family: string) {
  useEffect(() => {
    if (family === "IBM Plex Sans Arabic") return; // already loaded by the app
    const id = `gf-${family.replace(/\s+/g, "-")}`;
    if (document.getElementById(id)) return;
    const link = document.createElement("link");
    link.id = id;
    link.rel = "stylesheet";
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@400;600;700&display=swap`;
    document.head.appendChild(link);
  }, [family]);
}

function ColorField({ name, value, onChange }: { name: keyof BrandColors; value: string; onChange: (v: string) => void }) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const invalid = !HEX.test(draft);
  return (
    <div className="space-y-2">
      <Label htmlFor={`c-${name}`}>{t(`brand.colors.${name}`)}</Label>
      <div className="flex h-11 items-center gap-2 rounded-md border bg-background ps-1.5 pe-3 shadow-xs focus-within:ring-[3px] focus-within:ring-ring/50 aria-invalid:border-destructive" aria-invalid={invalid || undefined}>
        <input
          type="color"
          aria-label={t(`brand.colors.${name}`)}
          value={HEX.test(draft) ? draft : value}
          onChange={(e) => {
            setDraft(e.target.value);
            onChange(e.target.value);
          }}
          className="size-8 shrink-0 cursor-pointer rounded border-0 bg-transparent p-0"
        />
        <input
          id={`c-${name}`}
          dir="ltr"
          value={draft}
          maxLength={7}
          spellCheck={false}
          onChange={(e) => {
            const v = e.target.value.startsWith("#") ? e.target.value : `#${e.target.value}`;
            setDraft(v);
            if (HEX.test(v)) onChange(v.toLowerCase());
          }}
          className="w-full min-w-0 bg-transparent font-mono text-sm uppercase outline-none"
        />
      </div>
    </div>
  );
}

function FontSelect({ id, label, value, onChange, disabled }: { id: string; label: string; value: string; onChange: (v: string) => void; disabled: boolean }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Select value={value} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className="h-11 w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FONTS.map((f) => (
            <SelectItem key={f} value={f}>
              {f}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

/** What a customer sees when they open a survey, using the chosen theme. */
/** Shrinks the picked image to at most 256px and returns it as a small data URL. */
async function shrinkImage(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = reject;
      el.src = url;
    });
    const scale = Math.min(1, 256 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", 0.9);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function LogoField({ value, onChange, disabled }: { value: string | null; onChange: (v: string | null) => void; disabled: boolean }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return setError(t("brand.logoType"));
    if (file.size > 5 * 1024 * 1024) return setError(t("brand.logoTooBig"));
    try {
      onChange(await shrinkImage(file));
    } catch {
      setError(t("brand.logoType"));
    }
  };

  return (
    <div>
      <p className="mb-1 text-sm font-semibold">{t("brand.logo")}</p>
      <p className="mb-3 text-xs text-muted-foreground">{t("brand.logoHint")}</p>
      <div className="flex items-center gap-3">
        <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl border bg-muted/40">
          {value ? <img src={value} alt={t("brand.logo")} className="size-full object-contain" /> : <ImageIcon className="size-6 text-muted-foreground" />}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={disabled} onClick={() => input.current?.click()}>
            <Upload />
            {value ? t("brand.logoChange") : t("brand.logoUpload")}
          </Button>
          {value && (
            <Button type="button" variant="ghost" size="sm" disabled={disabled} onClick={() => onChange(null)} className="text-muted-foreground">
              <Trash2 />
              {t("brand.logoRemove")}
            </Button>
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            void onFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
    </div>
  );
}

function Preview({ theme, orgName }: { theme: Omit<BrandTheme, "updatedAt">; orgName: string }) {
  const { t } = useTranslation();
  const { colors } = theme;
  useGoogleFont(theme.fontAr);
  useGoogleFont(theme.fontEn);

  return (
    <div className="mx-auto w-full max-w-[19rem] rounded-[2rem] border-[6px] border-foreground/90 bg-foreground/90 shadow-xl">
      <div
        className="overflow-hidden rounded-[1.6rem] px-4 pt-6 pb-8"
        style={{ background: colors.background, color: colors.text, fontFamily: `"${theme.fontAr}", sans-serif` }}
        dir="rtl"
      >
        <div className="mb-5 flex items-center gap-2.5">
          {theme.logo ? (
            <img src={theme.logo} alt="" className="size-10 rounded-xl object-contain" />
          ) : (
            <div className="grid size-10 place-items-center rounded-xl text-base font-bold" style={{ background: colors.primary, color: colors.buttonText }}>
              {orgName.trim().charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{orgName}</p>
            <p className="text-xs opacity-60">{t("brand.preview.surveyName")}</p>
          </div>
        </div>
        <div className="space-y-4 rounded-2xl p-4 shadow-sm" style={{ background: colors.card }}>
          <p className="text-sm font-semibold leading-relaxed">{t("brand.preview.question")}</p>
          <div className="flex justify-center gap-1.5" aria-hidden>
            {[1, 2, 3, 4, 5].map((n) => (
              <Star key={n} className="size-7" style={{ color: colors.primary, fill: n <= 4 ? colors.primary : "transparent" }} />
            ))}
          </div>
          <div className="h-16 rounded-xl border text-xs opacity-50" style={{ borderColor: `${colors.text}26` }}>
            <p className="p-2.5">{t("brand.preview.comment")}</p>
          </div>
          <div className="rounded-xl py-2.5 text-center text-sm font-semibold" style={{ background: colors.primary, color: colors.buttonText }}>
            {t("brand.preview.submit")}
          </div>
        </div>
        <p className="mt-4 text-center text-[11px] opacity-50" style={{ fontFamily: `"${theme.fontEn}", sans-serif` }} dir="ltr">
          Powered by Tapioo
        </p>
      </div>
    </div>
  );
}

export function BrandPage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: saved, isLoading } = useQuery(brandQuery);
  const save = useSaveBrand();
  const errorText = useErrorText();
  const err = errorText(save.error);
  const [theme, setTheme] = useState<Omit<BrandTheme, "updatedAt"> | null>(null);
  const isOwner = me?.user.role === "owner";

  useEffect(() => {
    if (saved) setTheme({ fontAr: saved.fontAr, fontEn: saved.fontEn, colors: saved.colors, logo: saved.logo });
  }, [saved]);

  const orgName = me ? (i18n.language === "en" && me.customer.orgNameEn ? me.customer.orgNameEn : me.customer.orgNameAr) : "";
  const dirty = !!saved && !!theme && JSON.stringify({ fontAr: saved.fontAr, fontEn: saved.fontEn, colors: saved.colors, logo: saved.logo }) !== JSON.stringify(theme);

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (theme) save.mutate(theme);
  };
  const setColor = (k: keyof BrandColors) => (v: string) => {
    save.reset();
    setTheme((th) => (th ? { ...th, colors: { ...th.colors, [k]: v } } : th));
  };

  return (
    <Page>
      <PageHeader title={t("nav.brand")} description={t("brand.subtitle")} />
      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-base">{t("brand.formTitle")}</CardTitle>
            <CardDescription>{isOwner ? t("brand.formDesc") : t("settings.ownerOnly")}</CardDescription>
          </CardHeader>
          <CardContent>
            {isLoading || !theme ? (
              <div className="grid gap-5 sm:grid-cols-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              <form onSubmit={onSubmit} className="space-y-6">
                {err && <FormError text={err.message} />}
                <fieldset disabled={!isOwner} className="space-y-6">
                  <div>
                    <p className="mb-3 text-sm font-semibold">{t("brand.fonts")}</p>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <FontSelect id="fontAr" label={t("brand.fontAr")} value={theme.fontAr} disabled={!isOwner} onChange={(v) => setTheme({ ...theme, fontAr: v })} />
                      <FontSelect id="fontEn" label={t("brand.fontEn")} value={theme.fontEn} disabled={!isOwner} onChange={(v) => setTheme({ ...theme, fontEn: v })} />
                    </div>
                  </div>
                  <div>
                    <p className="mb-3 text-sm font-semibold">{t("brand.colorsTitle")}</p>
                    <div className="grid gap-5 sm:grid-cols-2">
                      {COLOR_KEYS.map((k) => (
                        <ColorField key={k} name={k} value={theme.colors[k]} onChange={setColor(k)} />
                      ))}
                    </div>
                  </div>
                  <LogoField
                    value={theme.logo}
                    disabled={!isOwner}
                    onChange={(logo) => {
                      save.reset();
                      setTheme({ ...theme, logo });
                    }}
                  />
                </fieldset>
                {isOwner && (
                  <SaveBar
                    pending={save.isPending}
                    saved={save.isSuccess && !dirty}
                    disabled={!dirty}
                    extra={
                      <Button type="button" variant="ghost" size="sm" onClick={() => setTheme({ ...DEFAULTS, logo: theme.logo })} className="text-muted-foreground">
                        <RotateCcw />
                        {t("brand.reset")}
                      </Button>
                    }
                  />
                )}
              </form>
            )}
          </CardContent>
        </Card>

        <div className="lg:sticky lg:top-24 lg:h-fit">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold">
            <Smartphone className="size-4 text-muted-foreground" />
            {t("brand.previewTitle")}
          </p>
          {theme ? <Preview theme={theme} orgName={orgName} /> : <Skeleton className="mx-auto h-[30rem] w-[19rem] rounded-[2rem]" />}
          <p className="mt-3 text-center text-xs text-muted-foreground">{t("brand.previewNote")}</p>
        </div>
      </div>
    </Page>
  );
}
