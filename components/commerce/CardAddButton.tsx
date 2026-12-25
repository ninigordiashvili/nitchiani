"use client";

import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCart } from "@/lib/cart/store";
import { useSoldOut } from "@/lib/cart/sold-out";
import { useQuickView } from "@/lib/ui/quick-view";
import { useAddedToast } from "@/lib/cart/use-added-toast";
import type { Product } from "@/lib/shopify/types";
import { cn } from "@/lib/utils";

/**
 * Plus button on a product card. Adds straight to the bag and confirms with a toast — the
 * card itself (image, title, price) is what opens the quick view, so the two gestures do
 * different things instead of both landing in the same sheet.
 *
 * On a pointer device it widens into a labelled pill while the card is hovered, so the
 * gesture names itself instead of leaving a bare "+" to be guessed at.
 *
 * Sold out disables it outright — EchoDesk rejects the whole order at checkout if the bag
 * holds more than it can ship, and the shopper should never get that far. More than one
 * variant defers to the sheet instead: picking the first colour or length for them is not a
 * shortcut, it's the wrong item in the bag. No product has variants today, so that branch
 * changes nothing now and stays correct when they do.
 *
 * stopPropagation + preventDefault so tapping doesn't also trigger the card's `<Link>`.
 */
export function CardAddButton({
  product,
  className,
}: {
  product: Product;
  className?: string;
}) {
  const t = useTranslations("product");
  const quickView = useQuickView();
  const cart = useCart();
  const addedToast = useAddedToast();

  // Prefer a variant that can actually be sold, so a product whose first colour is gone is
  // still buyable from the card.
  const variant = product.variants.find((v) => v.availableForSale) ?? product.variants[0];
  // `knownSoldOut` covers stock that ran out after this page was rendered — the listing is
  // cached for a few minutes, and the bag may already know better.
  const knownSoldOut = useSoldOut();
  const soldOut = !variant?.availableForSale || knownSoldOut(product.handle);
  // More than one variant is a genuine choice, so the sheet handles it. Sold out is not a
  // choice — the button refuses instead.
  const deferToSheet = !soldOut && product.variants.length > 1;
  // The bag already holds every unit in stock: say so, rather than toast "added" for an
  // add the bag refuses.
  const allInBag =
    !soldOut && !deferToSheet && !!variant && cart.canAdd(variant.id, variant.quantityAvailable) === 0;

  // Sold out expands too, to say so. A grey circle that does nothing on hover reads as a
  // broken button; "Out of stock" reads as the reason.
  const label = soldOut
    ? variant?.comingSoon
      ? t("comingSoon")
      : t("outOfStock")
    : allInBag
      ? t("inBagMax")
      : deferToSheet
        // Names what the tap does — it opens the sheet to pick a colour or size, rather than
        // adding one the shopper never chose.
        ? t("chooseOption")
        : t("addToCart");

  return (
    <button
      type="button"
      disabled={soldOut || allInBag}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (soldOut || allInBag || !variant) return;
        if (deferToSheet) {
          quickView.open(product);
          return;
        }
        const added = cart.addLine({
          variantId: variant.id,
          productHandle: product.handle,
          productTitle: product.title,
          variantTitle: variant.title,
          hasOptions: product.variants.length > 1,
          image: variant.image ?? product.featuredImage,
          unitPrice: variant.price,
          maxQuantity: variant.quantityAvailable,
          quantity: 1,
        });
        // The drawer deliberately stays shut, so the toast is the only sign it worked — and it
        // only claims an add that happened.
        addedToast(added > 0 ? t("addedToCart") : t("allInBag"));
      }}
      aria-label={label}
      className={cn(
        // No fixed width: 13px of padding either side of an 18px icon makes a 44px circle —
        // the size a thumb can hit without care —
        // and the label growing from zero is what turns it into a pill.
        "flex h-11 items-center justify-center overflow-hidden rounded-full px-[13px]",
        "bg-[var(--color-brand-ink)] text-[var(--color-brand-cream)]",
        soldOut ? "cursor-not-allowed opacity-40" : allInBag ? "cursor-default" : "cursor-pointer active:scale-95",
        "transition-transform",
        className,
      )}
    >
      {allInBag ? (
        <Check size={18} strokeWidth={2} className="shrink-0" />
      ) : (
        <Plus size={18} strokeWidth={1.8} className="shrink-0" />
      )}
      {/* Present in the DOM at every size so the button keeps one accessible name, and
          revealed by width rather than by mounting — an element that appears on hover can't
          animate, and the card would jump.

          Gated on `hover: hover` so it never fires on a touch screen, where a tap leaves a
          sticky hover state and the pill would stay open over the card after adding. */}
      <span
        className={cn(
          "max-w-0 whitespace-nowrap text-xs font-medium opacity-0",
          "transition-[max-width,opacity,margin] duration-300 ease-[var(--ease-brand)]",
          "[@media(hover:hover)]:group-hover:ml-1.5",
          "[@media(hover:hover)]:group-hover:max-w-[10rem]",
          "[@media(hover:hover)]:group-hover:opacity-100",
        )}
      >
        {label}
      </span>
    </button>
  );
}
