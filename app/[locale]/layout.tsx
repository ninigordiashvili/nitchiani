import type { Metadata } from "next";
import Script from "next/script";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { manrope, notoSansGeorgian, notoSerifGeorgian, tenorSans } from "@/lib/fonts";
import { SiteJsonLd } from "@/components/seo/SiteJsonLd";
import { seoCopy } from "@/lib/seo-copy";
import { Analytics } from "@/components/analytics/Analytics";
import { MetaPixel } from "@/components/analytics/MetaPixel";
import { ogLocale } from "@/lib/seo";
import { BackButton } from "@/components/layout/BackButton";
import { CookieConsentBanner } from "@/components/layout/CookieConsentBanner";
import { Header } from "@/components/layout/Header";
import { Footer } from "@/components/layout/Footer";
import { PromoStrip } from "@/components/layout/PromoStrip";
import { ClosureStrip } from "@/components/layout/ClosureStrip";
import { getFreeShippingThreshold } from "@/lib/echodesk/shipping";
import { CartDrawer } from "@/components/layout/CartDrawer";
import { BottomNav } from "@/components/layout/BottomNav";
import { LocalePrompt } from "@/components/layout/LocalePrompt";
import { SkipToContent } from "@/components/layout/SkipToContent";
// import { ContactFloater } from "@/components/layout/ContactFloater";  // removed — EchoDesk chat owns the corner now
import { SearchOverlay } from "@/components/search/SearchOverlay";
import { QuickViewModal } from "@/components/commerce/QuickViewModal";
import { ChatWidgetPlacement } from "@/components/ui/ChatWidgetPlacement";
import { CartProvider } from "@/lib/cart/store";
import { CookieConsentProvider } from "@/lib/ui/cookie-consent";
import { CurrencyProvider } from "@/lib/currency/store";
import { RecentlyViewedProvider } from "@/lib/recently-viewed/store";
import { OverlaysProvider } from "@/lib/ui/overlays";
import { QuickViewProvider } from "@/lib/ui/quick-view";
import { ToastProvider } from "@/lib/ui/toast";
import { WishlistProvider } from "@/lib/wishlist/store";
import { isLocale, locales, type Locale } from "@/lib/i18n/config";

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  // Title and description live here rather than in the root layout so each language gets its
  // own. Before this the Georgian site carried the English title, which is the copy Google
  // showed to people searching in Georgian — the one audience the shop actually has.
  const { title, description } = seoCopy(locale);
  return {
    title: { default: title, template: "%s · Nitchiani" },
    description,
    // Default og:locale for every page. Pages that set their own `openGraph` re-spread
    // `ogLocale(locale)` (Next picks the deepest openGraph, it does not deep-merge).
    openGraph: { ...ogLocale(locale), title, description },
    // Card type only. Giving it a title and description here pinned the homepage copy to
    // every page — a product page's Twitter card advertised the shop's front door — because
    // child pages set `title`/`description`/`openGraph` and never `twitter`. Left out, Next
    // derives each page's card from its own title and description.
    twitter: { card: "summary_large_image" },
    // Search Console / Bing ownership, from env so the codes can be set on the host without a
    // deploy of new code; renders nothing while unset.
    verification: {
      google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
      other: process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION
        ? { "msvalidate.01": process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION }
        : undefined,
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  // Fetched once per render and handed to both places that advertise it, so the strip and the
  // cart bar can't quote different numbers — or a number the shop no longer honours.
  const freeShippingThreshold = await getFreeShippingThreshold(locale as Locale);

  return (
    <html
      lang={locale}
      className={`${manrope.variable} ${tenorSans.variable} ${notoSansGeorgian.variable} ${notoSerifGeorgian.variable}`}
      // UvpBanner's inline script marks this element before React hydrates, and the chat
      // placement sets a flag on it after — neither is server-rendered, and without this
      // React reports the difference as a hydration error.
      suppressHydrationWarning
    >
      <body>
        <SiteJsonLd locale={locale as Locale} />
        {/* Inside the consent provider — it reads the decision and stays silent until accepted. */}
        <NextIntlClientProvider locale={locale} messages={messages}>
          <CookieConsentProvider>
            <Analytics />
            <MetaPixel />
      <CurrencyProvider>
        <WishlistProvider>
          <RecentlyViewedProvider>
            <CartProvider>
              <QuickViewProvider>
                <ToastProvider>
                <OverlaysProvider>
                <div className="flex min-h-dvh flex-col">
                  <SkipToContent />
                  <PromoStrip freeShippingThreshold={freeShippingThreshold} />
                  <LocalePrompt />
                  <Header locale={locale as Locale} />
                  {/* `id="main"` is the skip-link target; `tabIndex={-1}` makes it programmatically
                      focusable without putting it in the natural tab order. `pb-20` reserves
                      space for the mobile BottomNav (hidden on sm+). */}
                  <main
                    id="main"
                    tabIndex={-1}
                    className="flex-1 pb-20 outline-none sm:pb-0"
                  >
                    {/* Under the header, not above it: the language prompt floats over the very top of
                        the page and would hide the notice. */}
                    <ClosureStrip />
                    <BackButton />
                    {children}
                  </main>
                  <Footer />
                  <CartDrawer
                    locale={locale as Locale}
                    freeShippingThreshold={freeShippingThreshold}
                  />
                  <SearchOverlay />
                  <QuickViewModal />
                  <BottomNav />
                  {/* <ContactFloater /> — removed; the EchoDesk chat button below owns
                      the bottom-right corner. Its WhatsApp / Instagram / email links now
                      live in the footer contact column. */}
                  <CookieConsentBanner />
                  {/* EchoDesk live chat. Injects its own fixed button (bottom-right,
                      z-index ~2.1e9) and an iframe against echodesk.ge — both origins
                      are allowlisted in the CSP in next.config.ts, so keep the two in
                      sync if the vendor ever changes hosts.

                      `lazyOnload`, not `afterInteractive`: the latter has Next emit a
                      `<link rel="preload" as="script">` for it, so a third-party chat loader
                      was opening a connection to another origin and spending 18 KB at high
                      priority, in the same breath as the two preloaded product photos the
                      page's LCP depends on. Nobody opens a support chat in the first second
                      of a page they have not read yet, so it waits for the load event and
                      the browser's idle time. `ChatWidgetPlacement` below is unaffected — it
                      flips a flag on <html> and lets CSS do the hiding, whenever the vendor's
                      launcher turns up. */}
                  <Script
                    src="https://echodesk.ge/widget.js?t=wgt_live_uiW4-k34AQvHTgKP2hzgFVDa8sA6icAz"
                    strategy="lazyOnload"
                  />
                  {/* Retracts the vendor's button while scrolling — it otherwise parks on the
                      product grid's wishlist heart and quick-view control. */}
                  <ChatWidgetPlacement />
                </div>
                </OverlaysProvider>
                </ToastProvider>
              </QuickViewProvider>
            </CartProvider>
          </RecentlyViewedProvider>
        </WishlistProvider>
      </CurrencyProvider>
          </CookieConsentProvider>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
