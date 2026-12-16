import type { ProductVariant } from "./shopify/types";

/** Keep the current length/other choices when switching color (and vice versa). */
export function variantForOption(
  variants: ProductVariant[],
  selected: ProductVariant,
  name: string,
  value: string,
): ProductVariant | undefined {
  const currentOther = selected.selectedOptions.filter((o) => o.name !== name);
  let best: ProductVariant | undefined;
  let score = -1;
  for (const candidate of variants) {
    if (!candidate.selectedOptions.some((o) => o.name === name && o.value === value)) continue;
    const matches = currentOther.filter((o) =>
      candidate.selectedOptions.some((option) => option.name === o.name && option.value === o.value),
    ).length;
    const rank = matches * 3 + Number(candidate.availableForSale) + Number(candidate.id === selected.id);
    if (rank > score) {
      score = rank;
      best = candidate;
    }
  }
  return best;
}
