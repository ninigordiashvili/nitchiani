/** A short-lived, group-only offer: one ₾8 saving per qualifying order, not all cart items. */
export const ARIEL_GROUP_CODE = "ARIEL64";
export const ARIEL_GROUP_DISCOUNT = 8;
// Exact EchoDesk variant IDs, not a client-supplied product handle, shade name or price.
const ARIEL_VARIANTS = new Set([40, 41, 42].map((id) => `gid://echodesk/Variant/${id}?product=33`));
export type ScopedPromoLine = { variantId?: string; quantity: number };

export function isArielGroupCode(code?: string | null): boolean {
  return code?.trim().toUpperCase() === ARIEL_GROUP_CODE;
}
export function hasArielGroupVariant(lines: readonly ScopedPromoLine[]): boolean {
  return lines.some((line) => Number.isInteger(line.quantity) && line.quantity > 0 && ARIEL_VARIANTS.has(line.variantId ?? ""));
}
