import { describe, expect, it } from "vitest";
import { formatPrice } from "./money";

describe("formatPrice", () => {
  it("always shows two decimals for GEL amounts, with a period in both languages", () => {
    expect(formatPrice({ amount: "89", currencyCode: "GEL" }, "en")).toBe("₾89.00");
    expect(formatPrice({ amount: "70.00", currencyCode: "GEL" }, "ka")).toBe("₾70.00");
    expect(formatPrice({ amount: "1234", currencyCode: "GEL" }, "ka")).toBe("₾1 234.00");
  });

  it("keeps two decimals for fractional amounts", () => {
    expect(formatPrice({ amount: "89.50", currencyCode: "GEL" }, "en")).toBe("₾89.50");
  });

  it("uses comma thousands + period decimal for English", () => {
    expect(formatPrice({ amount: "1234.50", currencyCode: "GEL" }, "en")).toBe("₾1,234.50");
  });

  it("returns an em-dash for an unparseable amount", () => {
    expect(formatPrice({ amount: "abc", currencyCode: "GEL" }, "en")).toBe("—");
  });

  it("renders USD with a dollar sign when display currency is USD", () => {
    const out = formatPrice({ amount: "89", currencyCode: "GEL" }, "en", "USD");
    expect(out.startsWith("$")).toBe(true);
  });
});
