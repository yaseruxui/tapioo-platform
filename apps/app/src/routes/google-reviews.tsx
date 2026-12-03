import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Link2,
  Loader2,
  MapPin,
  MessageSquareReply,
  Pencil,
  RefreshCw,
  Send,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Unplug,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormError, useErrorText } from "@/components/form";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ApiRequestError } from "@/lib/api";
import { meQuery } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import {
  availableLocationsQuery,
  googleReviewsQuery,
  googleStatusQuery,
  useDeleteReply,
  useDraftReply,
  useGoogleConnect,
  useGoogleDisconnect,
  useGoogleSettings,
  useGoogleSync,
  usePublishReply,
  useSaveLocations,
  type GoogleReviewRow,
  type GoogleStatus,
  type ReviewFilter,
} from "@/lib/google";
import { cn } from "@/lib/utils";

const FILTERS: ReviewFilter[] = ["unreplied", "all", "low", "auto"];
const num = (n: number, lang: string, digits = 0) =>
  n.toLocaleString(lang === "ar" ? "ar-EG-u-nu-latn" : "en", {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  });

function Stars({ n, className }: { n: number; className?: string }) {
  const { t } = useTranslation();
  return (
    <span
      className={cn("inline-flex gap-0.5", className)}
      role="img"
      aria-label={t("google.starsLabel", { count: n })}
    >
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={cn(
            "size-4",
            i <= n
              ? "fill-amber-400 text-amber-400"
              : "text-muted-foreground/30",
          )}
        />
      ))}
    </span>
  );
}

/** The ?connected=1 / ?error=… Google sends the owner back with, read once and cleared from the address bar. */
function useReturnNotice() {
  const [notice] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get("connected") ? ("connected" as const) : p.get("error");
  });
  useEffect(() => {
    if (notice) window.history.replaceState(null, "", window.location.pathname);
  }, [notice]);
  return notice;
}

export function GoogleReviewsPage() {
  const { t } = useTranslation();
  const { data: st, isLoading, error } = useQuery(googleStatusQuery);
  const notice = useReturnNotice();
  const sync = useGoogleSync();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const errorText = useErrorText();
  const forbidden = error instanceof ApiRequestError && error.status === 403;
  const ready = st?.connected && st.locations.length > 0;

  return (
    <Page>
      <PageHeader
        title={t("nav.google")}
        description={t("google.subtitle")}
        action={
          st?.connected && (
            <div className="flex gap-2">
              {ready && st.permissions.includes("survey.replies.manage") && (
                <Button
                  variant="outline"
                  onClick={() => sync.mutate()}
                  disabled={sync.isPending}
                >
                  {sync.isPending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <RefreshCw />
                  )}
                  {t("google.sync")}
                </Button>
              )}
              <Button variant="outline" onClick={() => setSettingsOpen(true)}>
                <Settings2 />
                {t("google.settings")}
              </Button>
            </div>
          )
        }
      />

      {notice && (
        <div
          role="status"
          className={cn(
            "mb-5 flex items-start gap-3 rounded-xl border px-4 py-3 text-sm",
            notice === "connected"
              ? "border-success/30 bg-success/5"
              : "border-destructive/30 bg-destructive/5 text-destructive",
          )}
        >
          {notice === "connected" ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
          ) : (
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
          )}
          <p>
            {notice === "connected"
              ? t("google.connectedNotice")
              : t(`google.returnErrors.${notice}`, {
                  defaultValue: t("google.returnErrors.google_error"),
                })}
          </p>
        </div>
      )}
      {st?.lastError && (
        <div
          role="alert"
          className="mb-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>
            {t(`google.syncErrors.${st.lastError}`, {
              defaultValue: t("google.syncErrors.error"),
            })}
          </p>
        </div>
      )}
      {sync.error && <FormError text={errorText(sync.error)!.message} />}

      {isLoading && <Skeleton className="h-64 rounded-xl" />}
      {forbidden && (
        <Explainer
          icon={KeyRound}
          title={t("google.noAccessTitle")}
          text={t("google.noAccessHint")}
        />
      )}
      {st && !st.configured && <NotConfigured />}
      {st?.configured && !st.connected && <Connect owner={st.owner} />}
      {st?.connected &&
        st.locations.length === 0 &&
        (st.owner ? (
          <LocationPicker selected={[]} />
        ) : (
          <Explainer
            icon={MapPin}
            title={t("google.noLocationsTitle")}
            text={t("google.askOwner")}
          />
        ))}
      {ready && <Reviews st={st} />}

      {st?.connected && (
        <SettingsSheet
          open={settingsOpen}
          onOpenChange={setSettingsOpen}
          st={st}
        />
      )}
    </Page>
  );
}

