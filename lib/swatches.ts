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
  if (parts.length > 2 && /^T\d+$/i.test(parts.at(-2)!) && /^\d+\w*$/.test(parts.at(-1)!)) return parts.slice(-2).join("/");
  const tail = parts.length > 1 ? parts[parts.length - 1] : "";
  return tail || null;
}

/** Categories sold in satin, where a shade is a fabric colour rather than a hair colour. */
const SATIN_TYPES = new Set(["durags", "bonnets"]);

export function isSatinType(productTypeHandle: string | undefined): boolean {
  return SATIN_TYPES.has(productTypeHandle ?? "");
}

const SATIN_BASES: Array<[RegExp, string]> = [
  [/^(შავი|natural black|black)$/i, "#151515"],
  [/^(მუქი წითელი.*|dark red.*|burgundy|ბორდო)$/i, "#6e1328"],
  [/^(წითელი|red)$/i, "#c2171d"],
  [/^(ელექტრიკი ლურჯი|electric blue)$/i, "#1f5bf0"],
  [/^(მუქი ლურჯი|dark blue|navy)$/i, "#14246b"],
  [/^(ლურჯი|blue)$/i, "#1f5bf0"],
  [/^(ყავისფერი|brown)$/i, "#5a3320"],
  [/^(ვარდისფერი|pink)$/i, "#f08fb0"],
  [/^(იასამნისფერი|იისფერი|purple)$/i, "#5b2a97"],
  [/^(ოქროსფერი|gold)$/i, "#c9a15a"],
  [/^(თეთრი|white)$/i, "#f3f1ee"],
  [/^(ნაცრისფერი|grey|gray)$/i, "#8c8c8f"],
  [/^(მწვანე|green)$/i, "#0e7a4f"],
];

/**
 * A flat fabric colour with a satin sheen — the cloth itself, not a crop of the product photo
 * (which on a durag or bonnet is a hairline or a model's face). Null for an unlisted name, so
 * the picker falls back to the photo rather than guess a colour.
 */
export function satinSwatch(name: string): string | null {
  const base = SATIN_BASES.find(([re]) => re.test(name.trim()))?.[1];
  if (!base) return null;
  return `linear-gradient(135deg, color-mix(in srgb, ${base} 55%, white) 0%, ${base} 38%, color-mix(in srgb, ${base} 70%, black) 72%, color-mix(in srgb, ${base} 88%, white) 100%)`;
}
