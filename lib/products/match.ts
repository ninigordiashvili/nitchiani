import type { Product } from "../shopify/types";
import { shadeCode } from "../swatches";

const aliases = new Map([
  ["monika", "monica"],
  ["მონიკა", "monica"],
  ["shavi", "შავი"],
  ["tma", "თმა"],
  ["t'ma", "თმა"],
  ["ხვეული", "ხვეულ"],
  ["ხუჭუჭა", "ხვეულ"],
  ["კულულები", "ხვეულ"],
  ["ხუჭუჭები", "ხვეულ"],
  ["curly", "ხვეულ"],
  ["curls", "ხვეულ"],
  ["black", "შავი"],
]);
function normalize(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/ძილის ქუდი/g, "ბონეტი")
    .split(/\s+/)
    .map((w) => aliases.get(w) ?? w);
}
function matches(text: string, term: string) {
  return text.includes(term) || text.split(/\s+/).some((w) => w.length >= 4 && term.startsWith(w));
}
function match(p: Product, query: string) {
  const words = normalize(query);
  if (!words[0]) return { score: 0 };
  const title = normalize(p.title).join(" ");
  const haystack = [title, p.searchText, p.sku].filter(Boolean).join(" ").toLowerCase();
  const body = [p.shortDescription, p.description].join(" ").toLowerCase();
  const options = (p.variants ?? [])
    .map((v) => {
      const values = v.selectedOptions.map((o) => normalize(o.value).join(" "));
      const code = shadeCode(v.sku)?.toLowerCase();
      const terms = words.filter(
        (w) =>
          code === w || values.some((o) => o === w || (w.length > 2 && o.split(" ").includes(w))),
      );
      return { v, terms };
    })
    .sort(
      (a, b) =>
        b.terms.length - a.terms.length ||
        Number(b.v.availableForSale) - Number(a.v.availableForSale),
    );
  const best = options[0];
  const shade = best?.terms.length ? best.v : undefined;
  if (
    words.length > 1 &&
    words.includes("თმა") &&
    !haystack.split(/\s+/).includes("თმა") &&
    p.productTypeHandle !== "hair-extensions"
  )
    return { score: 0 };
  const rest = words.filter((w) => !best?.terms.includes(w));
  if (rest.every((w) => matches(haystack, w))) {
    const specific =
      words.length > 1 && words.every((w) => matches(title, w) || best?.terms.includes(w));
    return { score: shade ? (shade.availableForSale ? 5 : 2) : specific ? 3 : 2, shade };
  }
  return { score: rest.every((w) => matches(haystack, w) || body.includes(w)) ? 1 : 0, shade };
}
export function scoreForQuery(p: Product, query: string) {
  return match(p, query).score;
}

// Keep the original variant order for the picker. Matching a shade changes only
// the preview, the starting selection and the deep link, never the catalogue.
export function searchCatalog(products: Product[], query: string) {
  return products
    .map((p) => ({ p, ...match(p, query) }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .map(({ p, shade }) =>
      shade
        ? { ...p, previewVariantId: shade.id, featuredImage: shade.image ?? p.featuredImage }
        : p,
    );
}