function Explainer({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: typeof KeyRound;
  title: string;
  text: string;
  children?: React.ReactNode;
}) {
  return (
    <Card className="items-center gap-3 px-6 py-14 text-center shadow-none">
      <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="size-7" />
      </div>
      <h2 className="text-lg font-semibold">{title}</h2>
      <p className="max-w-lg text-sm text-muted-foreground">{text}</p>
      {children}
    </Card>
  );
}

function NotConfigured() {
  const { t } = useTranslation();
  const items = t("google.features", { returnObjects: true }) as string[];
  return (
    <Explainer
      icon={Star}
      title={t("google.notConfiguredTitle")}
      text={t("google.notConfiguredHint")}
    >
      <ul className="mt-2 grid max-w-xl gap-2 text-start text-sm sm:grid-cols-2">
        {items.map((f) => (
          <li
            key={f}
            className="flex items-start gap-2 rounded-lg border bg-muted/30 px-3 py-2"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-primary" />
            {f}
          </li>
        ))}
      </ul>
    </Explainer>
  );
}

function Connect({ owner }: { owner: boolean }) {
  const { t } = useTranslation();
  const connect = useGoogleConnect();
  const errorText = useErrorText();
  return (
    <Explainer
      icon={Link2}
      title={t("google.connectTitle")}
      text={owner ? t("google.connectHint") : t("google.askOwner")}
    >
      {owner && (
        <Button
          className="mt-2"
          size="lg"
          disabled={connect.isPending}
          onClick={() =>
            void connect
              .mutateAsync()
              .then((url) => window.location.assign(url))
              .catch(() => undefined)
          }
        >
          {connect.isPending ? <Loader2 className="animate-spin" /> : <Link2 />}
          {t("google.connect")}
        </Button>
      )}
      {connect.error && <FormError text={errorText(connect.error)!.message} />}
    </Explainer>
  );
}

