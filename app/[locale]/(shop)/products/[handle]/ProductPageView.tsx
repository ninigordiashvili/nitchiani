import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale, getTranslations } from "next-intl/server";
import { FrequentlyBoughtTogether } from "@/components/commerce/FrequentlyBoughtTogether";
import { ProductInfoTabs } from "@/components/commerce/ProductInfoTabs";
import { PdpAssurance } from "@/components/commerce/PdpAssurance";
import { ProductAccordion } from "@/components/commerce/ProductAccordion";
import { ProductBreadcrumb } from "@/components/commerce/ProductBreadcrumb";
import { ProductSelection } from "@/components/commerce/ProductSelection";
import { ProductGallery } from "@/components/commerce/ProductGallery";
import { ProductJsonLd } from "@/components/commerce/ProductJsonLd";
import { ShareButton } from "@/components/commerce/ShareButton";
import { ProductPurchase } from "@/components/commerce/ProductPurchase";
import { RecentlyViewedRail } from "@/components/commerce/RecentlyViewedRail";
import { RelatedProducts } from "@/components/commerce/RelatedProducts";
import { Reviews } from "@/components/commerce/Reviews";
import { StarRating } from "@/components/commerce/StarRating";
import { TrackViewItem } from "@/components/analytics/TrackViewItem";
import { TrackRecentlyViewed } from "@/components/commerce/TrackRecentlyViewed";
import { getProductByHandle, getRelatedProducts } from "@/lib/shopify/client";
import { variantPhotos } from "@/lib/images";
import { NO_REVIEWS } from "@/lib/reviews";
import { localeAlternates, ogLocale, productSeo } from "@/lib/seo";
import { categoriesFor } from "@/lib/echodesk/categories";
import { CATEGORIES } from "@/lib/categories";
import type { Locale } from "@/lib/i18n/config";

import { variantKey } from "@/lib/products/variant-key";
/**
 * Page metadata for a product, optionally for one colour of it. A shared link carries the
 * colour in its path (`/c/<variant>`), so the preview image and title a messenger shows are
 * that colour's own — the server cannot read a `?variant=` query without giving up the cache.
 */
export async function productMetadata(
  locale: Locale,
  handle: string,
  variantId?: string,
): Promise<Metadata> {
  // Before anything can call `notFound()`: the 404 page reads the locale through next-intl,
  // and with none set for this request it falls back to the request headers, which a cached
  // page may not read. In production that turned every unknown product URL into a 500
  // ("Page changed from static to dynamic") instead of a 404, and Google reported them as
  // server errors.
  setRequestLocale(locale);
  const product = await getProductByHandle(handle, locale);
  // Unreachable in practice — layout.tsx has already 404'd an unknown handle — but it keeps
  // the lookup's null case honest if this ever renders without that layout.
  if (!product) notFound();

  // The category's name rounds out a short product name in search results.
  const categoryHandle = (product.categories ?? categoriesFor(handle))[0];
  const categoryKey = CATEGORIES.find((c) => c.handle === categoryHandle)?.labelKey;
  const tCategories = await getTranslations({ locale, namespace: "categories" });
  const { title, description } = productSeo({
    name: product.title,
    seoTitle: product.seoTitle,
    seoDescription: product.seoDescription,
    shortDescription: product.shortDescription,
    description: product.description,
    category: categoryKey ? tCategories(categoryKey as never) : undefined,
    locale,
  });
  const chosen = variantId ? product.variants.find((v) => variantKey(v) === variantId) : undefined;
  const image = chosen?.image?.url ?? product.featuredImage?.url ?? product.images[0]?.url;
  const named =
    chosen && product.variants.length > 1 && chosen.title && chosen.title !== "Default Title"
      ? `${product.title} — ${chosen.title}`
      : product.title;

  return {
    title,
    description,
    alternates: localeAlternates(locale, `/products/${handle}`),
    openGraph: {
      ...ogLocale(locale),
      type: "website",
      title: named,
      description,
      ...(image ? { images: [{ url: image, alt: named }] } : {}),
    },
    // A colour's own address is for sharing; search engines should index the product itself.
    ...(chosen ? { robots: { index: false, follow: true } } : {}),
  };
}

