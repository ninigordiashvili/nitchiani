import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n/config";
import { ProductPageView, productMetadata } from "../../ProductPageView";

/**
 * One colour of a product, at an address of its own: `/products/<handle>/c/<variant>`.
 *
 * The product page is cached and cannot see a `?variant=` query, so a link shared with a
 * query showed every messenger the default colour's picture. Here the colour is in the path,
 * so the page — and the preview image and title in its metadata — is that colour's, and it
 * is cached per colour like any other page. It is the same page otherwise: the shopper can
 * still pick another colour, and the address follows.
 */
export const revalidate = 300;

export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; handle: string; variant: string }>;
}): Promise<Metadata> {
  const { locale, handle, variant } = await params;
  return productMetadata(locale, handle, decodeURIComponent(variant));
}

export default async function ProductColourPage({
  params,
}: {
  params: Promise<{ locale: Locale; handle: string; variant: string }>;
}) {
  const { locale, handle, variant } = await params;
  return <ProductPageView locale={locale} handle={handle} variantId={decodeURIComponent(variant)} />;
}
