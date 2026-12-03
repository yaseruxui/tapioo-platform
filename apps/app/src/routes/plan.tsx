import { useQuery } from "@tanstack/react-query";
import { FEATURES, LIMIT_KEYS, type Entitlements, type LimitKey } from "@tapioo/shared";
import { Check, MessageCircle, Minus, Star } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Page, PageHeader } from "@/components/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { api } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { publicPlansQuery, publicSettingsQuery, supportHref } from "@/lib/platform";
import { cn } from "@/lib/utils";

const myPlanQuery = {
  queryKey: ["account", "plan"],
  queryFn: () => api<{ plan: string; entitlements: Entitlements; usage: Record<LimitKey, number> }>("/account/plan"),
};

/** The account's plan and usage, next to every plan the marketing site offers. */
export function PlanPage() {
  const { t, i18n } = useTranslation();
  const ar = i18n.language === "ar";
  const n = (v: number) => new Intl.NumberFormat(ar ? "ar-EG-u-nu-latn" : "en-GB").format(v);
  const { data: mine } = useQuery(myPlanQuery);
  const { data: catalog } = useQuery(publicPlansQuery);
  const { data: settings } = useQuery(publicSettingsQuery);
  const current = catalog?.plans.find((p) => p.id === mine?.plan);
  const contact = (planName: string) => supportHref(settings?.support, t("plan.upgradeMessage", { plan: planName }));

  return (
    <Page>
      <PageHeader title={t("nav.plan")} description={t("plan.subtitle")} />
      {!mine || !catalog ? (
        <div className="space-y-4">
          <Skeleton className="h-48" />
          <Skeleton className="h-72" />
        </div>
      ) : (
        <div className="space-y-6">
          <Card className="shadow-none">
            <CardHeader>
              <CardDescription>{t("plan.current")}</CardDescription>
              <CardTitle className="text-xl">{current ? (ar ? current.nameAr : current.nameEn) : mine.plan}</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-x-10 gap-y-5 md:grid-cols-2">
              <div className="space-y-4">
                {LIMIT_KEYS.map((k) => {
                  const max = mine.entitlements.limits[k];
                  const used = mine.usage[k];
                  const pct = max ? Math.min(100, Math.round((used / max) * 100)) : 0;
                  return (
                    <div key={k} className="space-y-1.5">
                      <div className="flex justify-between text-sm">
                        <span>{t(`plan.limit.${k}`)}</span>
                        <span className="tabular-nums text-muted-foreground">
                          {max === null ? t("plan.usedUnlimited", { used: n(used) }) : t("plan.used", { used: n(used), max: n(max) })}
                        </span>
                      </div>
                      {max !== null && <Progress value={pct} className={cn(pct >= 90 && "[&>div]:bg-destructive")} aria-label={t(`plan.limit.${k}`)} />}
                    </div>
                  );
                })}
              </div>
              <ul className="space-y-2 text-sm">
                {FEATURES.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    {mine.entitlements.features[f] ? <Check className="size-4 text-success" /> : <Minus className="size-4 text-muted-foreground" />}
                    <span className={cn(!mine.entitlements.features[f] && "text-muted-foreground")}>{t(`plan.feature.${f}`)}</span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <div>
            <h2 className="mb-3 text-base font-semibold">{t("plan.all")}</h2>
            <div className="grid gap-4 lg:grid-cols-3">
              {catalog.plans.map((p) => {
                const name = ar ? p.nameAr : p.nameEn;
                const isMine = p.id === mine.plan;
                const href = contact(name);
                return (
                  <Card key={p.id} className={cn("relative shadow-none", p.highlighted && "border-primary")}>
                    {p.highlighted && (
                      <Badge className="absolute -top-2.5 start-4 gap-1">
                        <Star className="size-3 fill-current" />
                        {t("plan.popular")}
                      </Badge>
                    )}
                    <CardHeader>
                      <CardTitle>{name}</CardTitle>
                      <CardDescription>{ar ? p.descAr : p.descEn}</CardDescription>
                    </CardHeader>
                    <CardContent className="flex flex-1 flex-col gap-4">
                      <div>
                        {p.monthly === null ? (
                          <p className="text-2xl font-bold">{t("plan.contactPrice")}</p>
                        ) : (
                          <p className="text-2xl font-bold tabular-nums">
                            {formatMoney(p.monthly, i18n.language)}
                            <span className="text-sm font-normal text-muted-foreground"> / {t("plan.month")}</span>
                          </p>
                        )}
                        {p.yearly !== null && <p className="text-xs text-muted-foreground">{t("plan.yearly", { v: formatMoney(p.yearly, i18n.language) })}</p>}
                      </div>
                      <ul className="flex-1 space-y-1.5 text-sm">
                        {(ar ? p.perksAr : p.perksEn).map((perk) => (
                          <li key={perk} className="flex gap-2">
                            <Check className="mt-0.5 size-4 shrink-0 text-primary" />
                            {perk}
                          </li>
                        ))}
                      </ul>
                      {isMine ? (
                        <Button variant="secondary" disabled>
                          {t("plan.yours")}
                        </Button>
                      ) : href ? (
                        <Button variant={p.highlighted ? "default" : "outline"} asChild>
                          <a href={href} target="_blank" rel="noreferrer">
                            <MessageCircle />
                            {t("plan.ask")}
                          </a>
                        </Button>
                      ) : (
                        <p className="text-center text-xs text-muted-foreground">{t("plan.noContact")}</p>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
