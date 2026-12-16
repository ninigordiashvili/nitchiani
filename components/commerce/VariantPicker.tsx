"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";
import { shadeCode, swatchFor } from "@/lib/swatches";
import { variantForOption } from "@/lib/variants";

const COLOR_OPTION_RE = /^(colou?r|ფერი)$/i;
/** Option names a Size guide applies to. */
const SIZE_GUIDE_OPTION_RE = /^(size|length|ზომა|სიგრძე)$/i;

/** Whether the product has a length/size choice, i.e. whether a Size guide is worth offering. */
export function hasSizeGuideOption(product: Product): boolean {
  return product.options.some((o) => SIZE_GUIDE_OPTION_RE.test(o.name));
}


/**
 * Renders one row of pill-style chips per option group (Color / Size / Length / etc.).
 * - Selected chip is filled teal-black.
 * - Sold-out variants render strikethrough + disabled; ones the merchant switched off render
 *   selectable with a "coming soon" caption (the add button then says so too).
 * - Single-SKU products (no options or single value) render nothing — the picker self-hides.
 */
export function VariantPicker({
  product,
  selectedVariant,
  onSelect,
}: {
  product: Product;
  selectedVariant: ProductVariant;
  onSelect: (variant: ProductVariant) => void;
}) {
  const t = useTranslations("product");
  // Length and weight go together — a 26 cm bundle is the 200 g one, a 60 cm bundle the 300 g
  // one — so they are marked and un-marked as a pair. Picking a value in one already brings
  // the other with it, because they belong to the same variant. The extra here is the way out:
  // when a product has a single length and a single weight there is nothing else to switch to,
  // so tapping either chip again clears both, and tapping again marks both. The variant, and
  // so the bag line, are unchanged; it is only the marking that clears.
  const [paired, setPaired] = useState(true);
  if (
    product.options.length === 0 ||
    (product.options.length === 1 && product.options[0].values.length <= 1)
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-5">
      {product.options.map((option) => {
        const onlyOne = option.values.length === 1 && !COLOR_OPTION_RE.test(option.name);
        const unmarked = onlyOne && !paired;
        const selectedValue = unmarked
          ? undefined
          : selectedVariant.selectedOptions.find((o) => o.name === option.name)?.value;

        return (
          <div key={option.name} className={COLOR_OPTION_RE.test(option.name) ? "basis-full" : undefined}>
            <div className="mb-2 flex items-center justify-between gap-3">
              <p className="label-eyebrow">
                {option.name}
                {/* The chosen value is named in the heading for shades only, where the swatch alone
                    does not say which one it is. A length or weight chip already shows its own
                    number, so repeating it up here is noise. */}
                {selectedValue && COLOR_OPTION_RE.test(option.name) ? (
                  <span className="ml-2 normal-case tracking-normal text-[var(--color-brand-ink)]">
                    · {selectedValue}
                    {shadeCode(selectedVariant.sku) ? ` · ${shadeCode(selectedVariant.sku)}` : ""}
                  </span>
                ) : null}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {option.values.map((value) => {
                const variantForValue = variantForOption(
                  product.variants, selectedVariant, option.name, value,
                );
                const isSelected = selectedValue === value;
                const isAvailable = variantForValue?.availableForSale ?? false;
                const comingSoon = variantForValue?.comingSoon === true;

                const isColor = COLOR_OPTION_RE.test(option.name);
                // The variant's own photo, zoomed in until it is just the hair, is the most
                // honest swatch; a flat colour is the fallback for a shade with no photo.
                const photo = isColor ? variantForValue?.image : undefined;
                const swatch = isColor ? swatchFor(value) : null;
                if (photo || swatch) {
                  const code = shadeCode(variantForValue?.sku);
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={!isAvailable && !comingSoon}
                      onClick={() => variantForValue && onSelect(variantForValue)}
                      aria-pressed={isSelected}
                      aria-label={code ? `${value} · ${code}` : value}
                      className="group relative flex w-14 cursor-pointer flex-col items-center gap-1 disabled:cursor-not-allowed"
                    >
                      <span
                        className={cn(
                          "relative block h-9 w-9 rounded-full border border-black/20 transition-shadow",
                          isSelected && "ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface)]",
                          !isAvailable && !comingSoon && "opacity-40",
                        )}
                        style={photo ? undefined : { background: swatch ?? undefined }}
                      >
                        {photo ? (
                          <span className="relative block h-full w-full overflow-hidden rounded-full">
                            <Image
                              src={photo.url}
                              alt=""
                              fill
                              sizes="36px"
                              className="origin-center scale-[2.4] object-cover"
                            />
                          </span>
                        ) : null}
                        {!isAvailable && !comingSoon ? (
                          <span aria-hidden="true" className="absolute inset-0 block rounded-full bg-[linear-gradient(135deg,transparent_47%,rgba(0,0,0,0.55)_47%,rgba(0,0,0,0.55)_53%,transparent_53%)]" />
                        ) : null}
                      </span>
                      {/* Name and shade code on hover, keyboard focus or touch-and-hold. */}
                      <span
                        role="tooltip"
                        className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-[var(--text-primary)] px-2 py-1 text-xs text-[var(--surface)] group-hover:block group-focus-visible:block"
                      >
                        {value}
                        {code ? ` · ${code}` : ""}
                      </span>
                      {/* Always visible, so the code is readable on a phone where there is no
                          hover. Wraps rather than truncates: codes like "T10/14" are the point. */}
                      <span
                        className={cn(
                          "max-w-full break-all text-center text-[10px] leading-tight",
                          isSelected ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-primary)]/60",
                          !isAvailable && !comingSoon && "line-through opacity-60",
                        )}
                      >
                        {code ?? value}
                      </span>
                    </button>
                  );
                }

                return (
                  <button
                    key={value}
                    type="button"
                    disabled={!isAvailable && !comingSoon}
                    onClick={() => {
                      if (onlyOne) {
                        setPaired((v) => !v);
                        return;
                      }
                      // Choosing something marks the pair again.
                      setPaired(true);
                      if (variantForValue) onSelect(variantForValue);
                    }}
                    aria-pressed={isSelected}
                    className={cn(
                      "min-w-[3.5rem] cursor-pointer rounded-full border px-4 py-2 text-sm transition-colors",
                      isSelected
                        ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--surface)]"
                        : "border-black/15 hover:border-black/40",
                      comingSoon && "flex flex-col items-center leading-tight opacity-70",
                      !isAvailable &&
                        !comingSoon &&
                        "cursor-not-allowed border-black/10 text-[var(--color-brand-silver-2)] line-through opacity-60 hover:border-black/10",
                    )}
                  >
                    {value}
                    {comingSoon ? (
                      <span className="mt-0.5 text-[10px] font-medium uppercase tracking-wide opacity-80">
                        {t("comingSoon")}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
