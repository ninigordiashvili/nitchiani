import type { Metadata } from "next";
import type { Locale } from "@/lib/i18n/config";
import { ProductPageView, productMetadata } from "./ProductPageView";

/**
 * Rendered on first visit, then served from cache and refreshed every 5 minutes — the same
 * window as the EchoDesk data it shows. It used to render on every request, which made each
 * visit wait for the server. Prices and stock are checked again at checkout regardless.
 */
export const revalidate = 300;

/** None at build time; each page is built on its first visit and cached from then on. */
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale; handle: string }>;
}): Promise<Metadata> {
  const { locale, handle } = await params;
  return productMetadata(locale, handle);
}

export default async function ProductPage({
  params,
}: {
  params: Promise<{ locale: Locale; handle: string }>;
}) {
  const { locale, handle } = await params;
  return <ProductPageView locale={locale} handle={handle} />;
}
