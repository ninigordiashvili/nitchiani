"use client";

import Image from "next/image";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { createPortal } from "react-dom";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";
import { isSatinType, satinSwatch, shadeCode, swatchFor } from "@/lib/swatches";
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
  const [tip, setTip] = useState<{ text: string; x: number; bottom: number } | null>(null);
  const showTip = (el: HTMLElement, text: string) => {
    const r = el.getBoundingClientRect();
    setTip({ text, x: r.left + r.width / 2, bottom: window.innerHeight - r.top + 8 });
  };
  if (
    product.options.length === 0 ||
    (product.options.length === 1 && product.options[0].values.length <= 1)
  ) {
    return null;
  }

  return (
    <div className="flex flex-wrap gap-x-4 gap-y-5">
      {tip && typeof document !== "undefined"
        ? createPortal(
            <span
              role="tooltip"
              className="pointer-events-none fixed z-[1000] w-max max-w-[14rem] -translate-x-1/2 rounded bg-[var(--text-primary)] px-2 py-1 text-center text-xs leading-snug text-[var(--surface)]"
              style={{ left: `clamp(7.5rem, ${tip.x}px, calc(100vw - 7.5rem))`, bottom: tip.bottom }}
            >
              {tip.text}
            </span>,
            document.body,
          )
        : null}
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
              </p>
            </div>
            <div
              className={
                COLOR_OPTION_RE.test(option.name)
                  ? "grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-x-1 gap-y-3"
                  : "flex flex-wrap gap-2"
              }
            >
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
                //
                // Durags and bonnets are the exception: their photo is a hairline or a model's
                // face, so the swatch is the satin colour itself.
                const satin = isColor && isSatinType(product.productTypeHandle) ? satinSwatch(value) : null;
                const photo = isColor && !satin ? variantForValue?.image : undefined;
                const swatch = isColor ? (satin ?? swatchFor(value)) : null;
                if (photo || swatch) {
                  const code = shadeCode(variantForValue?.sku);
                  return (
                    <button
                      key={value}
                      type="button"
                      disabled={!isAvailable && !comingSoon}
                      onClick={() => variantForValue && onSelect(variantForValue)}
                      onMouseEnter={(e) => showTip(e.currentTarget, `${value}${code ? ` · ${code}` : ""}`)}
                      onMouseLeave={() => setTip(null)}
                      onBlur={() => setTip(null)}
                      aria-pressed={isSelected}
                      aria-label={code ? `${value} · ${code}` : value}
                      className={cn(
                        "group relative flex cursor-pointer flex-col items-center gap-1 disabled:cursor-not-allowed",
                        "w-full min-w-0 outline-none",
                      )}
                    >
                      <span
                        className={cn(
                          "relative block h-9 w-9 rounded-full border border-black/20 transition-shadow",
                          isSelected && "ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--surface)]",
                          !isSelected && "group-focus-visible:ring-2 group-focus-visible:ring-[var(--text-primary)]/50 group-focus-visible:ring-offset-2 group-focus-visible:ring-offset-[var(--surface)]",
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
                      {/* The name and shade code are shown on hover in a portal on <body>, positioned
                          from the swatch's rect: inside the modal the right-hand panel scrolls and
                          clips anything absolutely positioned, so the label was cut off and made
                          it scroll. */}
                      {/* Always visible, so the code is readable on a phone where there is no
                          hover. Wraps rather than truncates: codes like "T10/14" are the point.
                          Satin shades say their name instead: the SKU suffix there is an English
                          word ("BLACK"), which on the Georgian site is just English, and it
                          cannot tell the two blues apart. */}
                      <span
                        className={cn(
                          "flex w-full min-w-0 flex-col items-center overflow-hidden text-center leading-snug",
                          isSelected ? "font-medium text-[var(--text-primary)]" : "text-[var(--text-primary)]/75",
                          !isAvailable && !comingSoon && "line-through opacity-60",
                        )}
                      >
                        {/* The colour's name first, so nobody has to know that "1B" is black; the
                            code stays underneath for those who order by it. */}
                        <span className="line-clamp-2 max-w-full pb-0.5 text-xs [overflow-wrap:break-word]">{value.split(" / ")[0].split(" (")[0]}</span>
                        {!satin && code && !value.includes(code) ? (
                          <span className="break-all text-[11px] opacity-65">{code}</span>
                        ) : null}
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
                      <span className="mt-0.5 text-[11px] font-medium uppercase tracking-wide opacity-80">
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
