import { useQuery } from "@tanstack/react-query";
import { PERMISSIONS } from "@tapioo/shared";
import { Check, Copy, KeyRound, Loader2, MoreHorizontal, Power, ShieldCheck, Trash2, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  memberGrantsQuery,
  membersQuery,
  useAddMember,
  useRemoveMember,
  useSaveGrants,
  useSetMemberStatus,
  type GrantResourceType,
  type Member,
  type MemberGrant,
} from "@/lib/account";
import { ApiRequestError } from "@/lib/api";
import { meQuery } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { surveysQuery } from "@/lib/surveys";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<Member["status"], string> = {
  active: "bg-success/10 text-success",
  invited: "bg-warning/10 text-warning",
  disabled: "bg-muted text-muted-foreground",
};

/** Permission key → i18n key (i18next treats dots as nesting). */
export const permKey = (p: string) => `perm.${p.replaceAll(".", "_")}`;

export function EmployeesPage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: members, isLoading } = useQuery(membersQuery);
  const isOwner = me?.user.role === "owner";
  const [adding, setAdding] = useState(false);
  const [grantsFor, setGrantsFor] = useState<Member | null>(null);
  const [removing, setRemoving] = useState<Member | null>(null);
  const setStatus = useSetMemberStatus();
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
          isOwner && (
            <Button size="lg" onClick={() => setAdding(true)}>
              <UserPlus />
              {t("employees.add")}
            </Button>
          )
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
                  <TableHead className="hidden md:table-cell">{t("employees.cols.role")}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t("employees.cols.status")}</TableHead>
                  <TableHead className="hidden sm:table-cell">{t("employees.cols.since")}</TableHead>
                  <TableHead className="w-12 pe-4">
                    <span className="sr-only">{t("common.actions")}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading &&
                  Array.from({ length: 2 }).map((_, i) => (
                    <TableRow key={i}>
                      <TableCell className="ps-6" colSpan={5}>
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
                          <Badge variant="secondary" className={cn("mt-1 sm:hidden", STATUS_TONE[m.status])}>
                            {t(`user.${m.role}`)} · {t(`employees.status.${m.status}`)}
                          </Badge>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">{t(`user.${m.role}`)}</TableCell>
                    <TableCell className="hidden sm:table-cell">
                      <Badge variant="secondary" className={STATUS_TONE[m.status]}>
                        {t(`employees.status.${m.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell className="hidden tabular-nums text-muted-foreground sm:table-cell">
                      {me && formatDate(m.createdAt, me.customer.timezone, i18n.language)}
                    </TableCell>
                    <TableCell className="pe-4">
                      {isOwner && m.role !== "owner" && (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon" aria-label={t("common.actions")}>
                              <MoreHorizontal />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => setGrantsFor(m)}>
                              <ShieldCheck />
                              {t("employees.editGrants")}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              disabled={setStatus.isPending}
                              onSelect={() => setStatus.mutate({ id: m.id, status: m.status === "disabled" ? "active" : "disabled" })}
                            >
                              <Power />
                              {m.status === "disabled" ? t("employees.enable") : t("employees.disable")}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onSelect={() => setRemoving(m)}>
                              <Trash2 />
                              {t("employees.remove")}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {members?.length === 1 && isOwner && (
            <div className="flex flex-col items-start gap-3 border-t bg-muted/30 px-6 py-5 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
              {t("employees.aloneHint")}
              <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
                <UserPlus />
                {t("employees.add")}
              </Button>
            </div>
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

      <AddMemberDialog open={adding} onOpenChange={setAdding} />
      <GrantsSheet member={grantsFor} onClose={() => setGrantsFor(null)} />
      <RemoveDialog member={removing} onClose={() => setRemoving(null)} />
    </Page>
  );
}

// ---------- add ----------

function AddMemberDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const add = useAddMember();
  const [form, setForm] = useState({ name: "", email: "", phone: "" });
  const [created, setCreated] = useState<{ name: string; email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const emailTaken = add.error instanceof ApiRequestError && add.error.body.code === "email_taken";
  const err = emailTaken ? { field: "email", message: t("employees.emailTaken") } : errorText(add.error);

  const close = (o: boolean) => {
    onOpenChange(o);
    if (!o) {
      setForm({ name: "", email: "", phone: "" });
      setCreated(null);
      setCopied(false);
      add.reset();
    }
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    add.mutate(
      { name: form.name.trim(), email: form.email.trim(), phone: form.phone.trim() || undefined },
      { onSuccess: (r) => setCreated({ name: r.member.name, email: r.member.email, password: r.tempPassword }) },
    );
  };

  const copy = async () => {
    if (!created) return;
    await navigator.clipboard.writeText(created.password).catch(() => undefined);
    setCopied(true);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <KeyRound className="size-5 text-primary" />
                {t("employees.createdTitle")}
              </DialogTitle>
              <DialogDescription>{t("employees.createdDesc", { name: created.name })}</DialogDescription>
            </DialogHeader>
            <div className="space-y-3 rounded-xl border bg-muted/40 p-4 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">{t("employees.fields.email")}</span>
                <span dir="ltr" className="truncate font-medium">
                  {created.email}
                </span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">{t("employees.tempPassword")}</span>
                <div className="flex items-center gap-1">
                  <code dir="ltr" className="rounded-md bg-background px-2 py-1 font-mono text-base tracking-wider">
                    {created.password}
                  </code>
                  <Button variant="ghost" size="icon" onClick={copy} aria-label={t("employees.copy")}>
                    {copied ? <Check className="text-success" /> : <Copy />}
                  </Button>
                </div>
              </div>
            </div>
            <p className="text-xs text-warning">{t("employees.onceWarning")}</p>
            <DialogFooter>
              <Button onClick={() => close(false)}>{t("employees.done")}</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit} className="space-y-5" noValidate>
            <DialogHeader>
              <DialogTitle>{t("employees.add")}</DialogTitle>
              <DialogDescription>{t("employees.addDesc")}</DialogDescription>
            </DialogHeader>
            <Field
              id="m-name"
              label={t("employees.fields.name")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              error={err?.field === "name" ? err.message : undefined}
              autoFocus
              required
              maxLength={80}
            />
            <Field
              id="m-email"
              type="email"
              dir="ltr"
              label={t("employees.fields.email")}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              error={err?.field === "email" ? err.message : undefined}
              required
            />
            <Field
              id="m-phone"
              type="tel"
              dir="ltr"
              label={t("employees.fields.phone")}
              hint={t("common.optional")}
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              maxLength={20}
            />
            {err && !err.field && <FormError text={err.message} />}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => close(false)}>
                {t("common.cancel")}
              </Button>
              <Button type="submit" disabled={add.isPending || form.name.trim().length < 2 || !form.email.trim()}>
                {add.isPending && <Loader2 className="animate-spin" />}
                {t("employees.addSubmit")}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}

// ---------- remove ----------

function RemoveDialog({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { t } = useTranslation();
  const remove = useRemoveMember();
  return (
    <AlertDialog open={!!member} onOpenChange={(o) => !o && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t("employees.removeTitle", { name: member?.name })}</AlertDialogTitle>
          <AlertDialogDescription>{t("employees.removeDesc")}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (member) remove.mutate(member.id, { onSuccess: onClose });
            }}
          >
            {t("employees.removeConfirm")}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// ---------- grants ----------

const SECTIONS: { type: GrantResourceType; group: keyof typeof PERMISSIONS; pickSurveys: boolean }[] = [
  { type: "survey", group: "surveys", pickSurveys: true },
  { type: "complaintSurvey", group: "complaints", pickSurveys: true },
  { type: "stand", group: "stands", pickSurveys: false },
  { type: "alert", group: "alerts", pickSurveys: false },
];

interface SectionState {
  scope: "all" | "some";
  ids: string[];
  permissions: string[];
}
type GrantsState = Record<GrantResourceType, SectionState>;

/** Server rows → one editable state per resource type (same permissions for every picked survey). */
function toState(grants: MemberGrant[]): GrantsState {
  const st = {} as GrantsState;
  for (const s of SECTIONS) {
    const rows = grants.filter((g) => g.resourceType === s.type);
    const all = rows.find((g) => g.resourceId === null);
    st[s.type] = all
      ? { scope: "all", ids: [], permissions: [...all.permissions] }
      : { scope: rows.length ? "some" : "all", ids: rows.map((g) => g.resourceId!), permissions: [...new Set(rows.flatMap((g) => g.permissions))] };
  }
  return st;
}

function toGrants(st: GrantsState): MemberGrant[] {
  return SECTIONS.flatMap(({ type }): MemberGrant[] => {
    const s = st[type];
    if (!s.permissions.length) return [];
    if (s.scope === "all") return [{ resourceType: type, resourceId: null, permissions: s.permissions }];
    return s.ids.map((id) => ({ resourceType: type, resourceId: id, permissions: s.permissions }));
  });
}

function GrantsSheet({ member, onClose }: { member: Member | null; onClose: () => void }) {
  const { i18n } = useTranslation();
  return (
    <Sheet open={!!member} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side={i18n.language === "ar" ? "left" : "right"} className="w-full gap-0 sm:max-w-xl">
        {member && <GrantsEditor key={member.id} member={member} onClose={onClose} />}
      </SheetContent>
    </Sheet>
  );
}

function GrantsEditor({ member, onClose }: { member: Member; onClose: () => void }) {
  const { t } = useTranslation();
  const errorText = useErrorText();
  const { data: grants, isLoading } = useQuery(memberGrantsQuery(member.id));
  const { data: surveys } = useQuery(surveysQuery);
  const save = useSaveGrants();
  const [draft, setDraft] = useState<GrantsState | null>(null);
  const state = draft ?? (grants ? toState(grants) : null);
  const err = errorText(save.error);
  const missingPick = state && SECTIONS.some((s) => state[s.type].scope === "some" && state[s.type].permissions.length > 0 && state[s.type].ids.length === 0);

  const patch = (type: GrantResourceType, p: Partial<SectionState>) => state && setDraft({ ...state, [type]: { ...state[type], ...p } });
  const toggle = (list: string[], v: string, on: boolean) => (on ? [...new Set([...list, v])] : list.filter((x) => x !== v));

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex items-center gap-2">
          <ShieldCheck className="size-5 text-primary" />
          {t("employees.grantsTitle", { name: member.name })}
        </SheetTitle>
        <SheetDescription>{t("employees.grantsDesc")}</SheetDescription>
      </SheetHeader>

      <div className="flex-1 overflow-y-auto p-4">
        {isLoading || !state ? (
          <div className="space-y-3">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-40 w-full" />
          </div>
        ) : (
          <Tabs defaultValue="survey">
            <TabsList className="w-full justify-start overflow-x-auto">
              {SECTIONS.map((s) => (
                <TabsTrigger key={s.type} value={s.type} className="flex-none gap-1.5 sm:flex-1">
                  {t(`employees.groups.${s.group}`)}
                  {state[s.type].permissions.length > 0 && (
                    <span className="rounded-full bg-primary/10 px-1.5 text-[11px] tabular-nums text-primary">{state[s.type].permissions.length}</span>
                  )}
                </TabsTrigger>
              ))}
            </TabsList>
            {SECTIONS.map((s) => {
              const sec = state[s.type];
              const allowed = PERMISSIONS[s.group] as readonly string[];
              return (
                <TabsContent key={s.type} value={s.type} className="mt-4 space-y-5">
                  <section className="space-y-2.5">
                    <h3 className="text-sm font-semibold">{t("employees.scope")}</h3>
                    {s.pickSurveys ? (
                      <RadioGroup value={sec.scope} onValueChange={(v) => patch(s.type, { scope: v as SectionState["scope"] })} className="gap-2">
                        <Label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                          <RadioGroupItem value="all" className="mt-0.5" />
                          <span>
                            <span className="block font-medium">{t("employees.scopeAll")}</span>
                            <span className="text-xs text-muted-foreground">{t("employees.scopeAllHint")}</span>
                          </span>
                        </Label>
                        <Label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5">
                          <RadioGroupItem value="some" className="mt-0.5" />
                          <span className="font-medium">{t("employees.scopeSome")}</span>
                        </Label>
                      </RadioGroup>
                    ) : (
                      <p className="rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">{t("employees.scopeAllOnly")}</p>
                    )}
                    {s.pickSurveys && sec.scope === "some" && (
                      <div className="max-h-52 space-y-1 overflow-y-auto rounded-lg border p-2">
                        {!surveys?.surveys.length && <p className="p-2 text-sm text-muted-foreground">{t("employees.noSurveys")}</p>}
                        {surveys?.surveys.map((sv) => (
                          <Label key={sv.id} className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 font-normal hover:bg-muted">
                            <Checkbox checked={sec.ids.includes(sv.id)} onCheckedChange={(c) => patch(s.type, { ids: toggle(sec.ids, sv.id, c === true) })} />
                            <span className="truncate">{sv.name}</span>
                          </Label>
                        ))}
                      </div>
                    )}
                  </section>

                  <section className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold">{t("employees.allowed")}</h3>
                      <Button
                        variant="link"
                        size="sm"
                        className="h-auto p-0"
                        onClick={() => patch(s.type, { permissions: sec.permissions.length === allowed.length ? [] : [...allowed] })}
                      >
                        {sec.permissions.length === allowed.length ? t("employees.clearAll") : t("employees.selectAll")}
                      </Button>
                    </div>
                    <div className="divide-y rounded-lg border">
                      {allowed.map((p) => (
                        <Label key={p} className="flex cursor-pointer items-center gap-3 px-3 py-2.5 font-normal hover:bg-muted/50">
                          <Checkbox checked={sec.permissions.includes(p)} onCheckedChange={(c) => patch(s.type, { permissions: toggle(sec.permissions, p, c === true) })} />
                          {t(permKey(p))}
                        </Label>
                      ))}
                    </div>
                  </section>
                </TabsContent>
              );
            })}
          </Tabs>
        )}
      </div>

      <SheetFooter className="border-t">
        {missingPick && <p className="text-xs text-warning">{t("employees.pickSurveys")}</p>}
        {err && <FormError text={err.message} />}
        {save.isSuccess && !draft && <p className={cn("flex items-center gap-1.5 text-sm text-success")}><Check className="size-4" />{t("employees.saved")}</p>}
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={!draft || save.isPending || !!missingPick}
            onClick={() => state && save.mutate({ id: member.id, grants: toGrants(state) }, { onSuccess: () => setDraft(null) })}
          >
            {save.isPending && <Loader2 className="animate-spin" />}
            {t("employees.saveGrants")}
          </Button>
          <Button variant="outline" onClick={onClose}>
            {t("common.close")}
          </Button>
        </div>
      </SheetFooter>
    </>
  );
}
