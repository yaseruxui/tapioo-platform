import { Link, Outlet, useRouterState } from "@tanstack/react-router";
import { Languages } from "lucide-react";
import { useTranslation } from "react-i18next";
import { NAV } from "@/lib/nav";
import { langFromPath } from "@/i18n";

/** Prefix a dashboard path with /en when the UI is in English. */
export function useLocalePath() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const lang = langFromPath(pathname);
  const bare = lang === "en" ? pathname.replace(/^\/en/, "") || "/" : pathname;
  return {
    lang,
    bare,
    to: (p: string) => (lang === "en" ? `/en${p}` : p),
    switchTo: lang === "en" ? bare : `/en${bare === "/" ? "" : bare}`,
  };
}

export function Shell() {
  const { t } = useTranslation();
  const { bare, to, switchTo } = useLocalePath();

  return (
    <div className="min-h-screen md:flex">
      <aside className="border-slate-200 bg-white md:sticky md:top-0 md:h-screen md:w-64 md:shrink-0 md:border-e">
        <div className="flex h-16 items-center justify-between px-5">
          <span className="text-xl font-bold text-brand-600">{t("app.name")}</span>
          <a
            href={switchTo}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-100 md:hidden"
          >
            <Languages className="size-4" />
            {t("common.language")}
          </a>
        </div>
        <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-col md:overflow-visible">
          {NAV.map((item) => {
            const active = bare.startsWith(item.path);
            const Icon = item.icon;
            return (
              <Link
                key={item.path}
                to={to(item.path)}
                className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                  active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon className="size-4" />
                {t(`nav.${item.key}`)}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="flex-1">
        <header className="hidden h-16 items-center justify-end border-b border-slate-200 bg-white px-6 md:flex">
          <a
            href={switchTo}
            className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100"
          >
            <Languages className="size-4" />
            {t("common.language")}
          </a>
        </header>
        <main className="p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
