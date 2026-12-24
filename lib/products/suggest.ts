import type { Product } from "../shopify/types";

/**
 * "Did you mean…": the nearest real word for each word of a search that found nothing.
 *
 * The words come from the catalogue itself (titles, search text, shade names), so a
 * suggestion is always something the shop actually has. A word is replaced only when it is
 * a close miss — one slip in a short word, two in a longer one — and a word that already
 * exists is left alone. Returns null when nothing sensible can be offered.
 */
function distance(a: string, b: string): number {
  // Optimal string alignment: a swap of two neighbouring letters ("ბონეთი" for "ბონეტი") is
  // one slip, not two, since swapped letters are the commonest way to mistype a word.
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/**
 * The standard Georgian keyboard laid over the Latin one. Someone whose keyboard is still on
 * English types "bonetebi" and means "ბონეტები"; the letters are right, the layout is not.
 */
const LATIN_TO_GEORGIAN: Record<string, string> = {
  q: "ქ", w: "წ", e: "ე", r: "რ", t: "ტ", y: "ყ", u: "უ", i: "ი", o: "ო", p: "პ",
  a: "ა", s: "ს", d: "დ", f: "ფ", g: "გ", h: "ჰ", j: "ჯ", k: "კ", l: "ლ",
  z: "ზ", x: "ხ", c: "ც", v: "ვ", b: "ბ", n: "ნ", m: "მ",
  W: "ჭ", R: "ღ", T: "თ", S: "შ", J: "ჟ", Z: "ძ", C: "ჩ",
};
const onGeorgianKeys = (text: string) => [...text].map((ch) => LATIN_TO_GEORGIAN[ch] ?? ch).join("");

const words = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3);

export function suggestQuery(products: Product[], query: string): string | null {
  // What the shop calls things on screen (titles, shades) is preferred; the indexed search
  // text also holds bare stems ("ბონეტ") that are fine to match but wrong to suggest.
  const shown = new Map<string, number>();
  const indexed = new Map<string, number>();
  for (const p of products) {
    const visible = [p.title, ...(p.variants ?? []).flatMap((v) => v.selectedOptions.map((o) => o.value))].join(" ");
    for (const w of words(visible)) shown.set(w, (shown.get(w) ?? 0) + 1);
    for (const w of words(p.searchText ?? "")) indexed.set(w, (indexed.get(w) ?? 0) + 1);
  }
  const vocabulary = new Map([...indexed, ...shown]);

  const known = (w: string) => vocabulary.has(w) || [...vocabulary.keys()].some((v) => v.startsWith(w));

  const typed = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  let changed = false;
  const fixed = typed.map((word) => {
    // Known already — including as the start of a longer word, which search accepts.
    if (word.length < 3 || known(word)) return word;
    const limit = word.length <= 4 ? 1 : word.length <= 7 ? 2 : 3;
    const nearest = (pool: Map<string, number>) => {
      let best: { w: string; d: number; n: number } | null = null;
      for (const [w, n] of pool) {
        if (Math.abs(w.length - word.length) > limit) continue;
        const d = distance(word, w);
        if (d > limit) continue;
        if (!best || d < best.d || (d === best.d && n > best.n)) best = { w, d, n };
      }
      return best;
    };
    const best = nearest(shown) ?? nearest(indexed);
    if (!best) return word;
    changed = true;
    return best.w;
  });
  if (changed) return fixed.join(" ");

  // Nothing near in spelling: a query typed in Latin letters that reads as real Georgian words
  // when the keyboard layout is swapped. Shift-letters (ჭ, ღ, თ, შ, ჟ, ძ, ჩ) are read as typed,
  // so capitals matter here. Inflected endings are fine ("ბონეტები" starts from the stem "ბონეტ").
  if (/^[A-Za-z\s]+$/.test(query.trim())) {
    const converted = onGeorgianKeys(query.trim()).toLowerCase().split(/\s+/).filter(Boolean);
    const knownForm = (w: string) => known(w) || [...vocabulary.keys()].some((v) => v.length >= 4 && w.startsWith(v));
    if (converted.length > 0 && converted.every((w) => w.length >= 3 && knownForm(w))) {
      return converted.join(" ");
    }
  }
  return null;
}
