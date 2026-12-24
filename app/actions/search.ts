"use server";

import { searchProducts, suggestSearch } from "@/lib/shopify/client";
import type { Locale } from "@/lib/i18n/config";
import type { Product } from "@/lib/shopify/types";

/**
 * Server action invoked by the SearchOverlay. Wraps the Shopify client search getter so the
 * client component never imports the dummy data layer (smaller client bundle, also keeps the
 * future real-Shopify swap a one-line change in lib/shopify/client.ts).
 *
 * When nothing matches it looks for a close spelling and, if that finds products, returns them
 * (`corrected`) so a typo gets results instead of an empty list; otherwise the spelling is still
 * offered as a suggestion.
 */
export async function searchAction(
  query: string,
  locale: Locale,
): Promise<{ products: Product[]; suggestion: string | null; corrected: boolean }> {
  const products = await searchProducts(query, locale, 8);
  if (products.length > 0) return { products, suggestion: null, corrected: false };
  const suggestion = await suggestSearch(query, locale);
  if (!suggestion) return { products: [], suggestion: null, corrected: false };
  // A typo should not cost a second step: show what the corrected wording finds, and say so.
  const fixed = await searchProducts(suggestion, locale, 8);
  return { products: fixed, suggestion, corrected: fixed.length > 0 };
}
