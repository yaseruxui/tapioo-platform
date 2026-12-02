import { CheckCircle2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Page, PageHeader } from "@/components/Page";
import { useLocalePath } from "@/components/Shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { NAV } from "@/lib/nav";

export function PlaceholderPage() {
  const { t } = useTranslation();
  const { bare } = useLocalePath();
  const item = NAV.find((n) => bare.startsWith(n.path));
  if (!item) return null;
  const Icon = item.icon;
  const items = t(`modules.${item.key}.items`, { returnObjects: true }) as string[];

  return (
    <Page>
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
    </Page>
  );
}
