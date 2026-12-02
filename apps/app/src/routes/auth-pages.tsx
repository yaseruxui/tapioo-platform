import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { AlertCircle, ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/Logo";
import { useLocalePath } from "@/components/Shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ApiRequestError } from "@/lib/api";
import { useRegister, useSignIn } from "@/lib/auth";
import { safeRedirect } from "@/router";

/** Turns an API error into a message in the current UI language, plus the field it belongs to. */
function useErrorText() {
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

function FormError({ text }: { text: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-sm text-destructive">
      <AlertCircle className="mt-0.5 size-4 shrink-0" />
      {text}
    </div>
  );
}

function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { switchTo } = useLocalePath();
  const points = t("signIn.panelPoints", { returnObjects: true }) as string[];

  return (
    <div className="grid min-h-svh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 md:px-12">
        <div className="flex items-center justify-between">
          <Logo className="w-28" />
          <Button variant="ghost" size="sm" asChild>
            <a href={switchTo}>{t("header.language")}</a>
          </Button>
        </div>
        <div className="flex flex-1 items-center justify-center py-10">{children}</div>
      </div>

      <div className="relative hidden overflow-hidden bg-sidebar p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div className="pointer-events-none absolute -top-32 -end-32 size-[28rem] rounded-full bg-[#2884fc] opacity-25 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -start-20 size-[26rem] rounded-full bg-[#1ed68f] opacity-20 blur-3xl" />
        <Logo variant="dark" className="relative w-36" />
        <div className="relative max-w-md space-y-6">
          <h2 className="text-3xl leading-snug font-bold">{t("signIn.panelTitle")}</h2>
          <ul className="space-y-3">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-3 text-white/80">
                <span className="grid size-6 place-items-center rounded-full bg-white/10">
                  <CheckCircle2 className="size-4 text-[#1ed68f]" />
                </span>
                {p}
              </li>
            ))}
          </ul>
        </div>
        <div className="relative flex items-center gap-2 text-sm text-white/50">
          <ArrowLeft className="size-4 ltr:rotate-180" />
          {t("app.tagline")}
        </div>
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  error,
  hint,
  aside,
  ...input
}: React.ComponentProps<typeof Input> & { id: string; label: string; error?: string; hint?: string; aside?: ReactNode }) {
  return (
    <div className="space-y-2">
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

export function SignInPage() {
  const { t } = useTranslation();
  const { to, lang } = useLocalePath();
  const navigate = useNavigate();
  const search = useSearch({ strict: false }) as { redirect?: string };
  const signIn = useSignIn();
  const errorText = useErrorText();
  const err = errorText(signIn.error);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    signIn.mutate(
      { email: String(f.get("email") ?? ""), password: String(f.get("password") ?? "") },
      { onSuccess: () => void navigate({ href: safeRedirect(search.redirect, to("/surveys")) }) },
    );
  };

  return (
    <AuthLayout>
      <form className="w-full max-w-sm space-y-6" onSubmit={onSubmit} noValidate>
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">{t("signIn.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("signIn.subtitle")}</p>
        </div>
        <Button type="button" variant="outline" className="h-11 w-full" disabled title={t("signIn.googleSoon")}>
          <GoogleIcon />
          {t("signIn.google")}
        </Button>
        <div className="flex items-center gap-3 text-xs text-muted-foreground">
          <Separator className="flex-1" />
          {t("signIn.or")}
          <Separator className="flex-1" />
        </div>
        {err && <FormError text={err.message} />}
        <div className="space-y-4">
          <Field id="email" label={t("signIn.email")} type="email" dir="ltr" autoComplete="email" placeholder="name@example.com" required />
          <Field
            id="password"
            label={t("signIn.password")}
            type="password"
            dir="ltr"
            autoComplete="current-password"
            required
            aside={
              <span className="text-xs text-muted-foreground" title={t("signIn.forgotSoon")}>
                {t("signIn.forgot")}
              </span>
            }
          />
        </div>
        <Button type="submit" className="h-11 w-full text-base" disabled={signIn.isPending}>
          {signIn.isPending && <Loader2 className="animate-spin" />}
          {signIn.isPending ? t("signIn.submitting") : t("signIn.submit")}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {t("signIn.noAccount")}{" "}
          <Link to={to("/register")} className="font-medium text-primary hover:underline" data-lang={lang}>
            {t("signIn.register")}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

export function RegisterPage() {
  const { t } = useTranslation();
  const { to, lang } = useLocalePath();
  const navigate = useNavigate();
  const register = useRegister();
  const errorText = useErrorText();
  const err = errorText(register.error);
  const fieldErr = (name: string) => (err?.field === name ? err.message : undefined);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const phone = String(f.get("phone") ?? "").trim();
    register.mutate(
      {
        orgNameAr: String(f.get("orgNameAr") ?? ""),
        name: String(f.get("name") ?? ""),
        email: String(f.get("email") ?? ""),
        phone: phone || undefined,
        password: String(f.get("password") ?? ""),
        acceptTerms: f.get("acceptTerms") === "on",
        locale: lang,
      },
      { onSuccess: () => void navigate({ href: to("/surveys") }) },
    );
  };

  return (
    <AuthLayout>
      <form className="w-full max-w-sm space-y-6" onSubmit={onSubmit} noValidate>
        <div className="space-y-2 text-center">
          <h1 className="text-2xl font-bold">{t("register.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("register.subtitle")}</p>
        </div>
        {err && !err.field && <FormError text={err.message} />}
        <div className="space-y-4">
          <Field id="orgNameAr" label={t("register.orgName")} placeholder={t("register.orgPlaceholder")} autoComplete="organization" error={fieldErr("orgNameAr")} required />
          <Field id="name" label={t("register.name")} autoComplete="name" error={fieldErr("name")} required />
          <Field id="email" label={t("register.email")} type="email" dir="ltr" autoComplete="email" placeholder="name@example.com" error={fieldErr("email")} required />
          <Field id="phone" label={t("register.phone")} type="tel" dir="ltr" autoComplete="tel" placeholder="+9665XXXXXXXX" error={fieldErr("phone")} />
          <Field
            id="password"
            label={t("register.password")}
            type="password"
            dir="ltr"
            autoComplete="new-password"
            hint={t("register.passwordHint")}
            error={fieldErr("password")}
            required
          />
          <div className="space-y-1">
            <label className="flex items-start gap-2.5 text-sm">
              <input type="checkbox" name="acceptTerms" className="mt-0.5 size-4 accent-[var(--primary)]" />
              {t("register.terms")}
            </label>
            {fieldErr("acceptTerms") && <p className="text-xs text-destructive">{fieldErr("acceptTerms")}</p>}
          </div>
        </div>
        <Button type="submit" className="h-11 w-full text-base" disabled={register.isPending}>
          {register.isPending && <Loader2 className="animate-spin" />}
          {register.isPending ? t("register.submitting") : t("register.submit")}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          {t("signIn.haveAccount")}{" "}
          <Link to={to("/sign-in")} className="font-medium text-primary hover:underline">
            {t("signIn.signInLink")}
          </Link>
        </p>
      </form>
    </AuthLayout>
  );
}

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}
