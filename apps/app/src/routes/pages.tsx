import { Link } from "@tanstack/react-router";
import {
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Gauge,
  Mail,
  MapPin,
  MessageSquareText,
  Nfc,
  Plus,
  Sparkles,
  Star,
  type LucideIcon,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import { Logo } from "@/components/Logo";
import { useLocalePath } from "@/components/Shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { NAV } from "@/lib/nav";

function PageHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-bold md:text-3xl">{title}</h1>
        {description && <p className="max-w-2xl text-sm text-muted-foreground md:text-base">{description}</p>}
      </div>
      {action}
    </div>
  );
}

function StatCard({ icon: Icon, label, tone }: { icon: LucideIcon; label: string; tone: string }) {
  const { t } = useTranslation();
  return (
    <Card className="gap-3 py-5 shadow-none">
      <CardContent className="flex flex-col items-start gap-3 px-4 sm:flex-row sm:items-center sm:gap-4 sm:px-5">
        <div className={`grid size-10 shrink-0 sm:size-11 place-items-center rounded-xl ${tone}`}>
          <Icon className="size-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="font-display text-2xl font-bold tabular-nums text-foreground/40" title={t("common.noData")}>
            —
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

const SURVEY_TYPES: { key: "BASIC" | "GMB_STANDARD" | "GMB_INTEGRATION" | "EMAIL"; icon: LucideIcon; tone: string; ai?: boolean }[] = [
  { key: "BASIC", icon: ClipboardList, tone: "bg-primary/10 text-primary" },
  { key: "GMB_STANDARD", icon: MapPin, tone: "bg-success/10 text-success" },
  { key: "GMB_INTEGRATION", icon: MessageSquareText, tone: "bg-[#4536f1]/10 text-[#4536f1]", ai: true },
  { key: "EMAIL", icon: Mail, tone: "bg-warning/10 text-warning" },
];

export function SurveysPage() {
  const { t } = useTranslation();
  const steps = [
    { icon: ClipboardList, title: t("surveys.steps.one"), hint: t("surveys.steps.oneHint") },
    { icon: Nfc, title: t("surveys.steps.two"), hint: t("surveys.steps.twoHint") },
    { icon: BarChart3, title: t("surveys.steps.three"), hint: t("surveys.steps.threeHint") },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title={t("nav.surveys")}
        description={t("surveys.subtitle")}
        action={
          <Button size="lg" disabled title={t("common.soon")} className="shrink-0">
            <Plus />
            {t("surveys.create")}
          </Button>
        }
      />

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatCard icon={ClipboardList} label={t("surveys.stats.active")} tone="bg-primary/10 text-primary" />
        <StatCard icon={MessageSquareText} label={t("surveys.stats.responses")} tone="bg-[#1ebff4]/10 text-[#0e9fcc]" />
        <StatCard icon={Star} label={t("surveys.stats.rating")} tone="bg-star/10 text-star" />
        <StatCard icon={Gauge} label={t("surveys.stats.nps")} tone="bg-success/10 text-success" />
      </div>

      <Tabs defaultValue="all" className="mb-4 min-w-0">
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
        <TabsList>
          {(["all", "active", "draft", "complete"] as const).map((k) => (
            <TabsTrigger key={k} value={k} className="px-4">
              {t(`surveys.tabs.${k}`)}
              <span className="ms-1.5 rounded-full bg-muted px-1.5 text-xs tabular-nums text-muted-foreground">0</span>
            </TabsTrigger>
          ))}
        </TabsList>
        </div>
      </Tabs>

      <Card className="overflow-hidden py-0 shadow-none">
        <div className="relative px-6 pt-12 pb-10 text-center">
          <div className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-primary/[0.06] to-transparent" />
          <div className="relative mx-auto mb-5 grid size-16 place-items-center rounded-2xl bg-brand-gradient shadow-lg shadow-primary/25">
            <ClipboardList className="size-7 text-white" />
          </div>
          <h2 className="relative text-xl font-bold">{t("surveys.empty")}</h2>
          <p className="relative mx-auto mt-2 max-w-md text-sm text-muted-foreground">{t("surveys.emptyHint")}</p>
        </div>

        <div className="grid gap-3 px-4 pb-6 sm:grid-cols-2 md:px-6 lg:grid-cols-4">
          {SURVEY_TYPES.map(({ key, icon: Icon, tone, ai }) => (
            <button
              key={key}
              type="button"
              disabled
              className="group flex flex-col items-start gap-3 rounded-xl border bg-card p-4 text-start transition hover:border-primary/40 hover:shadow-md disabled:cursor-not-allowed"
            >
              <div className="flex w-full items-center justify-between">
                <div className={`grid size-10 place-items-center rounded-lg ${tone}`}>
                  <Icon className="size-5" />
                </div>
                {ai && (
                  <Badge variant="secondary" className="gap-1 bg-[#4536f1]/10 text-[#4536f1]">
                    <Sparkles className="size-3" />
                    AI
                  </Badge>
                )}
              </div>
              <div>
                <p className="font-semibold">{t(`surveys.types.${key}`)}</p>
                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{t(`surveys.types.${key}_hint`)}</p>
              </div>
              <span className="mt-auto inline-flex items-center gap-1 text-xs font-medium text-primary/70">
                {t("common.soon")}
              </span>
            </button>
          ))}
        </div>

        <Separator />
        <div className="bg-muted/40 px-4 py-6 md:px-6">
          <p className="mb-4 text-sm font-semibold">{t("surveys.steps.title")}</p>
          <ol className="grid gap-4 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="grid size-8 shrink-0 place-items-center rounded-full bg-background text-sm font-bold text-primary ring-1 ring-border">
                  {i + 1}
                </span>
                <div>
                  <p className="text-sm font-medium">{s.title}</p>
                  <p className="text-xs text-muted-foreground">{s.hint}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </Card>
    </div>
  );
}

export function PlaceholderPage() {
  const { t } = useTranslation();
  const { bare } = useLocalePath();
  const item = NAV.find((n) => bare.startsWith(n.path));
  if (!item) return null;
  const Icon = item.icon;
  const items = t(`modules.${item.key}.items`, { returnObjects: true }) as string[];

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={t(`nav.${item.key}`)} description={t(`modules.${item.key}.desc`)} />
      <Card className="shadow-none">
        <CardHeader className="flex flex-row items-center gap-4">
          <div className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Icon className="size-6" />
          </div>
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2">
              {t(`nav.${item.key}`)}
              <Badge variant="outline">{t("common.phase", { n: item.phase })}</Badge>
            </CardTitle>
            <CardDescription>{t("modules.inPhase", { n: item.phase })}</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <ul className="grid gap-3 sm:grid-cols-2">
            {items.map((line) => (
              <li key={line} className="flex items-start gap-2.5 rounded-lg border bg-muted/30 p-3 text-sm">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
                {line}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}

export function SignInPage() {
  const { t } = useTranslation();
  const { to, switchTo } = useLocalePath();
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
        <div className="flex flex-1 items-center justify-center py-10">
          <form className="w-full max-w-sm space-y-6" onSubmit={(e) => e.preventDefault()}>
            <div className="space-y-2 text-center">
              <h1 className="text-2xl font-bold">{t("signIn.title")}</h1>
              <p className="text-sm text-muted-foreground">{t("signIn.subtitle")}</p>
            </div>
            <Button type="button" variant="outline" className="h-11 w-full" disabled>
              <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
                <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
                <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
                <path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z" />
                <path fill="#EA4335" d="M12 5.4c1.6 0 3 .6 4.2 1.6l3.1-3.1A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
              </svg>
              {t("signIn.google")}
            </Button>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <Separator className="flex-1" />
              {t("signIn.or")}
              <Separator className="flex-1" />
            </div>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">{t("signIn.email")}</Label>
                <Input id="email" type="email" dir="ltr" autoComplete="email" placeholder="name@example.com" className="h-11" />
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">{t("signIn.password")}</Label>
                  <span className="text-xs text-muted-foreground">{t("signIn.forgot")}</span>
                </div>
                <Input id="password" type="password" dir="ltr" autoComplete="current-password" className="h-11" />
              </div>
            </div>
            <Button type="submit" className="h-11 w-full text-base" asChild>
              <Link to={to("/surveys")}>{t("signIn.submit")}</Link>
            </Button>
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-center text-xs text-[#9a6300]">{t("signIn.notWired")}</p>
            <p className="text-center text-sm text-muted-foreground">
              {t("signIn.noAccount")} <span className="font-medium text-primary">{t("signIn.register")}</span>
            </p>
          </form>
        </div>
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
