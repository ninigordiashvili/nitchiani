"use client";

import { useSelection } from "./ProductSelection";
import { Check } from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useAddedToast } from "@/lib/cart/use-added-toast";
import { useCart } from "@/lib/cart/store";
import { Link } from "@/lib/i18n/routing";
import type { Locale } from "@/lib/i18n/config";
import { BLUR_DATA_URL, safeImageSrc } from "@/lib/images";
import { formatPrice } from "@/lib/money";
import type { Product } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";

/**
 * Classic Amazon-style "Frequently bought together" cross-sell. This product + up to 2 related
 * (all preselected); user can uncheck any to exclude. Tap "Add to bag" → loops the selected and
 * pushes each first-available variant into the cart.
 *
 * Source of "related" is the same data the PDP already passes to `RelatedProducts`. No new
 * fetching, no new data model — we just present them as a checkable bundle.
 *
 * Keep the primary item in sync with the selected colour and price.
 */
export function FrequentlyBoughtTogether({
  product,
  related,
}: {
  product: Product;
  related: Product[];
}) {
  const t = useTranslations("product");
  const addedToast = useAddedToast();
  const locale = useLocale() as Locale;
  const cart = useCart();

  const { selected: current, invalid } = useSelection();
  const choice = (p: Product) => p.id === product.id
    ? current
    : p.variants.find((v) => v.availableForSale) ?? p.variants[0];
  const items = [product, ...related.slice(0, 2)];
  // Need at least 2 products for the cross-sell to make sense — otherwise it's just the PDP again.
  const [selected, setSelected] = useState<Set<string>>(
    new Set(items.map((p) => p.handle)),
  );

  if (items.length < 2) return null;

  const toggle = (handle: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(handle)) next.delete(handle);
      else next.add(handle);
      return next;
    });
  };

  const selectedItems = items.filter((p) => selected.has(p.handle));
  const total = selectedItems.reduce((sum, p) => {
    const v = choice(p);
    return sum + Number.parseFloat(v?.price.amount ?? "0");
  }, 0);
  const currencyCode = items[0]?.variants[0]?.price.currencyCode ?? "GEL";
  const canAdd = selectedItems.length > 0 && selectedItems.every((item) => {
    const v = choice(item);
    return !(item.id === product.id && invalid) && v?.availableForSale && cart.canAdd(v.id, v.quantityAvailable) > 0;
  });

  const onAdd = () => {
    if (!canAdd) return;
    let added = 0;
    for (const p of selectedItems) {
      // Only a sellable variant, and only if one exists: a bundle must never quietly
      // slip a sold-out item into the bag alongside the ones the shopper picked.
      const v = choice(p);
      if (!v) continue;
      added += cart.addLine({
        variantId: v.id,
        hasOptions: p.variants.length > 1,
        productHandle: p.handle,
        productTitle: p.title,
        variantTitle: v.title,
        image: v.image ?? p.featuredImage,
        unitPrice: v.price,
        maxQuantity: v.quantityAvailable,
      });
    }
    addedToast(added > 0 ? t("addedToCart") : t("allInBag"));
  };

  return (
    <section className="container-shop mt-8">
      <p className="label-eyebrow mb-1.5">{t("frequentlyBoughtTogether")}</p>
      <h2 className="font-display mb-3 text-2xl tracking-tight sm:text-3xl">
        {t("fbtHeading")}
      </h2>

      <div className="rounded-lg border border-black/10 p-3.5 sm:p-5">
        <ul>
          {items.map((p, i) => {
            const isSelected = selected.has(p.handle);
            const variant = choice(p);
            const isThisItem = i === 0;
            return (
              <li
                key={p.handle}
                className={cn(
                  "flex items-center gap-3 py-2",
                  i > 0 && "border-t border-black/5",
                )}
              >
                {/* The box is 24px; the button around it is 44 by 44, so a thumb finds it without aim.
                    The negative margin keeps the row as tight as it was. */}
                <button
                  type="button"
                  onClick={() => toggle(p.handle)}
                  aria-pressed={isSelected}
                  aria-label={p.title}
                  className="-mx-2.5 flex h-11 w-11 flex-shrink-0 cursor-pointer items-center justify-center"
                >
                  <span
                    className={cn(
                      "flex h-6 w-6 items-center justify-center rounded border transition-colors",
                      isSelected
                        ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--surface)]"
                        : "border-black/30",
                    )}
                  >
                    {isSelected ? <Check size={15} strokeWidth={2.5} /> : null}
                  </span>
                </button>

                <Link
                  href={`/products/${p.handle}`}
                  className="relative h-12 w-12 flex-shrink-0 overflow-hidden rounded-md bg-white"
                >
                  <Image
                    src={safeImageSrc(p.featuredImage.url)}
                    alt={p.featuredImage.altText}
                    fill
                    sizes="48px"
                    placeholder="blur"
                    blurDataURL={BLUR_DATA_URL}
                    className="object-contain"
                  />
                </Link>

                <div className="min-w-0 flex-1">
                  <Link
                    href={`/products/${p.handle}`}
                    className="group flex min-h-11 items-center"
                  >
                    <p className="line-clamp-1 text-sm font-medium leading-tight">
                      <span className="underline-motion">{p.title}</span>
                    </p>
                  </Link>
                  {/* Which colour is going in, or the shopper cannot tell what the button adds. */}
                  {p.variants.length > 1 && variant && variant.title !== "Default Title" ? (
                    <span className="block truncate text-xs opacity-70">
                      {isThisItem ? `${t("fbtThisItem")} · ` : ""}
                      {variant.title}
                    </span>
                  ) : isThisItem ? (
                    <span className="text-xs opacity-60">{t("fbtThisItem")}</span>
                  ) : null}
                </div>

                <span className="flex-shrink-0 text-sm tabular-nums">
                  {formatPrice(variant?.price ?? p.priceRange.min, locale)}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-2 flex flex-col gap-2.5 border-t border-black/10 pt-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs opacity-60">{t("fbtTotal")}</p>
            <p className="font-display text-xl tabular-nums">
              {formatPrice({ amount: total.toFixed(2), currencyCode }, locale)}
            </p>
          </div>
          <button
            type="button"
            onClick={onAdd}
            disabled={!canAdd}
            className={cn(
              "btn-primary w-full sm:w-auto",
              !canAdd && "cursor-not-allowed opacity-50",
            )}
          >
            {t("fbtAdd", { count: selectedItems.length })}
          </button>
        </div>
      </div>
    </section>
  );
}
