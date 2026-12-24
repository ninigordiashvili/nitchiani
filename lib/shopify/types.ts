import type { Money } from "../money";

export type { Money };

export type ImageRef = {
  url: string;
  altText: string;
  width?: number;
  height?: number;
};

export type ProductOption = {
  name: string;
  values: string[];
};

export type ProductVariant = {
  id: string;
  title: string;
  availableForSale: boolean;
  /** Switched off by the merchant, not sold out: shown, with "coming soon", but not for sale. */
  comingSoon?: boolean;
  /**
   * Units the shop can actually ship, when the backend tracks them. `undefined` means
   * untracked — treat it as no ceiling rather than as zero, or an untracked product becomes
   * unbuyable.
   */
  quantityAvailable?: number;
  selectedOptions: { name: string; value: string }[];
  /** The merchant's own code for this exact variant, e.g. `SATIN_DURAG_RED`. */
  sku?: string;
  /** This variant's own photo, when it has one — the gallery and the bag prefer it. */
  image?: ImageRef;
  price: Money;
  compareAtPrice?: Money;
};

export type Product = {
  previewVariantId?: string;
  id: string;
  handle: string;
  title: string;
  description: string;
  /** The short description on its own — the one written to be quoted, e.g. in search results. */
  shortDescription?: string;
  /** Search-result title and description from the backend, when the merchant set them. */
  seoTitle?: string;
  seoDescription?: string;
  /** Optional usage guidance — rendered as the "How to use" PDP section when present. */
  howToUse?: string;
  /** Optional ingredient/material copy — rendered as the "What's inside" PDP section. */
  whatsInside?: string;
  /** Optional aftercare instructions — rendered as the "Aftercare" PDP section. */
  aftercare?: string;
  tags: string[];
  /** The merchant's own code for the product, e.g. `SATIN_DURAG`. */
  sku?: string;
  /**
   * Everything a shopper might type to reach this product, both languages, lower-cased:
   * names, slug, category and its aliases. Built at the boundary because that is the only
   * place both locales are in hand — see `adaptProduct`.
   */
  searchText?: string;
  vendor: string;
  productType: string;
  featuredImage: ImageRef;
  images: ImageRef[];
  options: ProductOption[];
  variants: ProductVariant[];
  priceRange: { min: Money; max: Money };
  isBestSeller?: boolean;
  /**
   * Locale-stable slug derived from the English product type. Used for breadcrumb links
   * and category navigation — `productType` itself is localized (e.g. `ბონნეტები`) and
   * can't be used as a URL fragment.
   */
  productTypeHandle: string;
  /**
   * Category handles (`lib/categories.ts`) this product belongs to, resolved by the live
   * adapter: the manual override if listed, otherwise inferred from its name. Absent on the
   * sample catalog, which declares membership in its own collection shells.
   */
  categories?: string[];
  /** Group inside the category (`subcategories` in lib/categories.ts), resolved by the live adapter. */
  subcategory?: string;
  /**
   * Rating summary as reported by the backend. Present only when the catalog is live —
   * the sample catalog's ratings are derived from `lib/reviews.ts` instead.
   */
  reviewSummary?: { count: number; average: number };
  /**
   * Filterable attributes as declared by the backend — hair type, length, and whatever else
   * the catalog defines later. Generic on purpose: the toolbar builds a chip row per
   * attribute it finds, so a new one needs no code here.
   */
  attributes?: ProductAttribute[];
};

export type ProductAttribute = {
  /** Stable key from the backend, used in the URL. */
  key: string;
  /** Localized label for the chip group heading. */
  name: string;
  /** Unit for numeric attributes, already appended to `values` — kept separately so a
      caller that formats its own display (a filter chip, say) isn't forced to strip it. */
  unit?: string;
  /** Display order set by the merchant in EchoDesk; 0 until they touch it. */
  sortOrder?: number;
  /** Localized values this product carries for the attribute. */
  values: string[];
};

export type Collection = {
  id: string;
  handle: string;
  title: string;
  description: string;
  /** Search-result title and description, when set; the page falls back to its own. */
  seoTitle?: string;
  seoDescription?: string;
  image?: ImageRef;
  products: Product[];
};

export type CartLine = {
  id: string;
  quantity: number;
  merchandise: {
    id: string;
    title: string;
    selectedOptions: { name: string; value: string }[];
    product: { handle: string; title: string; featuredImage: ImageRef };
    price: Money;
  };
  totalAmount: Money;
};

export type Cart = {
  id: string;
  checkoutUrl: string;
  totalQuantity: number;
  lines: CartLine[];
  cost: {
    subtotalAmount: Money;
    totalAmount: Money;
  };
};
