import { suggestQuery } from "@/lib/products/suggest";
import { cache } from "react";
import type { Cart, Collection, Product } from "./types";
import {
  DUMMY_RAW_COLLECTIONS,
  DUMMY_RAW_PRODUCTS,
  localizeCollection,
  localizeProduct,
} from "./dummy";
import { findMatchingProducts } from "./search";
import { adaptProduct } from "../echodesk/adapt";
import {
  getProductById,
  getProductBySlug,
  isEchoDeskConfigured,
  listProducts,
} from "../echodesk/client";
import { categoriesFor } from "../echodesk/categories";
import { searchCatalog } from "../products/match";
import type { Locale } from "../i18n/config";
import { defaultLocale } from "../i18n/config";

/** Live products carry their resolved categories; the sample catalog falls back to the map. */
const categoriesOf = (p: Product) => p.categories ?? categoriesFor(p.handle);

const SHOPIFY_DOMAIN = process.env.SHOPIFY_STORE_DOMAIN;
const SHOPIFY_TOKEN = process.env.SHOPIFY_STOREFRONT_ACCESS_TOKEN;
const API_VERSION = process.env.SHOPIFY_API_VERSION ?? "2025-01";

export const isShopifyConfigured = Boolean(SHOPIFY_DOMAIN && SHOPIFY_TOKEN);

type ShopifyFetchOptions = {
  query: string;
  variables?: Record<string, unknown>;
  cache?: RequestCache;
  tags?: string[];
};

export async function shopifyFetch<T>({
  query,
  variables,
  cache = "force-cache",
  tags,
}: ShopifyFetchOptions): Promise<T> {
  if (!isShopifyConfigured) {
    throw new Error("Shopify is not configured. Set SHOPIFY_STORE_DOMAIN and SHOPIFY_STOREFRONT_ACCESS_TOKEN.");
  }

  const res = await fetch(
    `https://${SHOPIFY_DOMAIN}/api/${API_VERSION}/graphql.json`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Shopify-Storefront-Access-Token": SHOPIFY_TOKEN!,
      },
      body: JSON.stringify({ query, variables }),
      cache,
      next: tags ? { tags } : undefined,
    },
  );

  const json = (await res.json()) as { data: T; errors?: unknown };
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  return json.data;
}

// ---------- Public API ----------
//
// Products come from EchoDesk once NEXT_PUBLIC_ECHODESK_API_URL is set, and from the bundled
// sample catalog otherwise. Both paths return the same `Product` shape (see
// `lib/echodesk/adapt.ts`), so callers never learn which backend answered.
//
// The fallback is not only for local dev: it also covers the tenant being reachable but
// empty, which is the state during catalog migration. A storefront with nothing in it is
// worse than one showing samples, so an empty result falls back rather than rendering bare.
//
// Collections still come from the sample data — the tenant exposes merchandising through
// item-lists/attributes rather than a categories endpoint, so that mapping is separate work.

/**
 * The live catalog, adapted and memoised per request+locale.
 *
 * Several getters need the whole list (collections, search, related products) and React's
 * `cache` collapses those into one upstream call per render rather than one per caller.
 * Returns `[]` when EchoDesk is unconfigured, unreachable or empty — every caller treats
 * that as "fall back to samples".
 */
async function loadCatalog(locale: Locale): Promise<Product[]> {
  if (!isEchoDeskConfigured) return [];
  const page = await listProducts(200);
  const rows = page?.results ?? [];
  // The list serialiser omits variants, so every product looked single-variant on the home
  // page and the shop grid: a product with two colours offered no choice, and the card's add
  // button put an unchosen one in the bag. The detail record is the only place variants live.
  // Fetched in parallel and cached exactly like the list, so this costs one round of requests
  // per revalidation rather than one per visitor.
  const detailed = await Promise.all(rows.map(async (p) => (await getProductById(p.id)) ?? p));
  return detailed.map((p) => adaptProduct(p, locale));
}

