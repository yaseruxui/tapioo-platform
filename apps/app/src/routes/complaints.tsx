import { useQuery } from "@tanstack/react-query";
import { canMoveComplaint, COMPLAINT_STATUSES, type ComplaintStatus } from "@tapioo/shared";
import { AtSign, Bot, Loader2, MessageSquare, Send, Trash2, UserRound } from "lucide-react";
import { useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import { answerText, ScoreBadge } from "@/components/survey/ResultsTab";
import { SuggestReply } from "@/components/ai/SuggestReply";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { meQuery } from "@/lib/auth";
import {
  complaintQuery,
  complaintsQuery,
  useAssignComplaint,
  useCommentComplaint,
  useDeleteComment,
  useMoveComplaint,
  type ComplaintCard,
} from "@/lib/complaints";
import { formatDateTime } from "@/lib/format";
import { surveysQuery } from "@/lib/surveys";
import { cn } from "@/lib/utils";

const TONE: Record<ComplaintStatus, string> = {
  open: "bg-destructive",
  pending: "bg-warning",
  resolved: "bg-success",
  closed: "bg-muted-foreground/50",
};

export function StatusDot({ status }: { status: ComplaintStatus }) {
  return <span className={cn("inline-block size-2 shrink-0 rounded-full", TONE[status])} />;
}

function CardItem({ c, tz, lang, onOpen, onDragStart }: { c: ComplaintCard; tz: string; lang: string; onOpen: () => void; onDragStart: (e: React.DragEvent) => void }) {
  const { t } = useTranslation();
  return (
    <button
      type="button"
      draggable
      onDragStart={onDragStart}
      onClick={onOpen}
      className="w-full space-y-2 rounded-lg border bg-card p-3 text-start shadow-xs transition hover:border-primary/40 hover:shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold" dir="ltr">
          {c.pubId}
        </span>
        <ScoreBadge score={c.score} />
      </div>
      <p className="truncate text-sm text-muted-foreground">{c.survey}</p>
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {c.auto && (
          <Badge variant="secondary" className="h-5 gap-1 px-1.5">
            <Bot className="size-3" />
            {t("complaints.auto")}
          </Badge>
        )}
        <span className="inline-flex items-center gap-1">
          <UserRound className="size-3" />
          {c.assignee?.name ?? t("complaints.unassigned")}
        </span>
        {c.comments > 0 && (
          <span className="inline-flex items-center gap-1">
            <MessageSquare className="size-3" />
            {c.comments}
          </span>
        )}
        <span className="ms-auto">{formatDateTime(c.createdAt, tz, lang)}</span>
      </div>
    </button>
  );
}

export function ComplaintsPage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const [surveyId, setSurveyId] = useState<string>("all");
  const { data, isLoading } = useQuery(complaintsQuery(surveyId === "all" ? undefined : surveyId));
  const { data: surveys } = useQuery(surveysQuery);
  const move = useMoveComplaint();
  const search = useSearch({ strict: false }) as { open?: string };
  const [openId, setOpenId] = useState<string | null>(search.open ?? null);
  const [dragging, setDragging] = useState<ComplaintCard | null>(null);
  const [over, setOver] = useState<ComplaintStatus | null>(null);
  const [mobileCol, setMobileCol] = useState<ComplaintStatus>("open");
  const errorText = useErrorText();
  const moveErr = errorText(move.error);

  const byStatus = (s: ComplaintStatus) => (data?.complaints ?? []).filter((c) => c.status === s);
  const total = data?.complaints.length ?? 0;
  const done = (data?.complaints ?? []).filter((c) => c.status === "resolved" || c.status === "closed").length;

  const column = (s: ComplaintStatus) => {
    const items = byStatus(s);
    const allowed = dragging ? canMoveComplaint(dragging.status, s) : false;
    return (
      <div
        key={s}
        onDragOver={(e) => {
          if (allowed) {
            e.preventDefault();
            setOver(s);
          }
        }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => {
          e.preventDefault();
          if (dragging && allowed) move.mutate({ id: dragging.id, to: s });
          setDragging(null);
          setOver(null);
        }}
        className={cn(
          "flex min-h-64 flex-col gap-2 rounded-xl border bg-muted/40 p-2 transition",
          dragging && !allowed && dragging.status !== s && "opacity-50",
          over === s && "border-primary bg-primary/5",
        )}
      >
        <div className="flex items-center gap-2 px-1.5 py-1 text-sm font-semibold">
          <StatusDot status={s} />
          {t(`complaints.status.${s}`)}
          <span className="ms-auto rounded-full bg-background px-2 text-xs tabular-nums text-muted-foreground">{items.length}</span>
        </div>
        {items.map((c) => (
          <CardItem
            key={c.id}
            c={c}
            tz={tz}
            lang={i18n.language}
            onOpen={() => setOpenId(c.id)}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              setDragging(c);
            }}
          />
        ))}
        {items.length === 0 && <p className="px-2 py-6 text-center text-xs text-muted-foreground">{t("complaints.emptyColumn")}</p>}
      </div>
    );
  };

  return (
    <Page>
      <PageHeader title={t("nav.complaints")} description={t("complaints.subtitle")} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Select value={surveyId} onValueChange={setSurveyId}>
          <SelectTrigger className="h-9 w-60 max-w-full" aria-label={t("complaints.survey")}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("complaints.allSurveys")}</SelectItem>
            {surveys?.surveys.map((s) => (
              <SelectItem key={s.id} value={s.id}>
                {s.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {total > 0 && (
          <div className="flex min-w-48 flex-1 items-center gap-3 text-sm text-muted-foreground">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-success" style={{ width: `${(done / total) * 100}%` }} />
            </div>
            <span className="tabular-nums">{t("complaints.progress", { done, total })}</span>
          </div>
        )}
      </div>
      {moveErr && (
        <div className="mb-4">
          <FormError text={moveErr.message} />
        </div>
      )}

      {isLoading ? (
        <Skeleton className="h-80 w-full rounded-xl" />
      ) : total === 0 ? (
        <Card className="items-center gap-2 py-14 text-center shadow-none">
          <p className="font-semibold">{t("complaints.empty")}</p>
          <p className="max-w-md text-sm text-muted-foreground">{t("complaints.emptyHint")}</p>
        </Card>
      ) : (
        <>
          <div className="hidden gap-3 md:grid md:grid-cols-4">{COMPLAINT_STATUSES.map(column)}</div>
          {/* Phones: one column at a time; status changes from the complaint itself. */}
          <Tabs value={mobileCol} onValueChange={(v) => setMobileCol(v as ComplaintStatus)} className="md:hidden">
            <div className="-mx-4 overflow-x-auto px-4">
              <TabsList>
                {COMPLAINT_STATUSES.map((s) => (
                  <TabsTrigger key={s} value={s} className="gap-1.5 px-3">
                    <StatusDot status={s} />
                    {t(`complaints.status.${s}`)}
                    <span className="text-xs text-muted-foreground tabular-nums">{byStatus(s).length}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </div>
            {COMPLAINT_STATUSES.map((s) => (
              <TabsContent key={s} value={s}>
                {column(s)}
              </TabsContent>
            ))}
          </Tabs>
        </>
      )}

      <ComplaintSheet id={openId} onClose={() => setOpenId(null)} />
    </Page>
  );
}

export function ComplaintSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const side = i18n.language === "ar" ? "left" : "right";
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side={side} className="w-full gap-0 overflow-y-auto sm:max-w-xl">
        {id ? <ComplaintBody id={id} /> : <SheetHeader><SheetTitle>{t("nav.complaints")}</SheetTitle></SheetHeader>}
      </SheetContent>
    </Sheet>
  );
}

function ComplaintBody({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const lang = i18n.language === "en" ? "en" : "ar";
  const { data, isLoading } = useQuery(complaintQuery(id));
  const move = useMoveComplaint();
  const assign = useAssignComplaint(id);
  const comment = useCommentComplaint(id);
  const del = useDeleteComment(id);
  const errorText = useErrorText();
  const [body, setBody] = useState("");
  const [mentions, setMentions] = useState<string[]>([]);
  const err = errorText(move.error ?? assign.error ?? comment.error ?? del.error);

  if (isLoading || !data)
    return (
      <div className="space-y-3 p-4">
        <SheetHeader className="p-0">
          <SheetTitle>{t("nav.complaints")}</SheetTitle>
        </SheetHeader>
        <Skeleton className="h-40" />
      </div>
    );
  const questions = data.content.sections.flatMap((s) => s.questions);
  const others = data.members.filter((m) => m.id !== me?.user.id);
  const eventText = (e: (typeof data.events)[number]) => {
    if (e.type === "opened") return e.user ? t("complaints.events.openedBy") : t("complaints.events.openedAuto");
    if (e.type === "status") return t("complaints.events.status", { to: t(`complaints.status.${e.to}`) });
    if (e.type === "assigned") return e.to ? t("complaints.events.assigned", { name: data.members.find((m) => m.id === e.to)?.name ?? "—" }) : t("complaints.events.unassigned");
    return t("complaints.events.comment");
  };

  return (
    <>
      <SheetHeader className="border-b">
        <SheetTitle className="flex items-center gap-2">
          <StatusDot status={data.status} />
          <span dir="ltr">{data.pubId}</span>
        </SheetTitle>
        <p className="text-sm text-muted-foreground">
          {data.survey} · <span dir="ltr">{data.result.pubId}</span> · <ScoreBadge score={data.result.score} />
        </p>
      </SheetHeader>

      <div className="space-y-6 p-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">{t("complaints.statusLabel")}</p>
            <Select value={data.status} onValueChange={(to) => move.mutate({ id, to: to as ComplaintStatus })}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {COMPLAINT_STATUSES.map((s) => (
                  <SelectItem key={s} value={s} disabled={s !== data.status && !canMoveComplaint(data.status, s)}>
                    <StatusDot status={s} />
                    {t(`complaints.status.${s}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">{t("complaints.assignee")}</p>
            <Select value={data.assignee?.id ?? "none"} onValueChange={(v) => assign.mutate(v === "none" ? null : v)}>
              <SelectTrigger className="h-9 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">{t("complaints.unassigned")}</SelectItem>
                {data.members.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {err && <FormError text={err.message} />}

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("complaints.response")}</h3>
          <ol className="space-y-2">
            {questions.map((q, i) => (
              <li key={q.id} className="rounded-lg border p-2.5">
                <p className="text-xs text-muted-foreground">
                  {i + 1}. {q.text[lang] || q.text.ar}
                </p>
                <p className="mt-0.5 text-sm font-medium whitespace-pre-wrap">{answerText(q, data.result.answers[q.id], lang)}</p>
              </li>
            ))}
          </ol>
        </section>

        <SuggestReply complaintId={id} />

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">{t("complaints.comments")}</h3>
          {data.comments.length === 0 && <p className="text-sm text-muted-foreground">{t("complaints.noComments")}</p>}
          <ul className="space-y-2">
            {data.comments.map((c) => (
              <li key={c.id} className="rounded-lg bg-muted/50 p-3">
                <div className="mb-1 flex items-center gap-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{c.user?.name ?? t("complaints.removedUser")}</span>
                  <span>{formatDateTime(c.createdAt, tz, i18n.language)}</span>
                  {(c.mine || me?.user.role === "owner") && (
                    <Button variant="ghost" size="icon" className="ms-auto size-6" onClick={() => del.mutate(c.id)} aria-label={t("common.delete")}>
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
                <p className="text-sm whitespace-pre-wrap">{c.body}</p>
                {c.mentions.length > 0 && (
                  <p className="mt-1 text-xs text-primary">
                    {c.mentions.map((m) => `@${data.members.find((x) => x.id === m)?.name ?? ""}`).join(" ")}
                  </p>
                )}
              </li>
            ))}
          </ul>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              comment.mutate(
                { body, mentions },
                {
                  onSuccess: () => {
                    setBody("");
                    setMentions([]);
                  },
                },
              );
            }}
          >
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={3} maxLength={4000} placeholder={t("complaints.commentPlaceholder")} />
            <div className="flex flex-wrap items-center gap-2">
              {others.length > 0 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline" size="sm">
                      <AtSign />
                      {mentions.length ? t("complaints.mentioning", { count: mentions.length }) : t("complaints.mention")}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-56 space-y-2">
                    {others.map((m) => (
                      <label key={m.id} className="flex items-center gap-2 text-sm">
                        <Checkbox checked={mentions.includes(m.id)} onCheckedChange={(v) => setMentions(v ? [...mentions, m.id] : mentions.filter((x) => x !== m.id))} />
                        {m.name}
                      </label>
                    ))}
                  </PopoverContent>
                </Popover>
              )}
              <Button type="submit" size="sm" className="ms-auto" disabled={!body.trim() || comment.isPending}>
                {comment.isPending ? <Loader2 className="animate-spin" /> : <Send />}
                {t("complaints.send")}
              </Button>
            </div>
          </form>
        </section>

        <section className="space-y-2">
          <h3 className="text-sm font-semibold">{t("complaints.activity")}</h3>
          <ol className="space-y-2 border-s ps-4">
            {data.events.map((e) => (
              <li key={e.id} className="relative text-sm">
                <span className="absolute -start-[1.3rem] top-1.5 size-2 rounded-full bg-border" />
                <span>{eventText(e)}</span>
                {e.user && <span className="text-muted-foreground"> · {e.user.name}</span>}
                <p className="text-xs text-muted-foreground">{formatDateTime(e.createdAt, tz, i18n.language)}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  );
}
