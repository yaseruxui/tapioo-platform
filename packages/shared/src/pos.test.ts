import { describe, expect, it } from "vitest";
import { egyptWhatsapp, saleRefFromQuery } from "./pos.js";

describe("sale ref from a link", () => {
  it("keeps valid fields", () => {
    expect(
      saleRefFromQuery(
        new URLSearchParams("order=INV-77&cashier=Ali&amount=1,250.50"),
      ),
    ).toEqual({ order: "INV-77", cashier: "Ali", amount: 1250.5 });
  });
  it("drops unfilled placeholders and junk", () => {
    expect(
      saleRefFromQuery(new URLSearchParams("order={ORDER}&amount=abc")),
    ).toBeNull();
    expect(saleRefFromQuery(new URLSearchParams(""))).toBeNull();
  });
});

describe("egyptWhatsapp", () => {
  it("normalises Egyptian mobiles", () => {
    expect(egyptWhatsapp("010 1234 5678")).toBe("201012345678");
    expect(egyptWhatsapp("+20 115 555 1234")).toBe("201155551234");
    expect(egyptWhatsapp("٠١٢٢٣٤٥٦٧٨٩")).toBe("201223456789");
    expect(egyptWhatsapp("0223456789")).toBeNull();
  });
});
