import { useQuery } from "@tanstack/react-query";
import { quote, STORE_RULES, type CartItem, type StoreProductId } from "@tapioo/shared";
import { CheckCircle2, Clock, CreditCard, Loader2, Minus, Nfc, Package, Plus, QrCode, ShoppingBag, StickyNote, Trash2, XCircle } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Field, FormError, useErrorText } from "@/components/form";
import { Page, PageHeader } from "@/components/Page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { meQuery } from "@/lib/auth";
import { formatDate, formatMoney } from "@/lib/format";
import { catalogQuery, orderQuery, ordersQuery, usePlaceOrder, type Order } from "@/lib/store";
import { cn } from "@/lib/utils";

const ICON: Record<StoreProductId, typeof Nfc> = { table_stand: QrCode, nfc_card: Nfc, sticker: StickyNote, complaint_stand: QrCode, wall_sign: Package };
const STATUS_TONE: Record<Order["status"], string> = {
  awaiting_payment: "bg-warning/10 text-warning",
  paid: "bg-success/10 text-success",
  failed: "bg-destructive/10 text-destructive",
  shipped: "bg-primary/10 text-primary",
  cancelled: "bg-muted text-muted-foreground",
};

export function StorePage() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: catalog, isLoading } = useQuery(catalogQuery);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customDesign, setCustomDesign] = useState(false);
  const [checkingOut, setCheckingOut] = useState(false);
  const [returned] = useState(() => new URLSearchParams(window.location.search).get("order"));
  const money = (p: number) => formatMoney(p, i18n.language);

  if (me && me.user.role !== "owner")
    return (
      <Page>
        <PageHeader title={t("nav.store")} description={t("store.subtitle")} />
        <Card className="p-8 text-center text-sm text-muted-foreground shadow-none">{t("store.ownerOnly")}</Card>
      </Page>
    );

  // Prices and fees come from the catalog, which the Tapioo team sets in the admin panel.
  const rules = catalog?.rules ?? STORE_RULES;
  const prices = Object.fromEntries((catalog?.products ?? []).map((p) => [p.id, p.price]));
  const q = quote(cart, customDesign, prices, rules);
  const add = (item: CartItem) =>
    setCart((c) => {
      const i = c.findIndex((x) => x.productId === item.productId && x.color === item.color && x.size === item.size);
      if (i < 0) return [...c, item];
      return c.map((x, j) => (j === i ? { ...x, qty: Math.min(STORE_RULES.maxQty, x.qty + item.qty) } : x));
    });
  const setQty = (i: number, qty: number) => setCart((c) => (qty <= 0 ? c.filter((_, j) => j !== i) : c.map((x, j) => (j === i ? { ...x, qty: Math.min(STORE_RULES.maxQty, qty) } : x))));

  return (
    <Page>
      <PageHeader title={t("nav.store")} description={t("store.subtitle")} />
      {returned && <ReturnedOrder id={returned} />}
      {catalog && !catalog.paymentsEnabled && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-warning/30 bg-warning/5 px-4 py-3 text-sm">
          <CreditCard className="mt-0.5 size-4 shrink-0 text-warning" />
          <p>{t("store.paymentsOff")}</p>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {isLoading && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-72 rounded-xl" />)}
          {catalog?.products.map((p) => <ProductCard key={p.id} productId={p.id} price={p.price} sizes={p.sizes} onAdd={add} />)}
        </div>

        <Card id="cart" className="h-fit scroll-mt-20 gap-0 py-0 shadow-none lg:sticky lg:top-20">
          <CardHeader className="border-b py-4">
            <CardTitle className="flex items-center gap-2 text-base">
              <ShoppingBag className="size-4 text-primary" />
              {t("store.cart")}
              {q.pieces > 0 && <Badge variant="secondary">{q.pieces}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 p-4">
            {!cart.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">{t("store.cartEmpty")}</p>
            ) : (
              <>
                <ul className="space-y-3">
                  {cart.map((c, i) => (
                    <li key={`${c.productId}-${c.color}-${c.size}`} className="flex items-center gap-3 text-sm">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{t(`store.products.${c.productId}.name`)}</p>
                        <p className="text-xs text-muted-foreground">
                          {t(`store.colors.${c.color}`)}
                          {q.lines[i]?.size ? ` · ${q.lines[i]!.size}` : ""} · {money(q.lines[i]?.unit ?? 0)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1">
                        <Button variant="outline" size="icon" className="size-7" onClick={() => setQty(i, c.qty - 1)} aria-label={t("store.less")}>
                          {c.qty === 1 ? <Trash2 /> : <Minus />}
                        </Button>
                        <span className="w-7 text-center tabular-nums">{c.qty}</span>
                        <Button variant="outline" size="icon" className="size-7" onClick={() => setQty(i, c.qty + 1)} aria-label={t("store.more")}>
                          <Plus />
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
                <Label className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal">
                  <Checkbox checked={customDesign} onCheckedChange={(v) => setCustomDesign(v === true)} className="mt-0.5" />
                  <span>
                    <span className="block font-medium">{t("store.customDesign")}</span>
                    <span className="text-xs text-muted-foreground">{t("store.customDesignHint", { fee: money(rules.designFee), n: rules.designFreeFrom })}</span>
                  </span>
                </Label>
                <Totals q={q} money={money} pct={rules.bulkPercent} />
                {q.pieces < rules.bulkFrom && <p className="text-xs text-muted-foreground">{t("store.bulkHint", { n: rules.bulkFrom - q.pieces, pct: rules.bulkPercent })}</p>}
                <Button className="w-full" size="lg" onClick={() => setCheckingOut(true)}>
                  {t("store.checkout")}
                </Button>
              </>
            )}
            <p className="text-center text-xs text-muted-foreground">{t("store.guarantee")}</p>
          </CardContent>
        </Card>
      </div>

      {q.pieces > 0 && (
        // On phones the cart sits below the products: keep the total in reach.
        <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex items-center justify-between gap-3 border-t bg-card/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="text-sm">
            <span className="text-muted-foreground">{t("store.pieces", { count: q.pieces })} · </span>
            <span className="font-bold tabular-nums">{money(q.total)}</span>
          </div>
          <Button onClick={() => document.getElementById("cart")?.scrollIntoView({ behavior: "smooth" })}>
            <ShoppingBag />
            {t("store.cart")}
          </Button>
        </div>
      )}
      <OrdersHistory />
      <CheckoutSheet
        open={checkingOut}
        onClose={() => setCheckingOut(false)}
        cart={cart}
        customDesign={customDesign}
        total={q.total}
        onPlaced={() => {
          setCart([]);
          setCustomDesign(false);
        }}
      />
    </Page>
  );
}

function Totals({ q, money, pct }: { q: ReturnType<typeof quote>; money: (p: number) => string; pct: number }) {
  const { t } = useTranslation();
  const row = (label: string, v: number, cls?: string) => (
    <div className={cn("flex justify-between", cls)}>
      <span>{label}</span>
      <span className="tabular-nums">{money(v)}</span>
    </div>
  );
  return (
    <div className="space-y-1.5 border-t pt-3 text-sm">
      {row(t("store.subtotal"), q.subtotal)}
      {q.discount > 0 && row(t("store.discount", { pct }), -q.discount, "text-success")}
      {q.designFee > 0 && row(t("store.designFee"), q.designFee)}
      {row(t("store.shipping"), q.shipping)}
      {row(t("store.total"), q.total, "border-t pt-2 text-base font-bold")}
      <p className="text-xs text-muted-foreground">{t("store.vatIncluded")}</p>
    </div>
  );
}

function ProductCard({ productId, price, sizes, onAdd }: { productId: StoreProductId; price: number; sizes: readonly string[]; onAdd: (i: CartItem) => void }) {
  const { t, i18n } = useTranslation();
  const [color, setColor] = useState<"black" | "white">("black");
  const [size, setSize] = useState<string | null>(sizes[0] ?? null);
  const [added, setAdded] = useState(false);
  const Icon = ICON[productId];
  return (
    <Card className="gap-0 overflow-hidden py-0 shadow-none">
      <div className={cn("flex h-32 items-center justify-center", color === "black" ? "bg-[#0a1220] text-white" : "border-b bg-white text-[#0a1220]")}>
        <Icon className="size-12" strokeWidth={1.5} />
      </div>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <p className="font-semibold">{t(`store.products.${productId}.name`)}</p>
          <p className="text-sm text-muted-foreground">{t(`store.products.${productId}.desc`)}</p>
        </div>
        <p className="text-lg font-bold tabular-nums">{formatMoney(price, i18n.language)}</p>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1" role="radiogroup" aria-label={t("store.color")}>
            {(["black", "white"] as const).map((c) => (
              <button
                key={c}
                type="button"
                role="radio"
                aria-checked={color === c}
                aria-label={t(`store.colors.${c}`)}
                title={t(`store.colors.${c}`)}
                onClick={() => setColor(c)}
                className={cn("size-7 rounded-full border-2 ring-offset-2 ring-offset-card", c === "black" ? "bg-[#0a1220]" : "bg-white", color === c ? "ring-2 ring-primary" : "border-border")}
              />
            ))}
          </div>
          {sizes.length > 0 && (
            <Select value={size ?? undefined} onValueChange={setSize}>
              <SelectTrigger size="sm" className="w-20" aria-label={t("store.size")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {sizes.map((s) => (
                  <SelectItem key={s} value={s}>
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        <Button
          variant={added ? "secondary" : "default"}
          className="mt-auto"
          onClick={() => {
            onAdd({ productId, color, size, qty: 1 });
            setAdded(true);
            setTimeout(() => setAdded(false), 1200);
          }}
        >
          {added ? <CheckCircle2 /> : <Plus />}
          {added ? t("store.added") : t("store.add")}
        </Button>
      </div>
    </Card>
  );
}

function CheckoutSheet({ open, onClose, cart, customDesign, total, onPlaced }: { open: boolean; onClose: () => void; cart: CartItem[]; customDesign: boolean; total: number; onPlaced: () => void }) {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const errorText = useErrorText();
  const place = usePlaceOrder();
  const [f, setF] = useState({ googleUrl: "", name: me?.user.name ?? "", phone: "", city: "", address: "" });
  const [saved, setSaved] = useState<Order | null>(null);
  const err = errorText(place.error);
  const fe = (k: string) => (err?.field === k ? err.message : undefined);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    place.mutate(
      { items: cart, customDesign, googleUrl: f.googleUrl.trim(), shipping: { name: f.name, phone: f.phone, city: f.city, address: f.address } },
      {
        onSuccess: (r) => {
          onPlaced();
          if (r.checkoutUrl) window.location.assign(r.checkoutUrl);
          else setSaved(r.order);
        },
      },
    );
  };
  const close = () => {
    onClose();
    setSaved(null);
    place.reset();
  };

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()}>
      <SheetContent side={i18n.language === "ar" ? "left" : "right"} className="w-full gap-0 sm:max-w-md">
        {saved ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center">
            <CheckCircle2 className="size-12 text-success" />
            <SheetTitle>{t("store.savedTitle", { id: saved.pubId })}</SheetTitle>
            <SheetDescription>{t("store.savedDesc")}</SheetDescription>
            <Button className="mt-2" onClick={close}>
              {t("employees.done")}
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex h-full flex-col" noValidate>
            <SheetHeader className="border-b">
              <SheetTitle>{t("store.checkoutTitle")}</SheetTitle>
              <SheetDescription>{t("store.checkoutDesc")}</SheetDescription>
            </SheetHeader>
            <div className="flex-1 space-y-4 overflow-y-auto p-4">
              <Field id="o-google" dir="ltr" type="url" label={t("store.googleUrl")} hint={t("store.googleUrlHint")} placeholder="https://maps.app.goo.gl/…" value={f.googleUrl} onChange={set("googleUrl")} error={fe("googleUrl")} required />
              <Field id="o-name" label={t("store.ship.name")} value={f.name} onChange={set("name")} error={fe("shipping.name") ?? fe("name")} required />
              <Field id="o-phone" dir="ltr" type="tel" label={t("store.ship.phone")} placeholder="+20 10 0000 0000" value={f.phone} onChange={set("phone")} error={fe("shipping.phone") ?? fe("phone")} required />
              <Field id="o-city" label={t("store.ship.city")} value={f.city} onChange={set("city")} error={fe("shipping.city") ?? fe("city")} required />
              <Field id="o-address" label={t("store.ship.address")} value={f.address} onChange={set("address")} error={fe("shipping.address") ?? fe("address")} required />
            </div>
            <SheetFooter className="border-t">
              {err && !err.field && <FormError text={err.message} />}
              {err?.field && !["googleUrl"].includes(err.field) && !err.field.startsWith("shipping") && <FormError text={err.message} />}
              <Button type="submit" size="lg" disabled={place.isPending || !f.googleUrl || !f.name || !f.phone || !f.city || !f.address}>
                {place.isPending ? <Loader2 className="animate-spin" /> : <CreditCard />}
                {t("store.pay", { total: formatMoney(total, i18n.language) })}
              </Button>
              <p className="text-center text-xs text-muted-foreground">{t("store.paymobNote")}</p>
            </SheetFooter>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** After Paymob sends the customer back: the order's status as the server knows it. */
function ReturnedOrder({ id }: { id: string }) {
  const { t, i18n } = useTranslation();
  const { data: o } = useQuery(orderQuery(id));
  if (!o) return null;
  const Icon = o.status === "paid" ? CheckCircle2 : o.status === "failed" ? XCircle : Clock;
  return (
    <Card className={cn("mb-5 flex-row items-center gap-3 px-4 py-3 shadow-none", STATUS_TONE[o.status])}>
      <Icon className="size-5 shrink-0" />
      <p className="text-sm">{t(`store.returned.${o.status}`, { id: o.pubId, total: formatMoney(o.total, i18n.language) })}</p>
      {o.status === "awaiting_payment" && <Loader2 className="ms-auto size-4 animate-spin" />}
    </Card>
  );
}

function OrdersHistory() {
  const { t, i18n } = useTranslation();
  const { data: me } = useQuery(meQuery);
  const { data: orders } = useQuery(ordersQuery);
  if (!orders?.length) return null;
  return (
    <Card className="mt-8 gap-0 py-0 shadow-none">
      <CardHeader className="border-b py-4">
        <CardTitle className="text-base">{t("store.orders")}</CardTitle>
      </CardHeader>
      <ul className="divide-y">
        {orders.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-sm">
            <span className="font-mono font-medium" dir="ltr">
              {o.pubId}
            </span>
            <span className="text-muted-foreground">{me && formatDate(o.createdAt, me.customer.timezone, i18n.language)}</span>
            <span className="text-muted-foreground">{t("store.pieces", { count: o.items.reduce((a, i) => a + i.qty, 0) })}</span>
            <span className="ms-auto font-semibold tabular-nums">{formatMoney(o.total, i18n.language)}</span>
            <Badge variant="secondary" className={STATUS_TONE[o.status]}>
              {t(`store.status.${o.status}`)}
            </Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}
