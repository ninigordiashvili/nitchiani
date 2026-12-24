import type { Metadata } from "next";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { CategoryChips } from "@/components/homepage/CategoryChips";
import { SectionHeader } from "@/components/homepage/SectionHeader";
import { CategoryCardGrid } from "@/components/homepage/CategoryCardGrid";
import { HomepageReviews } from "@/components/homepage/HomepageReviews";
import { ConnectStrip } from "@/components/homepage/ConnectStrip";
import { ProductGrid } from "@/components/commerce/ProductGrid";
import { RecentlyViewedRail } from "@/components/commerce/RecentlyViewedRail";
import { BundleUpsellPicker } from "@/components/homepage/BundleUpsellPicker";
import { UvpBanner } from "@/components/homepage/UvpBanner";
import { BUNDLES, type Bundle } from "@/lib/bundles";
import { getProductByHandle, getProducts } from "@/lib/shopify/client";
import { applySort } from "@/lib/products/filter";
import { popularCards } from "@/lib/products/popular";
import { isEchoDeskConfigured } from "@/lib/echodesk/client";
import { validatePromo } from "@/lib/echodesk/promo";
import type { Locale } from "@/lib/i18n/config";
import type { Product } from "@/lib/shopify/types";
import { localeAlternates } from "@/lib/seo";
import { seoCopy } from "@/lib/seo-copy";

// Rebuilt at most every five minutes, like the shop and product pages, rather than on every visit.
export const revalidate = 300;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  // `absolute` so the home page keeps the full brand title instead of the "%s · Nitchiani"
  // template; only the canonical/hreflang differ from the site defaults. The string itself
  // comes from `seoCopy` — hardcoded here it silently outranked the locale layout's title,
  // and the Georgian home page went on serving the English one.
  return {
    title: { absolute: seoCopy(locale).title },
    alternates: localeAlternates(locale, ""),
  };
}

export default async function HomePage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [allProducts, t] = await Promise.all([getProducts(locale, 50), getTranslations("home")]);

  // The same order as the shop page: afro-curl hair, then the rest of the hair, then bonnets and
  // durags, then care products — see `featuredRank` in lib/products/filter.ts.
  const orderedProducts = applySort(allProducts, "featured");
  const gridProducts = orderedProducts.slice(0, 8);

  // The rail above the grid shows what the grid doesn't, wrapping round for a small
  // catalogue — it used to be the same eight products in the same order, one section apart.
  // Hand-picked products (see FEATURED_SHADES) open out into one card per shade.
  const popularFallback = popularCards([...orderedProducts.slice(8), ...gridProducts].slice(0, 8));

  // Pre-fetch every candidate bundle's products in parallel server-side. The client picker
  // then selects the best fit from these based on the user's recently-viewed history,
  // without any extra round-trips. Bundles whose products are all unresolved drop out.
  const allBundleHandles = Array.from(
    new Set(BUNDLES.flatMap((b) => b.handles)),
  );
  const fetchedProducts = await Promise.all(
    allBundleHandles.map((h) => getProductByHandle(h, locale)),
  );
  const productByHandle = new Map<string, Product>();
  allBundleHandles.forEach((h, i) => {
    const p = fetchedProducts[i];
    if (p) productByHandle.set(h, p);
  });
  const bundlesWithProducts: { bundle: Bundle; products: Product[] }[] = BUNDLES
    .map((bundle) => ({
      bundle,
      products: bundle.handles
        .map((h) => productByHandle.get(h))
        .filter((p): p is Product => Boolean(p)),
    }))
    // A quantity offer ("3 of one product") only needs one of its handles in stock; a
    // multi-product bundle needs all of them, or the "save ₾X" maths would be wrong.
    .filter((bp) =>
      bp.bundle.minQuantity
        ? bp.products.length > 0
        : bp.products.length === bp.bundle.handles.length,
    );

  // An offer is only shown if its coupon will actually be honoured. EchoDesk validates codes
  // now, so a bundle whose code isn't defined there would advertise "save ₾15" and then have
  // the discount refused in the cart — the shopper pays full price having been told otherwise.
  // Checking here means the offer stays hidden until the code exists, and appears by itself
  // once it does.
  const offers = isEchoDeskConfigured
    ? (
        await Promise.all(
          bundlesWithProducts.map(async (bp) => {
            const subtotal = bp.products
              .slice(0, bp.bundle.minQuantity ? 1 : bp.products.length)
              .reduce(
                (sum, p) =>
                  sum +
                  Number.parseFloat(p.variants[0]?.price.amount ?? "0") *
                    (bp.bundle.minQuantity ?? 1),
                0,
              );
            const check = await validatePromo(bp.bundle.couponCode, subtotal, 300).catch(() => null);
            return check?.valid ? bp : null;
          }),
        )
      ).filter((bp): bp is (typeof bundlesWithProducts)[number] => bp !== null)
    : bundlesWithProducts;

  return (
    <div className="pb-0 sm:pb-12">
      {/* The page's one `h1`, and until now it had none — the design opens straight into
          category chips, and the only heading near the top belonged to `UvpBanner`, which
          renders once per visitor and then never again. An `h1` that disappears on the
          second visit is worse than none, so this one sits outside that gate.

          Visually hidden rather than drawn: the homepage is deliberately wordless at the
          top, and this is the sentence a screen reader announces on arrival and the one
          search engines read as the page's subject. Same words either audience gets. */}
      <h1 className="sr-only">{t("h1")}</h1>

      {/* 1 — Brand UVP banner. One-time-only — only renders for visitors who haven't yet
          scrolled past it (gated by the `uvp-seen` cookie). Dismisses itself on first
          scroll and writes the cookie so subsequent visits skip it entirely. */}
      {/* Hides itself for returning visitors, in the browser — see UvpBanner. Reading the
          cookie here made the whole home page uncacheable. */}
      <UvpBanner />

      {/* 2 — Category chips */}
      <CategoryChips />

      {/* Recently viewed, above the grid where a returning visitor meets it first. The slot is
          filled on the server with popular products, so it is the same height whether or not
          this visitor has a history — the row is never inserted into an already-painted page. */}
      <section className="container-shop mt-4">
        <RecentlyViewedRail fallback={popularFallback} />
      </section>

      {/* 3 — All Products (best sellers first, then the rest) */}
      <section className="container-shop mt-4">
        {/* No eyebrow: it read "Shop by category" directly above a grid that is not sorted
            by category, and the real category section repeats the same words two sections
            down. */}
        <SectionHeader title={t("allProducts")} href="/shop" />
        <ProductGrid products={gridProducts} priorityFirst={2} />
      </section>

      {/* 4 — Featured bundle (picked client-side to match recent browsing) */}
      {offers.length > 0 ? (
        <section className="container-shop mt-12">
          <BundleUpsellPicker bundlesWithProducts={offers} />
        </section>
      ) : null}

      {/* 7 — Visual category cards */}
      <section className="container-shop mt-12">
        <SectionHeader title={t("shopByCategory")} />
        <CategoryCardGrid />
      </section>

      {/* 8 — Customer testimonials. The component owns its own section, because it renders
          nothing when no review matches a stocked product and an empty <section> was being
          left behind in the markup. */}
      <HomepageReviews locale={locale} />

      {/* 9 — Contact channels (closes the page on "start a conversation") */}
      <section className="container-shop mt-8 sm:mt-12">
        <ConnectStrip />
      </section>
    </div>
  );
}
