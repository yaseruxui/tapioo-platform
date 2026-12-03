import { z } from "zod";

/**
 * A response's link to a sale: invoice number, cashier, branch and amount (EGP).
 * From a receipt link these come from the URL and aren't verified; from the POS API they are.
 */
export const saleRefSchema = z.object({
  order: z.string().trim().min(1).max(40).optional(),
  cashier: z.string().trim().min(1).max(60).optional(),
  branch: z.string().trim().min(1).max(60).optional(),
  amount: z.number().min(0).max(100_000_000).optional(),
});
export type SaleRef = z.infer<typeof saleRefSchema> & { verified?: boolean };

/** Reads sale details from a survey link's query string, dropping anything malformed. */
export function saleRefFromQuery(q: URLSearchParams): SaleRef | null {
  const pick = (k: string, max: number) => {
    const v = q.get(k)?.trim();
    // A template placeholder the POS didn't fill ("{ORDER}") is not an order number.
    return v && v.length <= max && !/[{}<>]/.test(v) ? v : undefined;
  };
  const amountRaw = q.get("amount")?.replace(/,/g, "").trim();
  const amount =
    amountRaw && /^\d+(\.\d{1,2})?$/.test(amountRaw)
      ? Number(amountRaw)
      : undefined;
  const ref = saleRefSchema.safeParse({
    order: pick("order", 40),
    cashier: pick("cashier", 60),
    branch: pick("branch", 60),
    amount,
  });
  if (!ref.success) return null;
  const clean = Object.fromEntries(
    Object.entries(ref.data).filter(([, v]) => v !== undefined),
  );
  return Object.keys(clean).length ? clean : null;
}

/** POST /api/pos/invoices body. */
export const posInvoiceBodySchema = saleRefSchema.extend({
  order: z.string().trim().min(1).max(40),
  /** Survey id (the SUR-… number); defaults to the key's survey. */
  survey: z.string().trim().max(40).optional(),
});

/** Egyptian mobile numbers in any common form → "201XXXXXXXXX", or null. */
export function egyptWhatsapp(phone: string): string | null {
  const d = phone
    .replace(/[\s\-()+]/g, "")
    .replace(/[٠-٩]/g, (x) => String("٠١٢٣٤٥٦٧٨٩".indexOf(x)));
  const m = d.match(/^(?:0020|20|0)?(1[0125]\d{8})$/);
  return m ? `20${m[1]}` : null;
}
