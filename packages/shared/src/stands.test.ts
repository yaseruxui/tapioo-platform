import { describe, expect, it } from "vitest";
import { isSafeUrl, standBodySchema, toChannel } from "./stands.js";

describe("stands", () => {
  it("accepts only http(s) destinations", () => {
    expect(isSafeUrl("https://g.page/r/abc")).toBe(true);
    expect(isSafeUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeUrl("data:text/html,hi")).toBe(false);
    expect(isSafeUrl("https://user:pw@evil.example.com")).toBe(false);
    expect(isSafeUrl("not a url")).toBe(false);
  });
  it("needs a survey or a valid link", () => {
    expect(standBodySchema.safeParse({ name: "طاولة 1", type: "table_stand", destinationType: "survey" }).success).toBe(false);
    expect(standBodySchema.safeParse({ name: "طاولة 1", type: "table_stand", destinationType: "url", destinationUrl: "ftp://x" }).success).toBe(false);
    expect(standBodySchema.safeParse({ name: "طاولة 1", type: "table_stand", destinationType: "url", destinationUrl: "https://example.com" }).success).toBe(true);
  });
  it("unknown channels count as plain links", () => {
    expect(toChannel("nfc")).toBe("nfc");
    expect(toChannel("<script>")).toBe("link");
    expect(toChannel(undefined)).toBe("link");
  });
});
