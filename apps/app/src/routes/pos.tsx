import { useQuery } from "@tanstack/react-query";
import { egyptWhatsapp } from "@tapioo/shared";
import {
  Check,
  Code2,
  Copy,
  KeyRound,
  Loader2,
  MessageCircle,
  Plus,
  Printer,
  Receipt,
  Trash2,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { meQuery } from "@/lib/auth";
import { formatDateTime } from "@/lib/format";
import {
  posKeysQuery,
  RECEIPT_FIELDS,
  receiptTemplate,
  saleLink,
  useCreatePosKey,
  useDeletePosKey,
  type PosKey,
  type ReceiptField,
} from "@/lib/pos";
import { surveyQuery, surveysQuery } from "@/lib/surveys";

function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  return {
    copied,
    copy: (text: string, id = "x") =>
      void navigator.clipboard
        .writeText(text)
        .then(() => {
          setCopied(id);
          setTimeout(() => setCopied(null), 1500);
        })
        .catch(() => undefined),
  };
}

function CopyField({ value, label }: { value: string; label: string }) {
  const { t } = useTranslation();
  const { copied, copy } = useCopy();
  return (
    <div className="flex gap-2">
      <Input
        readOnly
        dir="ltr"
        value={value}
        aria-label={label}
        className="font-mono text-xs"
        onFocus={(e) => e.currentTarget.select()}
      />
      <Button
        type="button"
        variant="outline"
        onClick={() => copy(value)}
        className="shrink-0"
      >
        {copied ? <Check className="text-success" /> : <Copy />}
        {copied ? t("embed.copied") : t("pos.copy")}
      </Button>
    </div>
  );
}

/** Live surveys the user can see, and the chosen one's share code. */
function useLiveSurvey() {
  const { data, isLoading } = useQuery(surveysQuery);
  const live = useMemo(
    () => (data?.surveys ?? []).filter((s) => s.status === "LAUNCHING"),
    [data],
  );
  const [id, setId] = useState("");
  useEffect(() => {
    if (!id && live[0]) setId(live[0].id);
  }, [id, live]);
  const { data: detail } = useQuery({ ...surveyQuery(id), enabled: !!id });
  return {
    live,
    isLoading,
    id,
    setId,
    code: detail?.id === id ? detail.shareCode : null,
  };
}

