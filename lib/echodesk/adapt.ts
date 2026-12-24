import { CATEGORIES } from "../categories";
import { resolveCategories, resolveSubcategory } from "./categories";
import { distinctImages } from "../images";
import type { Locale } from "../i18n/config";
import type { ImageRef, Product, ProductAttribute, ProductVariant } from "../shopify/types";
import type { EchoDeskAttributeValue, EchoDeskProduct, LocalizedText } from "./types";

/**
 * Maps EchoDesk records onto the storefront's own `Product` shape.
 *
 * Everything downstream — cards, PDP, cart, quick view, search — is written against that
 * shape, so translating at the boundary means the backend swap costs no component changes.
 * It also keeps the sample catalog and the live one interchangeable, which is what lets the
 * site keep working while the tenant is still being filled in.
 *
 * The numeric EchoDesk ids are preserved inside the variant GID
 * (`gid://echodesk/Variant/<id>?product=<id>`) because cart, checkout and shipping-quote calls
 * all key on them — losing them here would mean a second lookup at checkout.
 */

const CURRENCY = "GEL";

/** Shown for a product EchoDesk holds no photo for — see `public/products/placeholder.png`. */
const NO_PHOTO = "/products/placeholder.png";

/**
 * EchoDesk sends `""` for an image nobody has uploaded, not `null`, and an empty string is not
 * a URL: `<Image src="">` renders a broken image and React reports
 * "ReactDOM.preload(): ... The `href` argument encountered was an empty string" for every one
 * on the page. So blank counts as absent, here at the boundary rather than in each component.
 */
