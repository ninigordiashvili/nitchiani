import { BUSINESS, PICKUP_STREET } from "@/lib/business";
import { RETURN_POLICY, SITE_URL } from "@/lib/seo";
import type { Locale } from "@/lib/i18n/config";

/**
 * Site-wide structured data, emitted once per page from the locale layout.
 *
 * - `HairSalon` (a `LocalBusiness` subtype) is the single business entity: it doubles as the
 *   brand node Google needs for a knowledge panel (name, logo, social profiles) AND the local
 *   node that powers Maps / "braids near me" / local-pack results for the physical Tbilisi
 *   studio. Using one well-formed node beats two thin, competing ones.
 * - `WebSite` declares the site name for sitelinks. No `SearchAction` — search is a client-side
 *   overlay with no canonical results URL, and pointing the box at a dead endpoint hurts.
 *
 * Both render as non-hydrating server `<script>` tags (no client cost).
 */
export function SiteJsonLd({ locale }: { locale: Locale }) {
  const instagram = process.env.NEXT_PUBLIC_INSTAGRAM_HANDLE ?? "Nitchiani.shop";
  const whatsapp = process.env.NEXT_PUBLIC_WHATSAPP_NUMBER ?? "995579370374";


  const business = {
    "@context": "https://schema.org",
    // `OnlineStore`, not `HairSalon`. The salon type told Google this was a place you visit
    // for a service, which is what the shop used to be and no longer is — it surfaced the
    // brand against "hair salon Tbilisi" instead of against people shopping for hair.
    "@type": "OnlineStore",
    "@id": `${SITE_URL}/#business`,
    name: "Nitchiani",
    url: SITE_URL,
    logo: `${SITE_URL}/icon.png`,
    image: `${SITE_URL}/icon.png`,
    email: BUSINESS.email,
    telephone: `+${whatsapp}`,
    priceRange: "₾₾",
    address: {
      "@type": "PostalAddress",
      addressLocality: "Tbilisi",
      addressCountry: "GE",
      streetAddress: PICKUP_STREET.en,
    },
    // The whole country: couriers deliver nationwide, and "Tbilisi" quietly told Google not
    // to show the shop to anyone outside it.
    areaServed: "GE",
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer service",
      telephone: `+${whatsapp}`,
      email: BUSINESS.email,
      availableLanguage: ["Georgian", "English"],
      areaServed: "GE",
    },
    hasMerchantReturnPolicy: RETURN_POLICY,
    knowsAbout: [
      "synthetic braiding hair",
      "clip-in braids",
      "afro curls",
      "hair care",
      "satin bonnets",
      "durags",
    ],
    // The brand, not the shop: the online shop opened in 2026, the brand has traded since 2021.
    foundingDate: "2021",
    sameAs: [`https://instagram.com/${instagram}`, BUSINESS.facebookUrl],
  };

  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "Nitchiani",
    url: SITE_URL,
    inLanguage: locale === "ka" ? "ka-GE" : "en-US",
    publisher: { "@id": `${SITE_URL}/#business` },
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(business) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(website) }}
      />
    </>
  );
}
