import { useQuery } from "@tanstack/react-query";
import { History, KeyRound, Building2, UserRound } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, SaveBar, useErrorText } from "@/components/form";
import { Page, PageHeader, Section } from "@/components/Page";
import { useLocalePath } from "@/components/Shell";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  activityQuery,
  organizationQuery,
  TIMEZONES,
  useChangePassword,
  useUpdateOrganization,
  useUpdateProfile,
} from "@/lib/account";
import { meQuery } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";

const text = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function ProfileTab() {
  const { t } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const update = useUpdateProfile();
  const errorText = useErrorText();
  const err = errorText(update.error);
  if (!me) return null;

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    update.mutate({ name: text(f, "name"), phone: text(f, "phone") });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {err && !err.field && <FormError text={err.message} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field id="name" label={t("settings.profile.name")} defaultValue={me.user.name} autoComplete="name" error={err?.field === "name" ? err.message : undefined} />
        <Field
          id="phone"
          label={t("settings.profile.phone")}
          defaultValue={me.user.phone ?? ""}
          type="tel"
          dir="ltr"
          placeholder="+2010XXXXXXXX"
          autoComplete="tel"
          error={err?.field === "phone" ? err.message : undefined}
        />
        <Field
          id="email"
          label={t("settings.profile.email")}
          defaultValue={me.user.email}
          dir="ltr"
          readOnly
          disabled
          hint={t("settings.profile.emailHint")}
          className="sm:col-span-2"
        />
      </div>
      <SaveBar pending={update.isPending} saved={update.isSuccess} />
    </form>
  );
}

