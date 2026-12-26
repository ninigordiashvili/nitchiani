"use client";

import { Minus, Plus } from "lucide-react";
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import type { Product } from "@/lib/shopify/types";
import { useCart } from "@/lib/cart/store";
import { useSoldOut } from "@/lib/cart/sold-out";
import { useSelection } from "./ProductSelection";
import { trackEvent } from "@/lib/analytics/ga";
import { gaItem } from "@/lib/analytics/items";
import { clampToStock, isAtStockLimit, lowStockCount } from "@/lib/cart/stock";
import { AddToCartButton } from "./AddToCartButton";
import { ComingSoonNotice, LowStockNotice } from "./LowStockNotice";
import { PriceDisplay } from "./PriceDisplay";
import { StickyAddToCart } from "./StickyAddToCart";
import { SizeGuideButton } from "./SizeGuideButton";
import { hasSizeGuideOption, VariantPicker } from "./VariantPicker";
import { purchaseFacts } from "@/lib/products/purchase-facts";

/**
 * Owns the selected variant + quantity on a PDP. Composes price + picker + qty stepper +
 * add-to-bag so they all stay in sync when the user picks a different size/color/length.
 *
 * Also renders the mobile sticky CTA, which mirrors the same selected variant and quantity
 * and only shows when the inline button has scrolled out of view.
 *
 * Picker self-hides for single-SKU products (the price + qty + Add to bag still render).
 */
export function ProductPurchase({
  product,
  showSizeGuide = true,
  compact = false,
}: {
  product: Product;
  showSizeGuide?: boolean;
  /**
   * Quick view: price, choice and buy button, nothing else.
   *
   * The sheet is sized to its photo; the SKU row is left to the product page, one tap away. Without this the panel outgrew the photo and had to scroll.
   */
  compact?: boolean;
}) {
  const t = useTranslations("product");
  const cart = useCart();
  const tNav = useTranslations("nav");
  const { selected, select } = useSelection();
  const [requested, setQuantity] = useState(1);
  const knownSoldOut = useSoldOut();
  const lowStock =
    selected.availableForSale && !knownSoldOut(product.handle)
      ? lowStockCount(selected.quantityAvailable)
      : null;
  // The stepper's ceiling is what the bag can still take, not the raw stock: with 1 left and
  // 1 already in the bag, there's nothing more to choose.
  const room = cart.canAdd(selected.id, selected.quantityAvailable);
  const stepMax = Number.isFinite(room) ? Math.max(1, room) : undefined;

  const quantity = clampToStock(requested, stepMax);
  const inlineCtaRef = useRef<HTMLDivElement>(null);
  const facts = compact ? [] : purchaseFacts(product, selected).filter((fact) => fact.key !== "texture");

  return (
    <div className={compact ? "space-y-3.5" : "space-y-5"}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5">
        <PriceDisplay price={selected.price} compareAt={selected.compareAtPrice} size="lg" />
        {facts.length > 0 ? (
          <dl aria-label={t("specifications")} className="flex min-w-0 flex-wrap items-baseline gap-y-1 text-sm font-semibold text-[var(--text-primary)]">
            {facts.map((fact, index) => (
              <div key={fact.key} className="flex min-w-0 items-baseline">
                {index > 0 ? <span aria-hidden="true" className="mx-2 opacity-60">·</span> : null}
                <dt className="sr-only">{fact.label}</dt>
                <dd className="m-0 break-words">{fact.key === "pack-count" ? `${fact.label}: ${fact.value}` : fact.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
      </div>

      <VariantPicker
        product={product}
        selectedVariant={selected}
        onSelect={(variant) => {
          // Only a shopper's own tap reaches here — the URL and gallery sync set `selected`
          // directly, so they are not counted as a choice.
          if (variant.id !== selected.id) {
            trackEvent("select_variant", { items: [gaItem(product, variant)] });
          }
          select(variant);
        }}
      />

      {/* The Size guide link, when the product has a length to choose. The merchant's own code
          used to share this line; it moved to the "Product details" tab, since the shade code
          under each swatch already says which one this is. Hidden in quick view. */}
      {!compact && showSizeGuide && hasSizeGuideOption(product) ? (
        <div className="-mt-1 flex justify-end">
          <SizeGuideButton />
        </div>
      ) : null}

      {selected.comingSoon ? <ComingSoonNotice /> : null}
      {lowStock !== null ? <LowStockNotice count={lowStock} /> : null}

      <div ref={inlineCtaRef} className="flex items-stretch gap-3">
        <div className="flex min-h-12 items-center rounded-full border border-black/15">
          <button
            type="button"
            aria-label={tNav("decreaseQuantity")}
            disabled={quantity <= 1}
            onClick={() => setQuantity(Math.max(1, quantity - 1))}
            className="flex h-full min-w-11 cursor-pointer items-center justify-center px-3 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Minus size={14} />
          </button>
          <span className="min-w-[2rem] text-center text-sm tabular-nums">
            {quantity}
          </span>
          <button
            type="button"
            aria-label={tNav("increaseQuantity")}
            onClick={() => setQuantity(clampToStock(quantity + 1, stepMax))}
            disabled={isAtStockLimit(quantity, stepMax)}
            className="flex h-full min-w-11 cursor-pointer items-center justify-center px-3 disabled:cursor-not-allowed disabled:opacity-30"
          >
            <Plus size={14} />
          </button>
        </div>
        <div className="flex-1">
          <AddToCartButton product={product} variant={selected} quantity={quantity} />
        </div>
      </div>

      <StickyAddToCart
        product={product}
        variant={selected}
        quantity={quantity}
        inlineCtaRef={inlineCtaRef}
      />
    </div>
  );
}
