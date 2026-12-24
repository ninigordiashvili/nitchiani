import { describe, expect, it } from "vitest";
import type { LocalCartLine } from "./store";
import { replaceCartLine, type CartLineOption } from "./replace-line";

const image = { url: "/a.webp", altText: "black" };
const unitPrice = { amount: "62", currencyCode: "GEL" } as const;
const old: LocalCartLine = { variantId: "black", productHandle: "pretty", productTitle: "Pretty", variantTitle: "Black", image, unitPrice, quantity: 2, maxQuantity: 5 };
const option: CartLineOption = { variantId: "brown", variantTitle: "Brown", unitPrice: { amount: "69", currencyCode: "GEL" }, image: { url: "/b.webp", altText: "brown" }, maxQuantity: 4 };
const other = { ...old, variantId: "other", productHandle: "other" };

describe("replaceCartLine", () => {
  it("keeps the line in place and quantity while replacing price and photo", () => {
    const lines = [old, other];
    expect(replaceCartLine(lines, old.variantId, option)).toEqual([{ ...old, ...option }, other]);
    expect(lines).toEqual([old, other]);
  });
  it("merges with an already-selected option using its fresh price and image", () => {
    const target = { ...old, variantId: "brown", quantity: 1 };
    expect(replaceCartLine([old, other, target], old.variantId, option)).toEqual([other, { ...old, ...option, quantity: 3 }]);
  });
  it("refuses an exhausted or insufficient target without losing any quantity", () => {
    const target = { ...old, variantId: "brown", quantity: 3 };
    const lines = [old, target];
    expect(replaceCartLine(lines, old.variantId, option)).toBe(lines);
    expect(replaceCartLine(lines, old.variantId, { ...option, maxQuantity: 0 })).toBe(lines);
  });
  it("handles a stale line or the unchanged choice without changes", () => {
    const lines = [old];
    expect(replaceCartLine(lines, "missing", option)).toBe(lines);
    expect(replaceCartLine(lines, old.variantId, { ...option, variantId: old.variantId })).toBe(lines);
  });
});
