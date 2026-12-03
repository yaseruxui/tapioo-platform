import type { QueryClient } from "@tanstack/react-query";
import {
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  redirect,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Shell } from "@/components/Shell";
import { ADMIN_SECTIONS, AdminShell } from "@/components/AdminShell";
import { PlanPage } from "@/routes/plan";
import { applyDocumentLang, langFromPath } from "@/i18n";
import { meQuery } from "@/lib/auth";
import { NAV, type NavItem } from "@/lib/nav";
import {
  ForgotPasswordPage,
  RegisterPage,
  ResetPasswordPage,
  SignInPage,
} from "@/routes/auth-pages";
import { BrandPage } from "@/routes/brand";
import { AlertsPage } from "@/routes/alerts";
import { EmployeesPage } from "@/routes/employees";
import { ComplaintsPage } from "@/routes/complaints";
import { NotificationsPage } from "@/routes/notifications";
import { GoogleReviewsPage } from "@/routes/google-reviews";
import { PosPage } from "@/routes/pos";
import { AdminPage } from "@/routes/admin";
import { PlaceholderPage } from "@/routes/pages";
import { PublicSurveyPage, StandOffPage } from "@/routes/public-survey";
import { EmbedWidgetPage } from "@/routes/embed-widget";
import { StandsPage } from "@/routes/stands";
import { StorePage } from "@/routes/store";
import { SurveyEditorPage } from "@/routes/survey-editor";
import { SurveysPage } from "@/routes/surveys";
import { SettingsPage } from "@/routes/settings";

/** Pages that are built; every other nav item shows what its phase will add. */
const PAGES: Partial<Record<NavItem["key"], () => React.ReactNode>> = {
  surveys: SurveysPage,
  google: GoogleReviewsPage,
  pos: PosPage,
  alerts: AlertsPage,
  stands: StandsPage,
  store: StorePage,
  complaints: ComplaintsPage,
  notifications: NotificationsPage,
  employees: EmployeesPage,
  brand: BrandPage,
  settings: SettingsPage,
  plan: PlanPage,
};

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

const rootRoute = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
});

/** Only allow redirects back to our own paths. */
export function safeRedirect(target: unknown, fallback: string): string {
  return typeof target === "string" &&
    target.startsWith("/") &&
    !target.startsWith("//")
    ? target
    : fallback;
}

/** Builds the same tree for Arabic (/) and English (/en). */
function localeTree(prefix: "" | "/en") {
  const home = `${prefix}/surveys`;

  // Signed-in users skip the auth pages.
  const guestOnly = async ({
    context,
  }: {
    context: { queryClient: QueryClient };
  }) => {
    const me = await context.queryClient.ensureQueryData(meQuery);
    if (me) throw redirect({ href: home });
  };
  const validateSearch = (s: Record<string, unknown>) => ({
    redirect: typeof s.redirect === "string" ? s.redirect : undefined,
  });

  const signIn = createRoute({
    getParentRoute: () => rootRoute,
    path: `${prefix}/sign-in`,
    validateSearch,
    beforeLoad: guestOnly,
    component: SignInPage,
  });
  const register = createRoute({
    getParentRoute: () => rootRoute,
    path: `${prefix}/register`,
    beforeLoad: guestOnly,
    component: RegisterPage,
  });

  const forgot = createRoute({
    getParentRoute: () => rootRoute,
    path: `${prefix}/forgot-password`,
    beforeLoad: guestOnly,
    component: ForgotPasswordPage,
  });
  // No guest check: someone signed in on another device can still finish a reset.
  const reset = createRoute({
    getParentRoute: () => rootRoute,
    path: `${prefix}/reset-password`,
    component: ResetPasswordPage,
  });

  // Everything inside the dashboard needs a session.
  const shell = createRoute({
    getParentRoute: () => rootRoute,
    id: `shell${prefix || "-ar"}`,
    beforeLoad: async ({ context, location }) => {
      const me = await context.queryClient.ensureQueryData(meQuery);
      if (!me)
        throw redirect({
          href: `${prefix}/sign-in?redirect=${encodeURIComponent(location.href)}`,
        });
      return { me };
    },
    component: Shell,
  });
  const index = createRoute({
    getParentRoute: () => rootRoute,
    path: prefix || "/",
    beforeLoad: () => {
      throw redirect({ href: home });
    },
  });
  const pages = NAV.map((item) =>
    createRoute({
      getParentRoute: () => shell,
      path: `${prefix}${item.path}`,
      component: PAGES[item.key] ?? PlaceholderPage,
    }),
  );
  const editor = createRoute({
    getParentRoute: () => shell,
    path: `${prefix}/surveys/$surveyId`,
    validateSearch: (s: Record<string, unknown>) => ({
      tab: typeof s.tab === "string" ? s.tab : undefined,
    }),
    component: SurveyEditorPage,
  });
  // Platform admin area: its own layout, apart from the organisation dashboard.
  // The API answers 404 to non-admins; this guard only keeps the page tidy.
  const adminShell = createRoute({
    getParentRoute: () => rootRoute,
    id: `admin${prefix || "-ar"}`,
    beforeLoad: async ({ context, location }) => {
      const me = await context.queryClient.ensureQueryData(meQuery);
      if (!me)
        throw redirect({
          href: `${prefix}/sign-in?redirect=${encodeURIComponent(location.href)}`,
        });
      if (!me.user.isAdmin) throw redirect({ href: home });
    },
    component: AdminShell,
  });
  const adminPages = ADMIN_SECTIONS.map((s) => s.path.slice("/admin".length)).map((p) =>
    createRoute({
      getParentRoute: () => adminShell,
      path: `${prefix}/admin${p}`,
      component: AdminPage,
    }),
  );
  return [
    index,
    signIn,
    register,
    forgot,
    reset,
    shell.addChildren([...pages, editor]),
    adminShell.addChildren(adminPages),
  ];
}

/** Public respondent page: no sign-in, no dashboard chrome. */
const publicSurvey = createRoute({
  getParentRoute: () => rootRoute,
  path: "/s/$code",
  component: PublicSurveyPage,
});

const standOff = createRoute({
  getParentRoute: () => rootRoute,
  path: "/stand-off",
  component: StandOffPage,
});
const embedWidget = createRoute({
  getParentRoute: () => rootRoute,
  path: "/w/$token",
  component: EmbedWidgetPage,
});
const routeTree = rootRoute.addChildren([
  ...localeTree(""),
  ...localeTree("/en"),
  publicSurvey,
  standOff,
  embedWidget,
]);

export function createAppRouter(queryClient: QueryClient) {
  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
  });
}

export let router: ReturnType<typeof createAppRouter>;
export function initRouter(queryClient: QueryClient) {
  router = createAppRouter(queryClient);
  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
