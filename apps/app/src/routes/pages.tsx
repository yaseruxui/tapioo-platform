import {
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
import { useLocalePath } from "@/components/Shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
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
