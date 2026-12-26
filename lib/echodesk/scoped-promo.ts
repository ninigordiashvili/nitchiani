import { ARIEL_GROUP_CODE, ARIEL_GROUP_DISCOUNT, hasArielGroupVariant, isArielGroupCode, type ScopedPromoLine } from "@/lib/cart/scoped-promo";
import { lookupProduct } from "./client";

/** Never expose the unscoped merchant coupon to storefront callers. Require a distinct private
 * EchoDesk code in the server environment after the merchant has approved deployment. */
export function privateArielCode(): string | null {
  const code = process.env.ARIEL_GROUP_ECHODESK_CODE?.trim();
  return code && !isArielGroupCode(code) ? code : null;
}
export function isPrivateArielCode(code: string): boolean {
  const secret = privateArielCode();
  return Boolean(secret && secret.toUpperCase() === code.trim().toUpperCase());
}

/** Exact variant membership and live price are checked server-side; stale or missing records
 * fail closed. A fixed discount saves ₾8 on one qualifying pack per order. */
export async function arielPromoEligibility(lines: readonly ScopedPromoLine[]): Promise<"valid" | "ineligible" | "unavailable"> {
  if (!hasArielGroupVariant(lines)) return "ineligible";
  const product = await lookupProduct(33);
  if (!product) return "unavailable";
  if (product === "missing" || product.sku !== "ARIEL_DEEP_WAVE") return "ineligible";
  const skus = new Set(["ARIEL_DEEP_WAVE_1B", "ARIEL_DEEP_WAVE_#6", "ARIEL_DEEP_WAVE_#8"]);
  const qualifying = product.variants?.some((variant) =>
    skus.has(variant.sku ?? "") && variant.is_active !== false && variant.is_in_stock !== false &&
    (variant.quantity == null || variant.quantity > 0) &&
    Number(variant.price ?? product.price) === 64 + ARIEL_GROUP_DISCOUNT &&
    hasArielGroupVariant(lines.filter((line) => line.variantId === `gid://echodesk/Variant/${variant.id}?product=33`)),
  );
  return qualifying ? "valid" : "ineligible";
}
export { ARIEL_GROUP_CODE, ARIEL_GROUP_DISCOUNT, isArielGroupCode };