// During development Next bypasses its data cache, and a catalogue read is a list plus one
// detail request per product — a couple of seconds. Coalesce reads across search keystrokes
// and page changes, and once a copy exists keep serving it while a fresh one is fetched in the
// background, so only the very first page load after starting the server waits. Production
// uses Next's own data cache and never comes through here. Checkout stock checks remain live.
const FRESH_MS = 30_000;
const localCatalog = new Map<Locale, { until: number; data: Promise<Product[]>; rows: Product[] | null }>();
const catalog = cache((locale: Locale) => {
  if (process.env.NODE_ENV !== "development") return loadCatalog(locale);
  const hit = localCatalog.get(locale);
  if (hit && hit.until > Date.now()) return hit.rows ? Promise.resolve(hit.rows) : hit.data;
  const refresh = () => {
    const data = loadCatalog(locale);
    const entry = { until: Date.now() + FRESH_MS, data, rows: hit?.rows ?? null };
    localCatalog.set(locale, entry);
    void data.then(
      (rows) => {
        if (rows.length) entry.rows = rows;
        else if (localCatalog.get(locale) === entry) localCatalog.delete(locale);
      },
      () => {
        if (localCatalog.get(locale) === entry) localCatalog.delete(locale);
      },
    );
    return data;
  };
  // Stale but present: answer with it now, refresh behind it.
  if (hit?.rows) {
    refresh();
    return Promise.resolve(hit.rows);
  }
  return refresh();
});

export async function getProducts(locale: Locale = defaultLocale, limit = 20): Promise<Product[]> {
  const live = await catalog(locale);
  if (live.length > 0) return live.slice(0, limit);
  return DUMMY_RAW_PRODUCTS.slice(0, limit).map((p) => localizeProduct(p, locale));
}

/**
 * Is the live catalog actually serving?
 *
 * The fallback to samples has to be all-or-nothing. Deciding per-lookup means a handle that
 * exists in the samples but not in EchoDesk — every hardcoded pick in `lib/bundles.ts`,
 * `lib/campaigns.ts` and the homepage — quietly resurrects a sample product next to the real
 * ones. The shopper then sees items that cannot be bought, priced in a catalog that no longer
 * exists. So once EchoDesk answers with anything, it is the only source.
 */
export async function getProductByHandle(
  handle: string,
  locale: Locale = defaultLocale,
): Promise<Product | null> {
  // Live: ask for this one product (the cached list plus one detail read) instead of building
  // the whole catalogue, which is a detail request per product and made the first visit to
  // each product page, after every revalidation, wait for all of them.
  if (isEchoDeskConfigured) {
    try {
      const live = await getProductBySlug(handle);
      if (live) return adaptProduct(live, locale);
    } catch {
      // fall through to the catalogue
    }
  }
  const products = await catalog(locale);
  if (products.length > 0) {
    return products.find((p) => p.handle === handle) ?? null;
  }
  const raw = DUMMY_RAW_PRODUCTS.find((p) => p.handle === handle);
  return raw ? localizeProduct(raw, locale) : null;
}

/**
 * Batch-fetch products by handle. Returns only matched products, preserving the input
 * order — so a caller passing wishlist handles in add-order gets them back in add-order.
 * Empty input → empty output (no Shopify call when wired to the real backend).
 */
export async function getProductsByHandles(
  handles: string[],
  locale: Locale = defaultLocale,
): Promise<Product[]> {
  if (handles.length === 0) return [];
  // Live catalogue: read just these products. Building the whole catalogue costs one detail
  // request per product in the shop (~100), which made every cart "Loading options" and
  // wishlist call wait seconds; the list is cached and each detail is one small request.
  const byHandle = new Map<string, Product>();
  if (isEchoDeskConfigured) {
    const live = await Promise.all(
      [...new Set(handles)].map(async (h) => {
        try {
          const raw = await getProductBySlug(h);
          return raw ? adaptProduct(raw, locale) : null;
        } catch {
          return null;
        }
      }),
    );
    for (const p of live) if (p) byHandle.set(p.handle, p);
  }
  // Anything not found that way (sample products, or a failed read) falls back to the catalogue.
  if (byHandle.size < new Set(handles).size) {
    const missing = new Set(handles.filter((h) => !byHandle.has(h)));
    const source = await catalog(locale);
    for (const p of source) if (missing.has(p.handle)) byHandle.set(p.handle, p);
  }
  return handles.map((h) => byHandle.get(h)).filter((p): p is Product => p !== undefined);
}

