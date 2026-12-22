import { parseEchoDeskGid } from "@/lib/echodesk/adapt";
import type { Product } from "@/lib/shopify/types";

/**
 * One card per shade of a hand-picked product, in this order: the shades of the Ariel curl that
 * the shop wants to put in front of shoppers, rather than one "Ariel" card that hides them.
 * Matched on the SKU's shade code (what follows `ARIEL_DEEP_WAVE_`), so a rename in EchoDesk
 * does not drop one; a shade EchoDesk no longer has is skipped, a new one is not added.
 */
export const FEATURED_SHADES: { handle: string; codes: string[] }[] = [
  {
    handle: "ariel_deep_wave",
    codes: ["1B", "#6", "#8", "SILVER", "BRONZE(17)", "T18_56C", "56C", "TGPINK12", "T1B/RED", "LPURPLE1"],
  },
];

export type PopularCard = {
  /** Unique per card: a product with shade cards appears more than once. */
  key: string;
  handle: string;
  /** Opens the product on this shade (`?variant=`); absent for a plain product card. */
  variantParam?: string;
  title: string;
  image: Product["featuredImage"];
  price: Product["priceRange"]["min"];
  productTypeHandle?: string;
};

/** The text in front of " - " — "არიელი - ხვეული სინთეტიკური თმა" → "არიელი". */
function shortTitle(title: string): string {
  return title.split(" - ")[0].trim() || title;
}

/** The shade after the product's own SKU prefix: "ARIEL_DEEP_WAVE_#6" → "#6". */
function shadeOf(sku: string | undefined, productSku: string | undefined): string | null {
  if (!sku || !productSku) return null;
  const prefix = `${productSku}_`;
  return sku.startsWith(prefix) ? sku.slice(prefix.length) : null;
}

/**
 * The cards for the "popular" rail: `products` in order, except that a product listed in
 * `FEATURED_SHADES` is replaced by one card per listed shade, each with that shade's own
 * photo and price.
 */
export function popularCards(
  products: Product[],
  featured: { handle: string; codes: string[] }[] = FEATURED_SHADES,
): PopularCard[] {
  const cards: PopularCard[] = [];
  for (const p of products) {
    const spec = featured.find((f) => f.handle === p.handle);
    const shades = spec
      ? spec.codes.flatMap((code) => {
          const v = p.variants.find((x) => shadeOf(x.sku, p.sku) === code);
          return v ? [v] : [];
        })
      : [];
    if (shades.length === 0) {
      cards.push({
        key: p.handle,
        handle: p.handle,
        title: p.title,
        image: p.featuredImage,
        price: p.priceRange.min,
        productTypeHandle: p.productTypeHandle,
      });
      continue;
    }
    for (const v of shades) {
      const color = v.selectedOptions[0]?.value;
      cards.push({
        key: `${p.handle}:${v.id}`,
        handle: p.handle,
        variantParam: String(parseEchoDeskGid(v.id)?.id ?? "") || undefined,
        title: color ? `${shortTitle(p.title)} · ${color}` : p.title,
        image: v.image ?? p.featuredImage,
        price: v.price,
        productTypeHandle: p.productTypeHandle,
      });
    }
  }
  return cards;
}