function OrganizationTab({ isOwner }: { isOwner: boolean }) {
  const { t } = useTranslation();
  const { data: org, isLoading } = useQuery(organizationQuery);
  const update = useUpdateOrganization();
  const errorText = useErrorText();
  const err = errorText(update.error);
  const [tz, setTz] = useState<string | null>(null);
  if (isLoading || !org) return <FormSkeleton />;
  const fieldErr = (k: string) => (err?.field === k ? err.message : undefined);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    update.mutate({
      orgNameAr: text(f, "orgNameAr"),
      orgNameEn: text(f, "orgNameEn"),
      sector: text(f, "sector"),
      city: text(f, "city"),
      vatNumber: text(f, "vatNumber"),
      address: text(f, "address"),
      timezone: tz ?? org.timezone,
    });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {!isOwner && <p className="rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground">{t("settings.ownerOnly")}</p>}
      {err && !err.field && <FormError text={err.message} />}
      <fieldset disabled={!isOwner} className="grid gap-5 sm:grid-cols-2">
        <Field id="orgNameAr" label={t("settings.org.nameAr")} defaultValue={org.orgNameAr} dir="rtl" error={fieldErr("orgNameAr")} />
        <Field id="orgNameEn" label={t("settings.org.nameEn")} defaultValue={org.orgNameEn ?? ""} dir="ltr" error={fieldErr("orgNameEn")} />
        <Field id="sector" label={t("settings.org.sector")} defaultValue={org.sector ?? ""} placeholder={t("settings.org.sectorPlaceholder")} />
        <Field id="city" label={t("settings.org.city")} defaultValue={org.city ?? ""} />
        <Field id="vatNumber" label={t("settings.org.vat")} defaultValue={org.vatNumber ?? ""} dir="ltr" error={fieldErr("vatNumber")} />
        <div className="space-y-2">
          <Label htmlFor="timezone">{t("settings.org.timezone")}</Label>
          <Select value={tz ?? org.timezone} onValueChange={setTz} disabled={!isOwner}>
            <SelectTrigger id="timezone" className="h-11 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TIMEZONES.map((z) => (
                <SelectItem key={z} value={z}>
                  {t(`timezones.${z}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t("settings.org.timezoneHint")}</p>
        </div>
        <Field id="address" label={t("settings.org.address")} defaultValue={org.address ?? ""} className="sm:col-span-2" />
      </fieldset>
      {isOwner && <SaveBar pending={update.isPending} saved={update.isSuccess} />}
    </form>
  );
}

function SecurityTab() {
  const { t } = useTranslation();
  const change = useChangePassword();
  const errorText = useErrorText();
  const err = errorText(change.error);
  const [mismatch, setMismatch] = useState(false);

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    const next = String(f.get("newPassword") ?? "");
    if (next !== String(f.get("confirmPassword") ?? "")) {
      setMismatch(true);
      return;
    }
    setMismatch(false);
    change.mutate({ currentPassword: String(f.get("currentPassword") ?? ""), newPassword: next }, { onSuccess: () => form.reset() });
  };

  return (
    <form onSubmit={onSubmit} noValidate className="max-w-md space-y-5">
      {err && !err.field && <FormError text={err.message} />}
      <Field
        id="currentPassword"
        label={t("settings.security.current")}
        type="password"
        dir="ltr"
        autoComplete="current-password"
        error={err?.field === "currentPassword" ? err.message : undefined}
      />
      <Field
        id="newPassword"
        label={t("settings.security.new")}
        type="password"
        dir="ltr"
        autoComplete="new-password"
        hint={t("register.passwordHint")}
        error={err?.field === "newPassword" ? err.message : undefined}
      />
      <Field
        id="confirmPassword"
        label={t("settings.security.confirm")}
        type="password"
        dir="ltr"
        autoComplete="new-password"
        error={mismatch ? t("settings.security.mismatch") : undefined}
      />
      <p className="text-xs text-muted-foreground">{t("settings.security.othersSignedOut")}</p>
      <SaveBar pending={change.isPending} saved={change.isSuccess} label={t("settings.security.submit")} />
    </form>
  );
}

function ActivityTab() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: entries, isLoading } = useQuery(activityQuery);
  if (isLoading || !me) return <FormSkeleton />;
  if (!entries?.length) return <p className="py-10 text-center text-sm text-muted-foreground">{t("common.noData")}</p>;

  return (
    <div className="overflow-x-auto rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="ps-4">{t("settings.activity.action")}</TableHead>
            <TableHead>{t("settings.activity.by")}</TableHead>
            <TableHead className="pe-4">{t("settings.activity.at")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {entries.map((e) => (
            <TableRow key={e.id}>
              <TableCell className="ps-4 font-medium">
                {i18n.exists(`activity.${e.action}`) ? t(`activity.${e.action}`) : e.action}
              </TableCell>
              <TableCell className="text-muted-foreground">{e.userName ?? "—"}</TableCell>
              <TableCell className="pe-4 tabular-nums text-muted-foreground">
                {formatDateTime(e.at, me.customer.timezone, i18n.language)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="border-t bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
        {t("settings.activity.note", { tz: t(`timezones.${me.customer.timezone}`) })}
      </p>
    </div>
  );
}

function FormSkeleton() {
  return (
    <div className="grid gap-5 sm:grid-cols-2">
      {Array.from({ length: 4 }).map((_, i) => (
        <div key={i} className="space-y-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-11 w-full" />
        </div>
      ))}
    </div>
  );
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { lang } = useLocalePath();
  const isOwner = me?.user.role === "owner";
  const tabs: { key: string; icon: typeof History; body: React.ReactNode; wide?: boolean }[] = [
    { key: "profile", icon: UserRound, body: <ProfileTab /> },
    { key: "organization", icon: Building2, body: <OrganizationTab isOwner={isOwner} /> },
    { key: "security", icon: KeyRound, body: <SecurityTab /> },
    ...(isOwner ? [{ key: "activity", icon: History, body: <ActivityTab />, wide: true }] : []),
  ];

  return (
    <Page>
      <PageHeader title={t("nav.settings")} description={t("settings.subtitle")} />
      <Tabs defaultValue="profile" dir={lang === "ar" ? "rtl" : "ltr"} className="gap-6">
        <div className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
          <TabsList>
            {tabs.map(({ key, icon: Icon }) => (
              <TabsTrigger key={key} value={key} className="gap-2 px-4">
                <Icon className="size-4" />
                {t(`settings.tabs.${key}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>
        {tabs.map(({ key, body, wide }) => (
          <TabsContent key={key} value={key}>
            <Card className="shadow-none">
              <CardContent>
                {wide ? (
                  <div className="space-y-4">
                    <div className="space-y-1">
                      <h2 className="font-semibold">{t(`settings.tabs.${key}`)}</h2>
                      <p className="text-sm text-muted-foreground">{t(`settings.${key}Desc`)}</p>
                    </div>
                    {body}
                  </div>
                ) : (
                  <Section title={t(`settings.tabs.${key}`)} description={t(`settings.${key}Desc`)}>
                    {body}
                  </Section>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        ))}
      </Tabs>
    </Page>
  );
}
