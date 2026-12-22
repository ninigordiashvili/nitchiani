import { describe, expect, it } from "vitest";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { popularCards } from "./popular";

const img = { url: "https://x/y.jpg", altText: "", width: 1, height: 1 };
const money = (a: string) => ({ amount: a, currencyCode: "GEL" });
const variant = (id: number, sku: string, color: string, own = true): ProductVariant =>
  ({
    id: `gid://echodesk/Variant/${id}?product=1`,
    sku,
    title: color,
    availableForSale: true,
    price: money("72.00"),
    selectedOptions: [{ name: "ფერი", value: color }],
    ...(own ? { image: { ...img, url: `https://x/${id}.jpg` } } : {}),
  }) as ProductVariant;
const product = (handle: string, sku: string, variants: ProductVariant[]): Product =>
  ({
    handle,
    sku,
    title: "არიელი - ხვეული სინთეტიკური თმა",
    featuredImage: img,
    priceRange: { min: money("72.00") },
    variants,
  }) as unknown as Product;

const spec = [{ handle: "ariel", codes: ["#6", "1B", "NOPE"] }];

describe("popularCards", () => {
  it("expands a listed product into its shades, in the listed order", () => {
    const ariel = product("ariel", "ARIEL", [
      variant(1, "ARIEL_1B", "შავი"),
      variant(2, "ARIEL_#6", "ღია ყავისფერი"),
      variant(3, "ARIEL_613#", "თეთრი"),
    ]);
    const cards = popularCards([ariel], spec);
    expect(cards.map((c) => c.title)).toEqual(["არიელი · ღია ყავისფერი", "არიელი · შავი"]);
    expect(cards.map((c) => c.variantParam)).toEqual(["2", "1"]);
    expect(cards[0].image.url).toBe("https://x/2.jpg");
    expect(new Set(cards.map((c) => c.key)).size).toBe(2);
  });

  it("keeps other products as they are, and the position of the listed one", () => {
    const other = product("other", "OTHER", []);
    const ariel = product("ariel", "ARIEL", [variant(1, "ARIEL_1B", "შავი")]);
    const cards = popularCards([other, ariel], spec);
    expect(cards.map((c) => c.handle)).toEqual(["other", "ariel"]);
    expect(cards[0].variantParam).toBeUndefined();
  });

  it("falls back to the plain card when none of the shades exist", () => {
    const ariel = product("ariel", "ARIEL", [variant(3, "ARIEL_613#", "თეთრი")]);
    expect(popularCards([ariel], spec)).toHaveLength(1);
    expect(popularCards([ariel], spec)[0].variantParam).toBeUndefined();
  });

  it("uses the product photo when a shade has none", () => {
    const ariel = product("ariel", "ARIEL", [variant(1, "ARIEL_1B", "შავი", false)]);
    expect(popularCards([ariel], spec)[0].image.url).toBe("https://x/y.jpg");
  });
});