export async function ProductPageView({
  locale,
  handle,
  variantId,
}: {
  locale: Locale;
  handle: string;
  /** The colour a shared link points at; the page opens on it. */
  variantId?: string;
}) {
  setRequestLocale(locale);

  const product = await getProductByHandle(handle, locale);
  if (!product) notFound();

  const [related, t, tProduct] = await Promise.all([
    getRelatedProducts(product, locale, 4),
    getTranslations("reviews"),
    getTranslations("product"),
  ]);
  // EchoDesk reports the rating with the product; a product nobody has reviewed has none.
  const summary = product.reviewSummary ?? NO_REVIEWS;

  // Both descriptions live in the tabs under the purchase block — nothing is written above the
  // price and the colours, where it pushed the choice down the page. The blurb written to sell
  // the product comes first, then the merchant's feature list; when EchoDesk holds only one
  // text, that is all there is.
  const lead = product.description || product.shortDescription || "";
  const blurb = product.shortDescription && product.shortDescription !== lead ? product.shortDescription : "";
  const description = [blurb, lead].filter(Boolean).join("\n\n");

  return (
    <article className="pb-12">
      <ProductJsonLd product={product} locale={locale} />
      <ProductSelection product={product} key={product.id} syncUrl initialVariant={variantId}>
      <div className="container-shop sm:grid sm:grid-cols-2 sm:gap-10">
        <ProductGallery
          images={product.images}
          title={product.title}
          variantImages={variantPhotos(product)}
        />

        <div className="mt-6 sm:mt-0">
          <ProductBreadcrumb
            product={product}
            locale={locale}
            // Top right, on the breadcrumb's row, rather than a row of its own under the title.
            trailing={<ShareButton title={product.title} url={`/${locale}/products/${product.handle}`} variants={product.variants.length} />}
          />
          <h1 className="font-display text-2xl leading-tight tracking-tight sm:text-3xl">
            {product.title}
          </h1>

          {summary.count > 0 ? (
            <a
              href="#reviews"
              className="mt-2 inline-flex items-center gap-2 text-xs opacity-80 hover:opacity-100"
            >
              <StarRating
                value={summary.average}
                size={13}
                className="text-[var(--color-brand-maroon)]"
              />
              <span>
                {summary.average.toFixed(1)} · {t("count", { count: summary.count })}
              </span>
            </a>
          ) : null}

          <div className="mt-5">
            <ProductPurchase product={product} />
          </div>

          {/* Description and the data sheet, as two tabs. Renders nothing when the product
              has neither, which is most of the catalogue until EchoDesk is filled in. */}
          <ProductInfoTabs description={description} attributes={product.attributes} />

          <div className="mt-8">
            {/* Secondary details collapse to keep the PDP scannable. */}
            {product.howToUse || product.whatsInside || product.aftercare ? (
              <div className="border-t border-black/10">
                {product.howToUse ? (
                  <ProductAccordion title={tProduct("howToUse")}>
                    <p className="max-w-prose text-sm leading-relaxed opacity-85">
                      {product.howToUse}
                    </p>
                  </ProductAccordion>
                ) : null}
                {product.whatsInside ? (
                  <ProductAccordion title={tProduct("whatsInside")}>
                    <p className="max-w-prose text-sm leading-relaxed opacity-85">
                      {product.whatsInside}
                    </p>
                  </ProductAccordion>
                ) : null}
                {product.aftercare ? (
                  <ProductAccordion title={tProduct("aftercare")}>
                    <p className="max-w-prose text-sm leading-relaxed opacity-85">
                      {product.aftercare}
                    </p>
                  </ProductAccordion>
                ) : null}
              </div>
            ) : null}
          </div>

          <PdpAssurance productTitle={product.title} />
        </div>
      </div>

      <FrequentlyBoughtTogether product={product} related={related} />
      </ProductSelection>

      <Reviews handle={handle} product={product} />
      <RelatedProducts products={related} />

      <div className="container-shop mt-12">
        <RecentlyViewedRail excludeHandle={handle} />
      </div>

      <TrackRecentlyViewed product={product} />
      <TrackViewItem product={product} />
    </article>
  );
}