function photoUrl(raw: string | null | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/** `alt_text` is a per-locale map on new records and a plain string on older ones. */
function altText(raw: LocalizedText | string | null | undefined, locale: Locale): string {
  if (!raw) return "";
  return typeof raw === "string" ? raw.trim() : pick(raw, locale).trim();
}

/**
 * Heading above the choices when a variant carries no attribute of its own — "Colour" would
 * be a guess, and a variant can just as easily be a size or a set.
 */
// The merchant left these known shades unnamed. Do not infer a shade from
// a similar-looking product; retain its exact shade code until it is confirmed.
const HAIR_SHADE_FALLBACK: Record<string, LocalizedText> = {
  "JESSICA_HAIR_T4/56A": { ka: "ომბრე ქერა · T4/56A", en: "Ombré blonde · T4/56A" },
  "JESSICA_HAIR_T18/56C": { ka: "ფერი T18/56C", en: "Shade T18/56C" },
  "CRO_ALICIA_HAIR_LINEN59": { ka: "ფერი LINEN59", en: "Shade LINEN59" },
};
const OPTION_LABEL: Record<Locale, string> = { ka: "ვარიანტი", en: "Option" };

/** "Soft body wave — სურათი 2". The English word leaked into Georgian alt text before. */
const VIEW_LABEL: Record<Locale, (n: number) => string> = {
  ka: (n) => `სურათი ${n}`,
  en: (n) => `view ${n}`,
};

/**
 * EchoDesk sends `{en, ka}`; fall back through locale → English → any value → "".
 *
 * Trimmed, because a stray space at the end of a product name is invisible in the CRM and
 * shows up on the card as a gap before the price.
 */
export function pick(text: LocalizedText | undefined, locale: Locale): string {
  if (!text) return "";
  return (text[locale] || text.en || Object.values(text).find(Boolean) || "").trim();
}

/**
 * Drops a form-field heading someone pasted along with the copy.
 *
 * One product's English short description opens with the line "Short Description", which the
 * PDP printed as its first paragraph and Google used as the opening of the snippet. Only an
 * exact heading on its own first line is removed — a sentence that happens to start with the
 * word is the merchant's prose, not a label.
 */
const FIELD_HEADING = /^(short description|description|მოკლე აღწერა|აღწერა)\s*:?\s*$/i;

function stripFieldHeading(text: string): string {
  const [first, ...rest] = text.split("\n");
  return rest.length > 0 && FIELD_HEADING.test(first.trim()) ? rest.join("\n").trim() : text;
}

function money(amount: string | null | undefined) {
  return { amount: Number.parseFloat(amount ?? "0").toFixed(2), currencyCode: CURRENCY };
}

export function adaptProduct(p: EchoDeskProduct, locale: Locale): Product {
  const title = pick(p.name, locale);
  const gallery = (p.images ?? [])
    .slice()
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map((img, i) => ({
      url: photoUrl(img.image),
      altText: altText(img.alt_text, locale) || `${title} — ${VIEW_LABEL[locale](i + 1)}`,
      width: 900,
      height: 1125,
    }))
    .filter((img): img is { url: string; altText: string; width: number; height: number } =>
      img.url !== null,
    );

  const inStock = p.is_in_stock ?? (p.quantity ?? 0) > 0;

  // A product with no variants still needs one sellable row — the storefront always adds a
  // variant to the bag, never a bare product.
  // A variant the merchant has switched off is not for sale, however many are in stock: the API
  // still sends it, with `is_active: false` and its quantity, and reading only the quantity
  // showed it as available. It stays in the list, flagged `comingSoon`, so shoppers can see the
  // model exists and will arrive — the shop's way of announcing stock it has not released.
  const variants: ProductVariant[] = (p.variants ?? []).length
    ? p.variants!.map((v) => {
        const sku = v.sku?.trim();
        const name = pick(v.name, locale);
        const shadeFallback = sku ? pick(HAIR_SHADE_FALLBACK[sku], locale) : "";
        const title =
          (name && !/^one size$/i.test(name) ? name : "") ||
          shadeFallback ||
          (locale === "ka" ? "ერთი ზომა" : "One Size");
        // A variant is a choice, and the picker is built from `selectedOptions`. EchoDesk's
        // product editor lets a variant be created with a name and no attributes at all —
        // "Ombre", "BLONDE" — and with nothing here the storefront concluded there was
        // nothing to choose and hid the picker entirely. The variant's own name is the
        // choice in that case; attributes win when the merchant has set them.
        const attributes = (v.attribute_values ?? []).map((a) => ({
          name: pick(a.attribute?.name, locale),
          // The same reader as the product's own attributes, so a variant's colour arrives as
          // "შავი" rather than the raw key "Natural Black" — and arrives at all.
          value: attributeValues(a, locale)[0] ?? "",
        }));
        const named = attributes.filter((o) => o.name && o.value);
        // The CRM can supply a raw English title (BLACK) alongside translated options.
        // Use the shopper's selection consistently in search, the cart and checkout.
        const displayTitle = named.some((o) => /^(colou?r|ფერი)$/i.test(o.name))
          ? named.map((o) => o.value).join(" · ")
          : title;
        return {
        // The parent product rides along: guest checkout and the courier quote both want
        // `product_id`, and a variant id in that field names some other product entirely.
          id: `gid://echodesk/Variant/${v.id}?product=${p.id}`,
          title: displayTitle,
          sku: sku || undefined,
          availableForSale: v.is_active !== false && (v.is_in_stock ?? (v.quantity ?? 0) > 0),
          comingSoon: v.is_active === false ? true : undefined,
          quantityAvailable: v.quantity ?? undefined,
          selectedOptions: named.length > 0 ? named : [{
            name: shadeFallback ? (locale === "ka" ? "ფერი" : "Color") : OPTION_LABEL[locale],
            value: title,
          }],
          // A colour is worth seeing: when a variant carries its own photo, the gallery and
          // the bag show that rather than the product's default shot.
          image: photoUrl(v.image)
            ? {
                url: photoUrl(v.image)!,
                altText: `${displayTitle} — ${pick(p.name, locale)}`,
                width: 900,
                height: 1125,
              }
            : undefined,
          price: money(v.price ?? p.price),
          compareAtPrice: v.compare_at_price ? money(v.compare_at_price) : undefined,
        };
      })
    : [
        {
          // Tagged Product, not Variant: this row stands in for a product that has no
          // variants of its own, and checkout must send it as `product_id` with no
          // `variant_id`. Encoding it as a Variant would post the product id in the wrong
          // field and the order would be rejected.
          id: `gid://echodesk/Product/${p.id}`,
          title: "One Size",
          availableForSale: inStock,
          // EchoDesk enforces this at checkout ("Insufficient stock ... Available: 1,
          // Requested: 2"), so the storefront has to respect it up front — otherwise the
          // shopper only learns after filling in the whole delivery form.
          quantityAvailable: p.quantity ?? undefined,
          selectedOptions: [],
          price: money(p.price),
          compareAtPrice: p.compare_at_price ? money(p.compare_at_price) : undefined,
        },
      ];

  // A merchant who sells one durag in two colours photographs the colours, not the product:
  // EchoDesk then holds no product image at all and every variant has one. Those are the
  // product's photos — without this the card, the search result and the cart line all showed
  // the "no photo" placeholder for a product with two perfectly good pictures.
  const variantShots = variants
    .map((v) => v.image)
    .filter((img): img is ImageRef => Boolean(img?.url));

  // The list serialiser sends only a single `image`; the detail one sends `images`.
  const featured: ImageRef = gallery[0] ??
    (photoUrl(p.image)
      ? { url: photoUrl(p.image)!, altText: title, width: 900, height: 1125 }
      : variantShots[0]) ?? { url: NO_PHOTO, altText: title, width: 900, height: 1125 };

  const prices = variants.map((v) => Number.parseFloat(v.price.amount));

  // Option groups are derived from the variants' own attributes rather than read separately,
  // so the picker can never offer a combination that has no variant behind it.
  const optionMap = new Map<string, Set<string>>();
  for (const v of variants) {
    for (const o of v.selectedOptions) {
      if (!o.name) continue;
      if (!optionMap.has(o.name)) optionMap.set(o.name, new Set());
      optionMap.get(o.name)!.add(o.value);
    }
  }

  const attributes = adaptAttributes(p.attribute_values, locale);
  // The eyebrow stays blank: `productType` used to borrow the first attribute's name, which
  // with real attributes means a filter label ("Hair type") reading as a category.
  const productType = "";
  // The category, though, is known — and everything that keyed on `productType` was treating
  // every product as the same kind: the breadcrumb's middle crumb had no name, and "related
  // products" matched "" to "" and offered a braiding-hair rail on a ₾10 durag.
  const handles = resolveCategories(p.slug, [pick(p.name, "ka"), pick(p.name, "en")]);
  const productTypeHandle = handles[0] ?? "";

  // Both languages, so the Georgian site finds "durag" and the English one finds "ბონეტი" —
  // search only ever read the current locale's copy, and a shopper typing the other language
  // got "nothing found" for a product sitting on the page behind the overlay.
  const searchText = [
    pick(p.name, "ka"),
    pick(p.name, "en"),
    p.slug.replace(/[_-]/g, " "),
    ...handles,
    ...handles.flatMap((h) => CATEGORIES.find((c) => c.handle === h)?.aliases ?? []),
  ]
    .join(" ")
    .toLowerCase();

  return {
    id: `gid://echodesk/Product/${p.id}`,
    handle: p.slug,
    title,
    description: stripFieldHeading(
      pick(p.description, locale) || pick(p.short_description, locale),
    ),
    shortDescription: stripFieldHeading(pick(p.short_description, locale)) || undefined,
    seoTitle: pick(p.meta_title, locale) || undefined,
    seoDescription: pick(p.meta_description, locale) || undefined,
    tags: [],
    sku: p.sku?.trim() || undefined,
    searchText,
    vendor: "Nitchiani",
    productType,
    // Locale-stable slug for breadcrumb/category links, mirroring the sample catalog's rule.
    productTypeHandle,
    categories: handles,
    subcategory: resolveSubcategory(p.slug, [pick(p.name, "ka"), pick(p.name, "en")], "braids"),
    featuredImage: featured,
    // Every colour belongs in the gallery when the product has no shots of its own, so the
    // page and the card rail can be swiped through them.
    images: gallery.length ? gallery : distinctImages([featured, ...variantShots]),
    options: [...optionMap].map(([name, values]) => ({ name, values: [...values] })),
    variants,
    priceRange: {
      min: { amount: Math.min(...prices).toFixed(2), currencyCode: CURRENCY },
      max: { amount: Math.max(...prices).toFixed(2), currencyCode: CURRENCY },
    },
    isBestSeller: p.is_featured || undefined,
    attributes: attributes.length > 0 ? attributes : undefined,
    // The list and detail payloads both carry these, so a card can show a real rating
    // without a second request per product.
    reviewSummary:
      typeof p.review_count === "number" && p.review_count > 0
        ? {
            count: p.review_count,
            average: Math.round((p.average_rating ?? 0) * 10) / 10,
          }
        : undefined,
  };
}

/**
 * Reads an EchoDesk reference back out of a cart line's id.
 *
 * `gid://echodesk/Variant/3?product=12` → { kind: "variant", id: 3, productId: 12 }
 * `gid://echodesk/Product/12`           → { kind: "product", id: 12, productId: 12 }
 *
 * Checkout needs the distinction: a variant row sends both `product_id` and `variant_id`,
 * a product row sends `product_id` alone. `productId` is null only for a variant saved
 * before the parent was recorded — such a line can't be ordered, because its product is
 * unknown.
 */
export type EchoDeskRef = { kind: "product" | "variant"; id: number; productId: number | null };

export function parseEchoDeskGid(gid: string): EchoDeskRef | null {
  const m = /^gid:\/\/echodesk\/(Product|Variant)\/(\d+)(?:\?product=(\d+))?$/.exec(gid);
  if (!m) return null;
  const id = Number.parseInt(m[2], 10);
  if (m[1] === "Product") {
    // A product gid never carries a parent; one that does is malformed, not a variant.
    return m[3] ? null : { kind: "product", id, productId: id };
  }
  return { kind: "variant", id, productId: m[3] ? Number.parseInt(m[3], 10) : null };
}

/**
 * EchoDesk stores an attribute's unit as one plain string — not a `{ka, en}` pair like every
 * other label — and the merchant types it in Georgian. Shown as-is, the English site read
 * "Volume: 150 მლ".
 *
 * So the common units are translated here for English. Anything not in the table is shown
 * unchanged: a Georgian unit the English reader can't parse is still better than a number
 * with no unit at all.
 */
const EN_UNITS: Record<string, string> = {
  "მლ": "ml",
  "მილილიტრი": "ml",
  "ლ": "L",
  "ლიტრი": "L",
  "გ": "g",
  "გრ": "g",
  "გრამი": "g",
  "კგ": "kg",
  "კილოგრამი": "kg",
  "მმ": "mm",
  "მილიმეტრი": "mm",
  "სმ": "cm",
  "სანტიმეტრი": "cm",
  "მ": "m",
  "მეტრი": "m",
  "ც": "pcs",
  "ცალი": "pcs",
};

export function localizeUnit(unit: string, locale: Locale): string {
  if (locale !== "en") return unit;
  // "მლ." and "მლ" are the same unit; the abbreviation dot is the only variation seen in practice.
  return EN_UNITS[unit.replace(/\.$/, "")] ?? unit;
}

/**
 * Turns EchoDesk attribute values into the storefront's filter shape.
 *
 * Only `is_filterable` attributes are kept, and only those that actually resolve to a value —
 * the tenant currently has one declared as a `number` with no options and an empty value,
 * which would otherwise render an empty chip group. A filter you can't filter by is worse
 * than no filter.
 *
 * Multiselect values arrive as an array of option keys; each is mapped back to its localized
 * label via the attribute's own `options`, falling back to the raw key when there's no match.
 */
/**
 * The values of one attribute entry, as labels in the reader's language.
 *
 * Three fields can hold them — `value` on a product, `value_json` on a variant, `value_text`
 * on the older records — and either as a list (multiselect) or alone. The raw contents are
 * option keys like `4#` or `Natural Black`; the attribute carries the translations, so each
 * key is swapped for its label and only falls back to itself when the option is unknown.
 */
function attributeValues(entry: EchoDeskAttributeValue, locale: Locale): string[] {
  const attr = entry.attribute;
  const label = (keyOrValue: unknown): string => {
    const asKey = String(keyOrValue ?? "").trim();
    if (!asKey) return "";
    const match = attr?.options?.find((o) => o.value === asKey);
    return match ? pick(match, locale) || asKey : asKey;
  };

  const raw = [entry.value, entry.value_json, entry.value_text].find(
    (v) => v !== undefined && v !== null && v !== "" && !(Array.isArray(v) && v.length === 0),
  );

  return (Array.isArray(raw) ? raw.map(label) : [label(raw)]).filter(Boolean);
}

export function adaptAttributes(
  raw: EchoDeskAttributeValue[] | undefined,
  locale: Locale,
): ProductAttribute[] {
  const out: ProductAttribute[] = [];

  for (const entry of raw ?? []) {
    const attr = entry.attribute;
    if (!attr?.key || attr.is_filterable === false) continue;

    const values = attributeValues(entry, locale);
    if (values.length === 0) continue;

    // "300" on its own is a number the shopper has to guess the unit for — grams? pieces?
    // EchoDesk knows it is grams, so say so. Appended to the value rather than the label
    // because it belongs to the measurement, and a label reading "წონა (გრამი)" puts the
    // unit on the wrong side of the colon.
    const rawUnit = attr.unit?.trim();
    const unit = rawUnit ? localizeUnit(rawUnit, locale) : undefined;
    const withUnit = unit ? values.map((v) => `${v} ${unit}`) : values;

    out.push({
      key: attr.key,
      name: pick(attr.name, locale) || attr.key,
      unit,
      values: withUnit,
      sortOrder: typeof attr.sort_order === "number" ? attr.sort_order : 0,
    });
  }

  // Merchant order first, then the order EchoDesk returned. `sort_order` is 0 everywhere
  // until someone sets it, so a stable sort is what keeps the default from shuffling.
  return out
    .map((a, i) => ({ a, i }))
    .sort((x, y) => (x.a.sortOrder ?? 0) - (y.a.sortOrder ?? 0) || x.i - y.i)
    .map(({ a }) => a);
}