/**
 * Collections when the catalog is live.
 *
 * The tenant has no merchandising of its own yet — `item-lists` and `homepage.sections` are
 * both empty — so rather than inventing titles we keep the brand's own collection copy
 * (names, descriptions, imagery) as the shells and fill their contents from EchoDesk.
 *
 * Membership can only use what the API actually gives us: `is_featured` for best sellers, and
 * API order for new arrivals. The themed categories (bonnets, loc care, …) have nothing to
 * match on until products carry category attributes, so they come back empty and the existing
 * empty state handles them. That is the honest rendering of a catalog with one product in it.
 */
function liveCollections(products: Product[], locale: Locale): Collection[] {
  return DUMMY_RAW_COLLECTIONS.map((raw) => {
    const shell = localizeCollection(raw, locale);
    let members: Product[] = [];
    if (raw.handle === "all-products") members = products;
    // Themed categories are inferred from each product's name (manual map overrides).
    else members = products.filter((p) => categoriesOf(p).includes(raw.handle));
    return { ...shell, products: members };
  });
}

export async function getCollections(locale: Locale = defaultLocale): Promise<Collection[]> {
  const products = await catalog(locale);
  if (products.length > 0) return liveCollections(products, locale);
  return DUMMY_RAW_COLLECTIONS.map((c) => localizeCollection(c, locale));
}

export async function getCollectionByHandle(
  handle: string,
  locale: Locale = defaultLocale,
): Promise<Collection | null> {
  const products = await catalog(locale);
  if (products.length > 0) {
    return liveCollections(products, locale).find((c) => c.handle === handle) ?? null;
  }
  const raw = DUMMY_RAW_COLLECTIONS.find((c) => c.handle === handle);
  return raw ? localizeCollection(raw, locale) : null;
}

export async function searchProducts(
  query: string,
  locale: Locale = defaultLocale,
  limit = 8,
): Promise<Product[]> {
  {
    const products = await catalog(locale);
    if (products.length > 0) {
      const q = query.trim().toLowerCase();
      if (!q) return [];
      return searchCatalog(products, q).slice(0, limit);
    }
  }
  return findMatchingProducts(DUMMY_RAW_PRODUCTS, query, locale, limit);
}

/** The nearest real wording for a search that found nothing, or null. See `suggestQuery`. */
export async function suggestSearch(query: string, locale: Locale = defaultLocale): Promise<string | null> {
  const products = await catalog(locale);
  return products.length > 0 ? suggestQuery(products, query) : null;
}

export async function getRelatedProducts(
  product: Product,
  locale: Locale = defaultLocale,
  limit = 4,
): Promise<Product[]> {
  const all = await getProducts(locale, 50);
  const mine = new Set(categoriesOf(product));
  // Ranked, not filtered: the durags category holds two products, and a rail with one card in
  // it reads as a bug. Anything sharing a category comes first; the rest only fill the row.
  return all
    .filter((p) => p.handle !== product.handle)
    .map((p) => ({
      p,
      shared: categoriesOf(p).filter((h) => mine.has(h)).length,
    }))
    .sort((a, b) => b.shared - a.shared)
    .slice(0, limit)
    .map((x) => x.p);
}

// Cart — Phase 1 stub. Phase 2 wires Shopify Cart API for real.
export const EMPTY_CART: Cart = {
  id: "empty",
  checkoutUrl: "/checkout",
  totalQuantity: 0,
  lines: [],
  cost: {
    subtotalAmount: { amount: "0.00", currencyCode: "GEL" },
    totalAmount: { amount: "0.00", currencyCode: "GEL" },
  },
};
