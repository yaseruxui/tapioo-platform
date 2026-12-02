import { describe, expect, it } from "vitest";
import { checkoutSchema, quote } from "./store.js";

describe("store quote", () => {
  it("adds shipping and charges design under 5 pieces", () => {
    const q = quote([{ productId: "nfc_card", color: "black", size: null, qty: 2 }], true);
    expect(q).toMatchObject({ pieces: 2, subtotal: 50000, discount: 0, designFee: 15000, shipping: 6000, total: 71000 });
  });
  it("gives 5% off and free design from 5 pieces", () => {
    const q = quote([{ productId: "table_stand", color: "white", size: "A5", qty: 3 }, { productId: "sticker", color: "black", size: "A7", qty: 2 }], true);
    expect(q.subtotal).toBe(3 * 45000 + 2 * 15000);
    expect(q.discount).toBe(Math.round(165000 * 0.05));
    expect(q.designFee).toBe(0);
    expect(q.total).toBe(165000 - 8250 + 6000);
  });
  it("falls back to the product's first size", () => {
    expect(quote([{ productId: "sticker", color: "black", size: "A1", qty: 1 }], false).lines[0]!.size).toBe("A7");
  });
  it("requires a Google link", () => {
    const base = { items: [{ productId: "nfc_card", qty: 1 }], shipping: { name: "سارة", phone: "+201001234567", city: "القاهرة", address: "شارع 9، المعادي" } };
    expect(checkoutSchema.safeParse({ ...base, googleUrl: "https://example.com/x" }).success).toBe(false);
    expect(checkoutSchema.safeParse({ ...base, googleUrl: "https://maps.app.goo.gl/abc" }).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...base, googleUrl: "https://www.google.com/maps/place/x" }).success).toBe(true);
    expect(checkoutSchema.safeParse({ ...base, googleUrl: "https://google.com.evil.example/x" }).success).toBe(false);
  });
});
