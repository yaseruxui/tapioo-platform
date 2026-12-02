import { ClipboardList, Hammer, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NAV } from "@/lib/nav";
import { useLocalePath } from "@/components/Shell";

export function SurveysPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{t("nav.surveys")}</h1>
        <button
          type="button"
          disabled
          title={t("common.comingSoon")}
          className="inline-flex items-center gap-2 rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white opacity-60"
        >
          <Plus className="size-4" />
          {t("surveys.create")}
        </button>
      </div>
      <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
        <ClipboardList className="mx-auto mb-4 size-10 text-slate-400" />
        <p className="text-lg font-semibold">{t("surveys.empty")}</p>
        <p className="mx-auto mt-2 max-w-md text-sm text-slate-500">{t("surveys.emptyHint")}</p>
      </div>
    </div>
  );
}

export function PlaceholderPage() {
  const { t } = useTranslation();
  const { bare } = useLocalePath();
  const item = NAV.find((n) => bare.startsWith(n.path));
  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-6 text-2xl font-bold">{item ? t(`nav.${item.key}`) : ""}</h1>
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-12 text-center">
        <Hammer className="mx-auto mb-3 size-8 text-slate-400" />
        <p className="text-sm text-slate-500">{t("placeholder", { n: item?.phase ?? 1 })}</p>
      </div>
    </div>
  );
}

export function SignInPage() {
  const { t } = useTranslation();
  return (
    <div className="flex min-h-screen items-center justify-center p-4">
      <form className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm" onSubmit={(e) => e.preventDefault()}>
        <h1 className="mb-6 text-center text-xl font-bold">{t("signIn.title")}</h1>
        <label className="mb-1 block text-sm font-medium">{t("signIn.email")}</label>
        <input type="email" dir="ltr" autoComplete="email" className="mb-4 w-full rounded-lg border border-slate-300 px-3 py-2 text-start" />
        <label className="mb-1 block text-sm font-medium">{t("signIn.password")}</label>
        <input type="password" dir="ltr" autoComplete="current-password" className="mb-6 w-full rounded-lg border border-slate-300 px-3 py-2" />
        <button type="submit" className="w-full rounded-lg bg-brand-600 py-2.5 font-semibold text-white hover:bg-brand-700">
          {t("signIn.submit")}
        </button>
        <p className="mt-4 text-center text-sm text-slate-500">
          {t("signIn.noAccount")} <span className="font-medium text-brand-600">{t("signIn.register")}</span>
        </p>
      </form>
    </div>
  );
}
