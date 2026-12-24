/**
 * A flat CSS colour for a shade, read from its name — for the filter's swatches.
 *
 * The catalogue gives shades as names ("ომბრე ქერა", "ცისფერი&შავი"), never as colour values,
 * and the photos EchoDesk holds show a whole product, not a colour. This turns the name into
 * a plain colour: one word is a flat fill, "A&B" or "A-B" is a hard split between the two,
 * "ombré" is a gradient. A name it can't read gets a neutral fill, not a wrong guess.
 */
const WORDS: Array<[RegExp, string]> = [
  [/მუქი ლურჯ/, "#1c3a7a"],
  [/ლურჯ/, "#2f6fd0"],
  [/ცისფერ/, "#6fb8e8"],
  [/მწვანე/, "#2e8b57"],
  [/იასამნის/, "#8a5bb5"],
  [/ვარდისფერ/, "#ee8fab"],
  [/სტაფილო/, "#f07a22"],
  [/მუქი წითელ|ბორდო/, "#5a0f24"],
  [/წითელ|წითურ/, "#c0281d"],
  [/მუქი ყავისფერ/, "#3b2314"],
  [/ღია ყავისფერ/, "#8a5a36"],
  [/ყავისფერ/, "#5c3a21"],
  [/კარამელ/, "#c68e4e"],
  [/ქერა/, "#d9b36b"],
  [/თეთრ/, "#ffffff"],
  [/ნაცრის/, "#9a9a9a"],
  [/შავ/, "#111111"],
];

/** Brighter versions for the "electric" shades, which are neon, not natural. */
const ELECTRIC: Array<[RegExp, string]> = [
  [/ლურჯ/, "#1f4fff"],
  [/მწვანე/, "#19c25a"],
  [/შავ/, "#111111"],
];

const NEUTRAL = "#d8c9b0";

function single(part: string, electric: boolean): string | null {
  const p = part.trim();
  if (electric) {
    const hit = ELECTRIC.find(([re]) => re.test(p));
    if (hit) return hit[1];
  }
  return WORDS.find(([re]) => re.test(p))?.[1] ?? null;
}

export function shadeColor(name: string): string {
  const base = name.replace(/\s*·.*$/, "").trim();

  if (/ომბრე/.test(base)) {
    const inside = /\(([^)]*)\)/.exec(base)?.[1] ?? base.replace(/ომბრე/, "");
    const parts = inside.split(/[-&]/).map((x) => single(x, false)).filter(Boolean) as string[];
    // "Ombré blonde": dark roots into blonde ends. With named ends ("black-caramel"), those.
    const from = parts.length > 1 ? parts[0] : "#4a3020";
    const to = parts.length > 1 ? parts[1] : (parts[0] ?? "#d9b36b");
    return `linear-gradient(135deg, ${from} 0%, ${from} 40%, ${to} 60%, ${to} 100%)`;
  }

  const electric = /^ელექტრიკი/.test(base);
  const parts = base.replace(/^ელექტრიკი\s*/, "").split(/[&]|(?<=\S)-(?=\S)/);
  const colors = parts.map((x) => single(x, electric));
  if (colors.some((c) => c === null)) return NEUTRAL;
  const c = colors as string[];
  if (c.length === 1) return c[0];
  return `linear-gradient(135deg, ${c[0]} 0%, ${c[0]} 50%, ${c[1]} 50%, ${c[1]} 100%)`;
}
