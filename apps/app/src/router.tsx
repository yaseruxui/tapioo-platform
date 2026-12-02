import { createRootRoute, createRoute, createRouter, Outlet, redirect } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Shell } from "@/components/Shell";
import { applyDocumentLang, langFromPath } from "@/i18n";
import { NAV } from "@/lib/nav";
import { PlaceholderPage, SignInPage, SurveysPage } from "@/routes/pages";

function Root() {
  const { i18n } = useTranslation();
  useEffect(() => {
    const sync = () => {
      const lang = langFromPath(window.location.pathname);
      if (i18n.language !== lang) void i18n.changeLanguage(lang);
      applyDocumentLang(lang);
      document.title = i18n.t("app.title");
    };
    sync();
    return router.subscribe("onResolved", sync);
  }, [i18n]);
  return <Outlet />;
}

const rootRoute = createRootRoute({ component: Root });

/** Builds the same tree for Arabic (/) and English (/en). */
function localeTree(prefix: "" | "/en") {
  const signIn = createRoute({ getParentRoute: () => rootRoute, path: `${prefix}/sign-in`, component: SignInPage });
  const shell = createRoute({ getParentRoute: () => rootRoute, id: `shell${prefix || "-ar"}`, component: Shell });
  const index = createRoute({
    getParentRoute: () => rootRoute,
    path: prefix || "/",
    beforeLoad: () => {
      throw redirect({ href: `${prefix}/surveys` });
    },
  });
  const pages = NAV.map((item) =>
    createRoute({
      getParentRoute: () => shell,
      path: `${prefix}${item.path}`,
      component: item.key === "surveys" ? SurveysPage : PlaceholderPage,
    }),
  );
  return [index, signIn, shell.addChildren(pages)];
}

const routeTree = rootRoute.addChildren([...localeTree(""), ...localeTree("/en")]);

export const router = createRouter({ routeTree, defaultPreload: "intent" });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
