import { describe, expect, it } from "vitest";
import type { ProductVariant } from "./shopify/types";
import { variantForOption } from "./variants";

const money = { amount: "68.00", currencyCode: "GEL" };
function variant(id: string, color: string, length: string, availableForSale = true): ProductVariant {
  return {
    id, title: color, availableForSale, price: money,
    selectedOptions: [{ name: "ფერი", value: color }, { name: "სიგრძე", value: length }],
    image: { url: `/${id}.webp`, altText: color, width: 1200, height: 1500 },
  };
}

describe("variantForOption", () => {
  const longBlack = variant("black-long", "შავი", "61");
  const shortBlack = variant("black-short", "შავი", "41");
  const shortBrown = variant("brown-short", "ყავისფერი", "41");
  const longBrown = variant("brown-long", "ყავისფერი", "61");
  const variants = [longBlack, shortBlack, shortBrown, longBrown];
  it("changes shade without accidentally changing length or the associated WebP", () => {
    expect(variantForOption(variants, shortBrown, "ფერი", "შავი")?.image?.url)
      .toBe("/black-short.webp");
    expect(variantForOption(variants, longBrown, "ფერი", "შავი")).toBe(longBlack);
  });
  it("keeps shade when the shopper changes length", () => {
    expect(variantForOption(variants, shortBrown, "სიგრძე", "61")).toBe(longBrown);
  });
  it("does not substitute another length for a sold-out exact choice", () => {
    const exact = variant("black-short-sold-out", "შავი", "41", false);
    expect(variantForOption([longBlack, exact], shortBrown, "ფერი", "შავი")).toBe(exact);
  });
});
