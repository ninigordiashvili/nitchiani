import type { LocalCartLine } from "./store";
import { clampToStock } from "./stock";

export type CartLineOption = Pick<LocalCartLine, "variantId" | "variantTitle" | "unitPrice" | "image" | "maxQuantity">;

/** Replace an option atomically, without adding a second line or analytics event. */
export function replaceCartLine(lines: LocalCartLine[], oldId: string, option: CartLineOption): LocalCartLine[] {
  const source = lines.find((line) => line.variantId === oldId);
  if (!source || oldId === option.variantId) return lines;
  const target = lines.find((line) => line.variantId === option.variantId);
  if (target && target.productHandle !== source.productHandle) return lines;
  const quantity = source.quantity + (target?.quantity ?? 0);
  if (clampToStock(quantity, option.maxQuantity) !== quantity) return lines;
  const replacement = { ...source, ...option, quantity };
  return target
    ? lines.filter((line) => line.variantId !== oldId).map((line) => line.variantId === option.variantId ? replacement : line)
    : lines.map((line) => line.variantId === oldId ? replacement : line);
}
