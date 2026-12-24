"use client";

import Image from "next/image";
import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useState, type RefObject } from "react";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { BLUR_DATA_URL, safeImageSrc } from "@/lib/images";
import { useCart } from "@/lib/cart/store";
import { useOverlays } from "@/lib/ui/overlays";
import { CountBadge } from "@/components/layout/CountBadge";
import { AddToCartButton } from "./AddToCartButton";
import { PriceDisplay } from "./PriceDisplay";

/**
 * Mobile-only sticky purchase bar on the PDP. Slides in once the inline Add-to-bag
 * button scrolls out of view, slides out when it's back on-screen — never two CTAs at once.
 *
 * While visible, it raises `pdpCtaActive` in the overlays store so BottomNav steps aside;
 * on a product page the next action is purchase, not navigation.
 *
 * Because it displaces that nav, it has to carry the bag itself once the bag holds something.
 * Otherwise this bar is the only thing anchored to the bottom of a PDP, the header has
 * scrolled away above it, and a shopper who has just added an item has nothing on screen to
 * tap to see it — which is exactly the dead end a customer reported.
 */
export function StickyAddToCart({
  product,
  variant,
  quantity = 1,
  inlineCtaRef,
}: {
  product: Product;
  variant: ProductVariant;
  quantity?: number;
  inlineCtaRef: RefObject<HTMLDivElement | null>;
}) {
  const { setPdpCtaActive } = useOverlays();
  const t = useTranslations("nav");
  const cart = useCart();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const target = inlineCtaRef.current;
    if (!target) return;
    const io = new IntersectionObserver(
      ([entry]) => setVisible(!entry.isIntersecting),
      // The bottom 88px of the screen is where this bar (or the tab bar it replaces) floats, so
      // the inline button only counts as on screen while some of it is *above* that line.
      // A button half-hidden behind the bar is not usable, and showing both at once — which
      // a percentage margin allowed — put two Add buttons on screen together. Now one takes
      // over exactly when the other stops being reachable, and never overlaps it.
      { threshold: 0, rootMargin: "0px 0px -88px 0px" },
    );
    io.observe(target);
    return () => io.disconnect();
  }, [inlineCtaRef]);

  useEffect(() => {
    setPdpCtaActive(visible);
    return () => setPdpCtaActive(false);
  }, [visible, setPdpCtaActive]);

  return (
    // A floating glass card, inset from the edges like the tab bar it stands in for.
    <div
      aria-hidden={!visible}
      inert={!visible}
      className="pointer-events-none px-3 sm:hidden"
      style={{
        position: "fixed",
        left: 0,
        right: 0,
        bottom: 0,
        zIndex: 35,
        paddingBottom: "calc(env(safe-area-inset-bottom) + 10px)",
        transform: visible ? "translateY(0)" : "translateY(calc(100% + 16px))",
        transition: "transform 0.25s var(--ease-brand)",
        willChange: "transform",
      }}
    >
      <div
        className="pointer-events-auto mx-auto max-w-md rounded-3xl border"
        style={{
          background: "color-mix(in oklab, var(--surface) 97%, transparent)",
          backdropFilter: "blur(24px) saturate(1.5)",
          WebkitBackdropFilter: "blur(24px) saturate(1.5)",
          borderColor: "rgba(255,255,255,0.65)",
          boxShadow: "0 8px 28px -8px rgba(13,13,13,0.28), 0 1px 0 rgba(255,255,255,0.7) inset",
          pointerEvents: visible ? "auto" : "none",
        }}
      >
      <div className="flex items-center gap-2.5 p-2.5">
        {/* The photo is the first thing to go on a narrow phone: the price, the bag and the
            button are what the bar is for, and none of them should be squeezed to make room. */}
        <div className="relative hidden h-12 w-10 flex-shrink-0 overflow-hidden rounded-md bg-white min-[390px]:block">
          <Image
            src={safeImageSrc(variant.image?.url ?? product.featuredImage.url)}
            alt={variant.image?.altText ?? product.featuredImage.altText}
            fill
            sizes="40px"
            placeholder="blur"
            blurDataURL={BLUR_DATA_URL}
            className="object-contain"
          />
        </div>
        <div className="flex max-w-[6.5rem] min-w-[3.5rem] flex-shrink-0 flex-col">
          <span className="line-clamp-1 text-xs font-medium leading-tight">
            {product.title}
          </span>
          <PriceDisplay price={variant.price} compareAt={variant.compareAtPrice} size="sm" />
        </div>
        {/* Only once there is something to look at — an empty bag here would be a dead
            control competing with the one button that matters. */}
        {cart.totalQuantity > 0 ? (
          <button
            type="button"
            onClick={() => cart.setOpen(true)}
            aria-label={t("cart")}
            className="relative flex h-10 w-10 flex-shrink-0 cursor-pointer items-center justify-center rounded-full border"
            style={{
              borderColor: "var(--border-soft)",
              color: "var(--color-brand-maroon)",
            }}
          >
            <ShoppingBag size={18} />
            <CountBadge count={cart.totalQuantity} className="-top-1 -right-1" motion="pulse" />
          </button>
        ) : null}
        <AddToCartButton
          product={product}
          variant={variant}
          quantity={quantity}
          className="min-h-11 min-w-0 flex-1 rounded-3xl px-3 py-2 text-center text-xs leading-tight tracking-wide"
        />
      </div>
      </div>
    </div>
  );
}
