"use client";

import { usePathname } from "@/lib/i18n/routing";
import { TrustStrip } from "@/components/homepage/TrustStrip";

/**
 * The delivery / returns / payment strip at the top of the footer. A product page already has
 * the same three lines in its own card beside the photo, so there the footer's copy is only a
 * third repetition on one screen's worth of scrolling and is left out.
 */
export function FooterTrust() {
  const onProductPage = usePathname().startsWith("/products/");
  if (onProductPage) return null;
  return (
    <>
      <TrustStrip tone="dark" />
      <div className="my-10 border-t border-white/10" />
    </>
  );
}