function SurveyPicker({
  live,
  id,
  setId,
}: {
  live: { id: string; name: string }[];
  id: string;
  setId: (v: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-1.5">
      <Label>{t("pos.survey")}</Label>
      <Select value={id} onValueChange={setId}>
        <SelectTrigger className="w-full sm:w-80" aria-label={t("pos.survey")}>
          <SelectValue placeholder={t("pos.pickSurvey")} />
        </SelectTrigger>
        <SelectContent>
          {live.map((s) => (
            <SelectItem key={s.id} value={s.id}>
              {s.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function PosPage() {
  const { t } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const sv = useLiveSurvey();
  const owner = me?.user.role === "owner";

  return (
    <Page>
      <PageHeader title={t("nav.pos")} description={t("pos.subtitle")} />
      {sv.isLoading && <Skeleton className="h-64 rounded-xl" />}
      {!sv.isLoading && sv.live.length === 0 && (
        <Card className="items-center gap-3 px-6 py-14 text-center shadow-none">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <Receipt className="size-7" />
          </div>
          <h2 className="text-lg font-semibold">{t("pos.noLiveTitle")}</h2>
          <p className="max-w-md text-sm text-muted-foreground">
            {t("pos.noLiveHint")}
          </p>
        </Card>
      )}
      {sv.live.length > 0 && (
        <Tabs defaultValue="receipt" className="gap-5">
          <TabsList className="h-auto flex-wrap">
            <TabsTrigger value="receipt">
              <Printer />
              {t("pos.tabs.receipt")}
            </TabsTrigger>
            <TabsTrigger value="whatsapp">
              <MessageCircle />
              {t("pos.tabs.whatsapp")}
            </TabsTrigger>
            {owner && (
              <TabsTrigger value="api">
                <Code2 />
                {t("pos.tabs.api")}
              </TabsTrigger>
            )}
          </TabsList>
          <TabsContent value="receipt">
            <ReceiptTab sv={sv} />
          </TabsContent>
          <TabsContent value="whatsapp">
            <WhatsappTab sv={sv} orgName={me?.customer.orgNameAr ?? ""} />
          </TabsContent>
          {owner && (
            <TabsContent value="api">
              <ApiTab live={sv.live} />
            </TabsContent>
          )}
        </Tabs>
      )}
    </Page>
  );
}

type Sv = ReturnType<typeof useLiveSurvey>;

function ReceiptTab({ sv }: { sv: Sv }) {
  const { t } = useTranslation();
  const [fields, setFields] = useState<ReceiptField[]>(["order", "cashier"]);
  const steps = t("pos.receipt.steps", { returnObjects: true }) as string[];
  return (
    <Card className="gap-5 p-5 shadow-none">
      <div className="space-y-1">
        <h2 className="font-semibold">{t("pos.receipt.title")}</h2>
        <p className="text-sm text-muted-foreground">{t("pos.receipt.hint")}</p>
      </div>
      <SurveyPicker live={sv.live} id={sv.id} setId={sv.setId} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">
          {t("pos.receipt.fields")}
        </legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {RECEIPT_FIELDS.map((f) => (
            <label key={f.key} className="flex items-center gap-2 text-sm">
              <Checkbox
                checked={fields.includes(f.key)}
                onCheckedChange={(v) =>
                  setFields((p) =>
                    v ? [...p, f.key] : p.filter((x) => x !== f.key),
                  )
                }
              />
              {t(`pos.sale.${f.key}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {sv.code ? (
        <CopyField
          value={receiptTemplate(sv.code, fields)}
          label={t("pos.receipt.title")}
        />
      ) : (
        <Skeleton className="h-9" />
      )}
      <ol className="list-decimal space-y-1.5 ps-5 text-sm text-muted-foreground">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
        {t("pos.receipt.note")}
      </p>
    </Card>
  );
}

function WhatsappTab({ sv, orgName }: { sv: Sv; orgName: string }) {
  const { t } = useTranslation();
  const [phone, setPhone] = useState("");
  const [order, setOrder] = useState("");
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState(() =>
    t("pos.whatsapp.defaultMessage", { org: orgName }),
  );
  const [touched, setTouched] = useState(false);
  useEffect(() => {
    if (!touched)
      setMessage(t("pos.whatsapp.defaultMessage", { org: orgName }));
  }, [orgName, touched, t]);
  const number = egyptWhatsapp(phone);
  const link = sv.code ? saleLink(sv.code, "whatsapp", { order, amount }) : "";
  const text = message.includes("{link}")
    ? message.replace("{link}", link)
    : `${message}\n${link}`;

  return (
    <Card className="gap-5 p-5 shadow-none">
      <div className="space-y-1">
        <h2 className="font-semibold">{t("pos.whatsapp.title")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("pos.whatsapp.hint")}
        </p>
      </div>
      <SurveyPicker live={sv.live} id={sv.id} setId={sv.setId} />
      <form
        className="grid gap-4 sm:grid-cols-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!number || !link) return;
          window.open(
            `https://wa.me/${number}?text=${encodeURIComponent(text)}`,
            "_blank",
            "noopener",
          );
          setPhone("");
          setOrder("");
          setAmount("");
        }}
      >
        <div className="space-y-1.5">
          <Label htmlFor="pos-phone">{t("pos.whatsapp.phone")}</Label>
          <Input
            id="pos-phone"
            dir="ltr"
            inputMode="tel"
            autoComplete="off"
            placeholder="01X XXXX XXXX"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-invalid={!!phone && !number}
          />
          {!!phone && !number && (
            <p className="text-xs text-destructive">
              {t("pos.whatsapp.badPhone")}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pos-order">
            {t("pos.sale.order")}{" "}
            <span className="text-muted-foreground">
              ({t("common.optional")})
            </span>
          </Label>
          <Input
            id="pos-order"
            dir="ltr"
            maxLength={40}
            value={order}
            onChange={(e) => setOrder(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="pos-amount">
            {t("pos.sale.amount")}{" "}
            <span className="text-muted-foreground">
              ({t("common.optional")})
            </span>
          </Label>
          <Input
            id="pos-amount"
            dir="ltr"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-3">
          <Label htmlFor="pos-msg">{t("pos.whatsapp.message")}</Label>
          <Textarea
            id="pos-msg"
            dir="auto"
            rows={3}
            maxLength={500}
            value={message}
            onChange={(e) => {
              setTouched(true);
              setMessage(e.target.value);
            }}
          />
          <p className="text-xs text-muted-foreground">
            {t("pos.whatsapp.linkHint")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-3">
          <Button
            type="submit"
            disabled={!number || !link}
            className="bg-[#25D366] text-white hover:bg-[#1fb457]"
          >
            <MessageCircle />
            {t("pos.whatsapp.open")}
          </Button>
          <p className="text-xs text-muted-foreground">
            {t("pos.whatsapp.note")}
          </p>
        </div>
      </form>
    </Card>
  );
}

function ApiTab({ live }: { live: { id: string; name: string }[] }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: keys, isLoading } = useQuery(posKeysQuery);
  const [creating, setCreating] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<PosKey | null>(null);
  const del = useDeletePosKey();
  const tz = me?.customer.timezone ?? "Africa/Cairo";
  const example = `curl -X POST ${window.location.origin}/api/pos/invoices \\
  -H "Authorization: Bearer tpk_..." \\
  -H "Content-Type: application/json" \\
  -d '{"order":"INV-1024","cashier":"Ahmed","branch":"Maadi","amount":350}'`;
  const response = `{ "url": "${window.location.origin}/s/xxxx?invoice=…", "order": "INV-1024", "answered": false, "created": true }`;

  return (
    <div className="space-y-5">
      <Card className="gap-4 p-5 shadow-none">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="font-semibold">{t("pos.api.title")}</h2>
            <p className="max-w-2xl text-sm text-muted-foreground">
              {t("pos.api.hint")}
            </p>
          </div>
          <Button onClick={() => setCreating(true)}>
            <Plus />
            {t("pos.api.newKey")}
          </Button>
        </div>
        {isLoading && <Skeleton className="h-16" />}
        {keys?.length === 0 && (
          <p className="rounded-lg border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            {t("pos.api.noKeys")}
          </p>
        )}
        {!!keys?.length && (
          <ul className="divide-y rounded-lg border">
            {keys.map((k) => (
              <li
                key={k.id}
                className="flex flex-wrap items-center gap-3 px-4 py-3"
              >
                <KeyRound className="size-4 text-muted-foreground" />
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{k.name}</p>
                  <p className="text-xs text-muted-foreground">
                    <span dir="ltr" className="font-mono">
                      {k.prefix}…
                    </span>
                    {" · "}
                    {k.survey}
                    {" · "}
                    {k.lastUsedAt
                      ? t("pos.api.lastUsed", {
                          at: formatDateTime(k.lastUsedAt, tz, i18n.language),
                        })
                      : t("pos.api.neverUsed")}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="text-destructive"
                  aria-label={t("common.delete")}
                  onClick={() => setDeleting(k)}
                >
                  <Trash2 />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="gap-3 p-5 shadow-none">
        <h2 className="font-semibold">{t("pos.api.docsTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("pos.api.docsHint")}</p>
        <pre
          dir="ltr"
          className="overflow-x-auto rounded-lg bg-muted p-3 text-start text-xs leading-relaxed"
        >
          {example}
        </pre>
        <p className="text-sm text-muted-foreground">{t("pos.api.response")}</p>
        <pre
          dir="ltr"
          className="overflow-x-auto rounded-lg bg-muted p-3 text-start text-xs"
        >
          {response}
        </pre>
        <ul className="list-disc space-y-1 ps-5 text-sm text-muted-foreground">
          {(t("pos.api.rules", { returnObjects: true }) as string[]).map(
            (r) => (
              <li key={r}>{r}</li>
            ),
          )}
        </ul>
      </Card>

      <NewKeyDialog
        open={creating}
        onOpenChange={setCreating}
        live={live}
        onCreated={(key) => {
          setCreating(false);
          setRevealed(key);
        }}
      />
      <Dialog open={!!revealed} onOpenChange={(o) => !o && setRevealed(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("pos.api.keyReady")}</DialogTitle>
            <DialogDescription>{t("pos.api.keyOnce")}</DialogDescription>
          </DialogHeader>
          {revealed && (
            <CopyField value={revealed} label={t("pos.api.keyReady")} />
          )}
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("pos.api.deleteTitle", { name: deleting?.name })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("pos.api.deleteHint")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90"
              onClick={() => deleting && del.mutate(deleting.id)}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function NewKeyDialog({
  open,
  onOpenChange,
  live,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  live: { id: string; name: string }[];
  onCreated: (key: string) => void;
}) {
  const { t } = useTranslation();
  const create = useCreatePosKey();
  const errorText = useErrorText();
  const [name, setName] = useState("");
  const [surveyId, setSurveyId] = useState("");
  useEffect(() => {
    if (open) {
      setName("");
      setSurveyId(live[0]?.id ?? "");
      create.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const err = errorText(create.error);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("pos.api.newKey")}</DialogTitle>
          <DialogDescription>{t("pos.api.newKeyHint")}</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void create
              .mutateAsync({ name, surveyId })
              .then((r) => onCreated(r.key))
              .catch(() => undefined);
          }}
        >
          {err && <FormError text={err.message} />}
          <div className="space-y-1.5">
            <Label htmlFor="key-name">{t("pos.api.keyName")}</Label>
            <Input
              id="key-name"
              required
              maxLength={60}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t("pos.api.keyNamePlaceholder")}
            />
          </div>
          <SurveyPicker live={live} id={surveyId} setId={setSurveyId} />
          <Button
            type="submit"
            disabled={!name.trim() || !surveyId || create.isPending}
            className="w-full"
          >
            {create.isPending && <Loader2 className="animate-spin" />}
            {t("pos.api.create")}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
