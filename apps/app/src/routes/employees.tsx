import { useQuery } from "@tanstack/react-query";
import { PERMISSIONS } from "@tapioo/shared";
import { ShieldCheck, UserPlus, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Page, PageHeader } from "@/components/Page";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { membersQuery, type Member } from "@/lib/account";
import { meQuery } from "@/lib/auth";
import { formatDate } from "@/lib/format";

const STATUS_TONE: Record<Member["status"], string> = {
  active: "bg-success/10 text-success",
  invited: "bg-warning/10 text-warning",
  disabled: "bg-muted text-muted-foreground",
};

export function EmployeesPage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: members, isLoading } = useQuery(membersQuery);
  const permissionGroups = (Object.keys(PERMISSIONS) as (keyof typeof PERMISSIONS)[]).map((k) => ({
    title: t(`employees.groups.${k}`),
    count: PERMISSIONS[k].length,
  }));

  return (
    <Page>
      <PageHeader
        title={t("nav.employees")}
        description={t("employees.subtitle")}
        action={
          <Button size="lg" disabled title={t("employees.inviteSoon")}>
            <UserPlus />
            {t("employees.invite")}
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <Card className="h-fit gap-0 overflow-hidden py-0 shadow-none">
          <CardHeader className="flex flex-row items-center justify-between border-b py-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-muted-foreground" />
              {t("employees.team")}
            </CardTitle>
            {members && <span className="text-sm tabular-nums text-muted-foreground">{t("employees.count", { count: members.length })}</span>}
          </CardHeader>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-6">{t("employees.cols.name")}</TableHead>
                  <TableHead>{t("employees.cols.role")}</TableHead>
                  <TableHead>{t("employees.cols.status")}</TableHead>
                  <TableHead className="pe-6">{t("employees.cols.since")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading &&
                  Array.from({ length: 2 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell className="ps-6" colSpan={4}>
                        <Skeleton className="h-9 w-full" />
                      </TableCell>
                    </TableRow>
                  ))}
                {members?.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell className="ps-6">
                      <div className="flex items-center gap-3">
                        <Avatar className="size-9 rounded-lg">
                          <AvatarFallback className="rounded-lg bg-primary/10 font-semibold text-primary">{m.name.trim().charAt(0)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate font-medium">
                            {m.name}
                            {m.id === me?.user.id && <span className="ms-1.5 text-xs font-normal text-muted-foreground">({t("employees.you")})</span>}
                          </p>
                          <p className="truncate text-xs text-muted-foreground" dir="ltr">
                            {m.email}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>{t(`user.${m.role}`)}</TableCell>
                    <TableCell>
                      <Badge variant="secondary" className={STATUS_TONE[m.status]}>
                        {t(`employees.status.${m.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="pe-6 tabular-nums text-muted-foreground">
                      {me && formatDate(m.createdAt, me.customer.timezone, i18n.language)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {members?.length === 1 && (
            <div className="border-t bg-muted/30 px-6 py-5 text-sm text-muted-foreground">{t("employees.aloneHint")}</div>
          )}
        </Card>

        <Card className="h-fit shadow-none">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-primary" />
              {t("employees.permissionsTitle")}
            </CardTitle>
            <CardDescription>{t("employees.permissionsDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="divide-y">
              {permissionGroups.map((g) => (
                <li key={g.title} className="flex items-center justify-between py-2.5 text-sm">
                  {g.title}
                  <span className="rounded-full bg-muted px-2 text-xs tabular-nums text-muted-foreground">{g.count}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </Page>
  );
}
