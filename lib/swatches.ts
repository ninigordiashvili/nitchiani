/**
 * Fallback colours for the shade picker, used when a shade has no photo of its own. EchoDesk sends the shade as a name, not a colour value, so the
 * swatch is looked up from the name in either language. A name that isn't listed has no entry
 * and the picker keeps showing it as a text chip rather than guessing a colour.
 */
const SWATCHES: Array<[RegExp, string]> = [
  [/^(შავი|black|natural black)$/i, "#111111"],
  [/^(მუქი ყავისფერი|dark brown)$/i, "#3b2314"],
  [/^(ღია ყავისფერი|light brown)$/i, "#8a5a36"],
  [/^(ომბრე ქერა|ombr[eé] blonde)$/i, "linear-gradient(135deg,#4a3020 0%,#4a3020 40%,#d9b36b 60%,#d9b36b 100%)"],
  [/^(ქერა|blonde)$/i, "#d9b36b"],
  [/^(წითური|red|auburn)$/i, "#a8321f"],
  [/^(თეთრი|white)$/i, "#ffffff"],
  [/^(ყავისფერი|brown)$/i, "#5c3a21"],
  [/^(ბორდო|burgundy)$/i, "#5a0f24"],
  [/^(ნაცრისფერი|grey|gray)$/i, "#9a9a9a"],
];

export function swatchFor(name: string): string | null {
  const n = name.trim();
  return SWATCHES.find(([re]) => re.test(n))?.[1] ?? null;
}

/** "MANASI_HAIR_1B" → "1B": the shade code is whatever follows the last underscore. */
export function shadeCode(sku?: string): string | null {
  if (!sku) return null;
  const parts = sku.trim().split("_");
  // A length suffix ("…_1B_SHORT") sits after the shade code, not in place of it.
  while (parts.length > 2 && /^(short|long|medium|mini)$/i.test(parts[parts.length - 1])) parts.pop();
  const tail = parts.length > 1 ? parts[parts.length - 1] : "";
  return tail || null;
}