function LocationPicker({
  selected,
  onDone,
}: {
  selected: string[];
  onDone?: () => void;
}) {
  const { t } = useTranslation();
  const { data, isLoading, error } = useQuery(availableLocationsQuery);
  const save = useSaveLocations();
  const errorText = useErrorText();
  const [picked, setPicked] = useState<string[]>(selected);
  const err = errorText(error ?? save.error);

  return (
    <Card className="gap-4 p-5 shadow-none">
      <div className="space-y-1">
        <h2 className="font-semibold">{t("google.pickTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("google.pickHint")}</p>
      </div>
      {isLoading && <Skeleton className="h-24" />}
      {err && <FormError text={err.message} />}
      {data?.length === 0 && (
        <p className="text-sm text-muted-foreground">
          {t("google.noneOnAccount")}
        </p>
      )}
      <div className="grid gap-2">
        {data?.map((l) => (
          <label
            key={l.name}
            className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-primary/5"
          >
            <Checkbox
              checked={picked.includes(l.name)}
              onCheckedChange={(v) =>
                setPicked((p) =>
                  v ? [...p, l.name] : p.filter((x) => x !== l.name),
                )
              }
            />
            <span className="min-w-0">
              <span className="block font-medium">{l.title}</span>
              {l.address && (
                <span className="block text-sm text-muted-foreground">
                  {l.address}
                </span>
              )}
            </span>
          </label>
        ))}
      </div>
      {!!data?.length && (
        <Button
          className="self-start"
          disabled={save.isPending || picked.length === 0}
          onClick={() =>
            void save
              .mutateAsync(picked)
              .then(() => onDone?.())
              .catch(() => undefined)
          }
        >
          {save.isPending && <Loader2 className="animate-spin" />}
          {t("google.saveLocations")}
        </Button>
      )}
    </Card>
  );
}

function Reviews({ st }: { st: GoogleStatus }) {
  const { t, i18n } = useTranslation();
  const [filter, setFilter] = useState<ReviewFilter>(
    st.unreplied ? "unreplied" : "all",
  );
  const [location, setLocation] = useState<string>("");
  const [page, setPage] = useState(1);
  const { data } = useQuery(
    googleReviewsQuery(filter, location || undefined, page),
  );
  const lang = i18n.language;
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-3">
        {[
          {
            label: t("google.statTotal"),
            value: data ? num(data.stats.total, lang) : "–",
          },
          {
            label: t("google.statAverage"),
            value:
              data?.stats.average != null
                ? num(data.stats.average, lang, 1)
                : "–",
          },
          {
            label: t("google.statUnreplied"),
            value: data ? num(data.stats.unreplied, lang) : "–",
          },
        ].map((s) => (
          <Card key={s.label} className="gap-1 p-4 shadow-none">
            <p className="text-xs text-muted-foreground sm:text-sm">
              {s.label}
            </p>
            <p className="text-2xl font-bold tabular-nums">{s.value}</p>
          </Card>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex flex-wrap gap-1 rounded-lg bg-muted p-1"
          role="tablist"
        >
          {FILTERS.map((f) => (
            <button
              key={f}
              role="tab"
              aria-selected={filter === f}
              onClick={() => {
                setFilter(f);
                setPage(1);
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                filter === f
                  ? "bg-background shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t(`google.filters.${f}`)}
            </button>
          ))}
        </div>
        {st.locations.length > 1 && (
          <Select
            value={location || "all"}
            onValueChange={(v) => {
              setLocation(v === "all" ? "" : v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-48" aria-label={t("google.location")}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("google.allLocations")}</SelectItem>
              {st.locations.map((l) => (
                <SelectItem key={l.id} value={l.id}>
                  {l.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {!data && <Skeleton className="h-40 rounded-xl" />}
      {data?.reviews.length === 0 && (
        <Card className="items-center px-6 py-12 text-center text-sm text-muted-foreground shadow-none">
          {t(filter === "unreplied" ? "google.allReplied" : "google.noReviews")}
        </Card>
      )}
      <div className="space-y-3">
        {data?.reviews.map((r) => (
          <ReviewCard
            key={r.id}
            r={r}
            st={st}
            showLocation={st.locations.length > 1}
          />
        ))}
      </div>

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            {t("google.prev")}
          </Button>
          <span className="text-sm text-muted-foreground tabular-nums">
            {t("google.pageOf", {
              page: num(page, lang),
              pages: num(pages, lang),
            })}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            {t("google.next")}
          </Button>
        </div>
      )}
    </div>
  );
}

function ReviewCard({
  r,
  st,
  showLocation,
}: {
  r: GoogleReviewRow;
  st: GoogleStatus;
  showLocation: boolean;
}) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(r.draft ?? "");
  const [confirm, setConfirm] = useState<"publish" | "delete" | null>(null);
  const draft = useDraftReply();
  const publish = usePublishReply();
  const del = useDeleteReply();
  const errorText = useErrorText();
  const canPublish = st.permissions.includes("survey.replies.publish");
  const canDraft = st.permissions.includes("survey.replies.generate");
  const err = errorText(draft.error ?? publish.error ?? del.error);
  const [open, setOpen] = useState(!!r.draft);
  const showEditor = (!r.reply || editing) && (canPublish || canDraft);

  return (
    <Card className="gap-3 p-4 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">
            {(r.reviewer ?? "?").slice(0, 1)}
          </span>
          <div className="min-w-0">
            <p className="truncate font-medium">
              <bdi>{r.reviewer ?? t("google.anonymous")}</bdi>
            </p>
            <p className="text-xs text-muted-foreground">
              {formatDate(r.createdAt, tz, i18n.language)}
              {showLocation && ` · ${r.location}`}
            </p>
          </div>
        </div>
        <Stars n={r.stars} />
      </div>
      {r.comment ? (
        <p dir="auto" className="whitespace-pre-line text-sm leading-relaxed">
          {r.comment}
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">{t("google.noText")}</p>
      )}

      {r.reply && !editing && (
        <div className="rounded-lg border-s-4 border-primary/40 bg-muted/40 p-3">
          <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold">
              <MessageSquareReply className="size-3.5" />
              {t("google.yourReply")}
              {r.autoReplied && (
                <Badge variant="secondary">{t("google.autoBadge")}</Badge>
              )}
            </span>
            {canPublish && (
              <span className="flex gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7"
                  aria-label={t("common.edit")}
                  onClick={() => {
                    setText(r.reply ?? "");
                    setEditing(true);
                  }}
                >
                  <Pencil className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-7 text-destructive"
                  aria-label={t("common.delete")}
                  onClick={() => setConfirm("delete")}
                >
                  <Trash2 className="size-3.5" />
                </Button>
              </span>
            )}
          </div>
          <p dir="auto" className="whitespace-pre-line text-sm">
            {r.reply}
          </p>
        </div>
      )}

      {showEditor && !open && !editing && (
        <div className="flex flex-wrap gap-2">
          {canPublish && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setOpen(true)}
            >
              <MessageSquareReply />
              {t("google.write")}
            </Button>
          )}
          {canDraft && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!st.ai || draft.isPending}
              title={!st.ai ? t("google.aiOff") : undefined}
              onClick={() =>
                void draft
                  .mutateAsync(r.id)
                  .then((d) => {
                    setText(d);
                    setOpen(true);
                  })
                  .catch(() => undefined)
              }
            >
              {draft.isPending ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Sparkles />
              )}
              {t("google.aiDraft")}
            </Button>
          )}
        </div>
      )}
      {showEditor && (open || editing) && (
        <div className="space-y-2">
          <Textarea
            dir="auto"
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={t("google.replyPlaceholder")}
            aria-label={t("google.yourReply")}
          />
          <div className="flex flex-wrap items-center gap-2">
            {canDraft && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!st.ai || draft.isPending}
                title={!st.ai ? t("ai.notEnabled") : undefined}
                onClick={() =>
                  void draft
                    .mutateAsync(r.id)
                    .then(setText)
                    .catch(() => undefined)
                }
              >
                {draft.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Sparkles />
                )}
                {text ? t("ai.again") : t("google.aiDraft")}
              </Button>
            )}
            {canPublish && (
              <Button
                type="button"
                size="sm"
                disabled={!text.trim() || publish.isPending}
                onClick={() => setConfirm("publish")}
              >
                {publish.isPending ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Send />
                )}
                {t("google.publish")}
              </Button>
            )}
            {(editing || !r.reply) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setEditing(false);
                  setOpen(false);
                }}
              >
                {t("common.cancel")}
              </Button>
            )}
          </div>
        </div>
      )}
      {err && <FormError text={err.message} />}

      <AlertDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(
                confirm === "delete"
                  ? "google.deleteTitle"
                  : "google.publishTitle",
              )}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(
                confirm === "delete"
                  ? "google.deleteHint"
                  : "google.publishHint",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className={
                confirm === "delete"
                  ? "bg-destructive text-white hover:bg-destructive/90"
                  : undefined
              }
              onClick={() => {
                if (confirm === "delete") del.mutate(r.id);
                else
                  void publish
                    .mutateAsync({ id: r.id, reply: text.trim() })
                    .then(() => setEditing(false))
                    .catch(() => undefined);
              }}
            >
              {t(confirm === "delete" ? "common.delete" : "google.publish")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}

function SettingsSheet({
  open,
  onOpenChange,
  st,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  st: GoogleStatus;
}) {
  const { t } = useTranslation();
  const save = useGoogleSettings();
  const disconnect = useGoogleDisconnect();
  const errorText = useErrorText();
  const s = st.settings!;
  const [instructions, setInstructions] = useState(s.replyInstructions);
  const [pickLocations, setPickLocations] = useState(false);
  const [confirmOff, setConfirmOff] = useState(false);
  const canPrompt = st.permissions.includes("survey.replies.editPrompt");
  const canAuto = st.permissions.includes("survey.replies.autoReplySettings");
  useEffect(
    () => setInstructions(s.replyInstructions),
    [s.replyInstructions, open],
  );
  const err = errorText(save.error ?? disconnect.error);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{t("google.settings")}</SheetTitle>
          <SheetDescription>{t("google.settingsHint")}</SheetDescription>
        </SheetHeader>
        <div className="space-y-6 px-4 pb-6">
          {err && <FormError text={err.message} />}

          <section className="space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">{t("google.locationsTitle")}</h3>
              {st.owner && !pickLocations && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setPickLocations(true)}
                >
                  <Pencil />
                  {t("common.edit")}
                </Button>
              )}
            </div>
            {pickLocations ? (
              <LocationPicker
                selected={st.locations.map((l) => l.name)}
                onDone={() => setPickLocations(false)}
              />
            ) : (
              <ul className="space-y-1 text-sm">
                {st.locations.map((l) => (
                  <li key={l.id} className="flex items-center gap-2">
                    <MapPin className="size-4 text-muted-foreground" />
                    {l.title}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {canPrompt && (
            <section className="space-y-2">
              <Label htmlFor="g-instr" className="font-semibold">
                {t("google.instructions")}
              </Label>
              <p className="text-sm text-muted-foreground">
                {t("google.instructionsHint")}
              </p>
              <Textarea
                id="g-instr"
                dir="auto"
                rows={4}
                maxLength={1500}
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder={t("google.instructionsPlaceholder")}
              />
              <Button
                size="sm"
                disabled={
                  save.isPending || instructions === s.replyInstructions
                }
                onClick={() => save.mutate({ replyInstructions: instructions })}
              >
                {save.isPending && <Loader2 className="animate-spin" />}
                {t("common.save")}
              </Button>
            </section>
          )}

          {canAuto && (
            <section className="space-y-3 rounded-lg border p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <Label htmlFor="g-auto" className="font-semibold">
                    {t("google.autoReply")}
                  </Label>
                  <p className="text-sm text-muted-foreground">
                    {st.ai ? t("google.autoReplyHint") : t("google.aiOff")}
                  </p>
                </div>
                <Switch
                  id="g-auto"
                  checked={s.autoReply}
                  disabled={!st.ai || save.isPending}
                  onCheckedChange={(v) => save.mutate({ autoReply: v })}
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span>{t("google.minStars")}</span>
                <Select
                  value={String(s.autoReplyMinStars)}
                  onValueChange={(v) =>
                    save.mutate({ autoReplyMinStars: Number(v) })
                  }
                >
                  <SelectTrigger
                    className="w-36"
                    aria-label={t("google.minStars")}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {[5, 4, 3, 2, 1].map((n) => (
                      <SelectItem key={n} value={String(n)}>
                        {t("google.starsOrMore", { count: n })}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-xs text-muted-foreground">
                {t("google.autoReplyNote")}
              </p>
            </section>
          )}

          {st.owner && (
            <section className="space-y-2 border-t pt-4">
              <Button
                variant="outline"
                className="text-destructive"
                onClick={() => setConfirmOff(true)}
              >
                <Unplug />
                {t("google.disconnect")}
              </Button>
            </section>
          )}
        </div>

        <AlertDialog open={confirmOff} onOpenChange={setConfirmOff}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("google.disconnectTitle")}</AlertDialogTitle>
              <AlertDialogDescription>
                {t("google.disconnectHint")}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-white hover:bg-destructive/90"
                onClick={() =>
                  void disconnect
                    .mutateAsync()
                    .then(() => onOpenChange(false))
                    .catch(() => undefined)
                }
              >
                {t("google.disconnect")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </SheetContent>
    </Sheet>
  );
}
