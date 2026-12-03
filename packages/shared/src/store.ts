import { z } from "zod";
import { isSafeUrl, type StandType } from "./stands.js";

/**
 * Store catalog. Prices are in Egyptian piastres (1 EGP = 100) so totals are
 * exact integers, which is also what Paymob expects (amount_cents).
 * PLACEHOLDER PRICES until the business sets real ones: one list, one source,
 * so the same product never shows two prices (Mojarib's 79 vs 189 bug).
 */
export const STORE_PRODUCTS = [
  { id: "table_stand", standType: "table_stand", price: 45000, sizes: ["A6", "A5"] },
  { id: "nfc_card", standType: "nfc_card", price: 25000, sizes: [] },
  { id: "sticker", standType: "sticker", price: 15000, sizes: ["A7", "A6"] },
  { id: "complaint_stand", standType: "table_stand", price: 45000, sizes: ["A6", "A5"] },
  { id: "wall_sign", standType: "wall_sign", price: 60000, sizes: ["A5"] },
] as const satisfies readonly { id: string; standType: StandType; price: number; sizes: readonly string[] }[];
export type StoreProductId = (typeof STORE_PRODUCTS)[number]["id"];
export const STORE_COLORS = ["black", "white"] as const;

export const STORE_RULES = {
  /** Flat shipping inside Egypt. */
  shipping: 6000,
  /** Custom design fee, waived from `designFreeFrom` pieces. */
  designFee: 15000,
  designFreeFrom: 5,
  /** Percent off the products from `bulkFrom` pieces. */
  bulkPercent: 5,
  bulkFrom: 5,
  maxQty: 200,
} as const;

export const cartItemSchema = z.object({
  productId: z.enum(STORE_PRODUCTS.map((p) => p.id) as [StoreProductId, ...StoreProductId[]], { error: "منتج غير موجود" }),
  color: z.enum(STORE_COLORS).default("black"),
  size: z.string().max(4).nullable().default(null),
  qty: z.number().int().min(1, { error: "الكمية لا تقل عن 1" }).max(STORE_RULES.maxQty, { error: "الكمية كبيرة جدًا" }),
});
export type CartItem = z.infer<typeof cartItemSchema>;

export const checkoutSchema = z.object({
  items: z.array(cartItemSchema).min(1, { error: "السلة فارغة" }).max(20),
  customDesign: z.boolean().default(false),
  /** Required: every stand is programmed to the shop's Google page. */
  googleUrl: z
    .string()
    .trim()
    .refine((v) => isSafeUrl(v) && /^(?:[a-z0-9-]+\.)*google\.(?:com(?:\.[a-z]{2})?|[a-z]{2})$|^g\.page$|^maps\.app\.goo\.gl$|^goo\.gl$/i.test(new URL(v).hostname), { error: "اكتب رابط محلك على جوجل ماب" }),
  shipping: z.object({
    name: z.string().trim().min(2, { error: "اكتب اسم المستلم" }).max(80),
    phone: z.string().trim().regex(/^\+?[0-9 ]{8,16}$/, { error: "رقم الجوال غير صحيح" }),
    city: z.string().trim().min(2, { error: "اكتب المدينة" }).max(60),
    address: z.string().trim().min(5, { error: "اكتب العنوان بالتفصيل" }).max(300),
  }),
});
export type Checkout = z.infer<typeof checkoutSchema>;

/** Prices the Tapioo team set from the admin panel, in piastres; missing = the default above. */
export type StorePrices = Partial<Record<StoreProductId, number>>;

export const storeProductUpdateSchema = z.object({
  price: z.number().int({ error: "السعر بالقروش، رقم صحيح" }).min(100, { error: "أقل سعر 1 ج.م." }).max(10_000_000),
  active: z.boolean(),
});

export interface Quote {
  lines: { productId: StoreProductId; color: string; size: string | null; qty: number; unit: number; total: number }[];
  pieces: number;
  subtotal: number;
  discount: number;
  designFee: number;
  shipping: number;
  total: number;
}

/** The one place prices are computed: the server charges exactly this, the cart shows exactly this. */
export type StoreRules = { shipping: number; designFee: number; designFreeFrom: number; bulkPercent: number; bulkFrom: number; maxQty: number };

export function quote(items: readonly CartItem[], customDesign: boolean, prices: StorePrices = {}, rules: StoreRules = STORE_RULES): Quote {
  const lines = items.map((i) => {
    const p = STORE_PRODUCTS.find((x) => x.id === i.productId)!;
    const size = (p.sizes as readonly string[]).includes(i.size ?? "") ? i.size : (p.sizes[0] ?? null);
    const unit = prices[i.productId] ?? p.price;
    return { productId: i.productId, color: i.color, size, qty: i.qty, unit, total: unit * i.qty };
  });
  const pieces = lines.reduce((a, l) => a + l.qty, 0);
  const subtotal = lines.reduce((a, l) => a + l.total, 0);
  const discount = pieces >= rules.bulkFrom ? Math.round((subtotal * rules.bulkPercent) / 100) : 0;
  const designFee = customDesign && pieces < rules.designFreeFrom ? rules.designFee : 0;
  const shipping = pieces ? rules.shipping : 0;
  return { lines, pieces, subtotal, discount, designFee, shipping, total: subtotal - discount + designFee + shipping };
}
