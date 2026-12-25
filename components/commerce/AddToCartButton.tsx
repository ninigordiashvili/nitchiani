"use client";

import { useTranslations } from "next-intl";
import type { Product, ProductVariant } from "@/lib/shopify/types";
import { useCart } from "@/lib/cart/store";
import { useSoldOut } from "@/lib/cart/sold-out";
import { useAddedToast } from "@/lib/cart/use-added-toast";
import { useSelection } from "./ProductSelection";
import { cn } from "@/lib/utils";

export function AddToCartButton({
  product,
  variant,
  quantity = 1,
  className,
}: {
  product: Product;
  variant: ProductVariant;
  quantity?: number;
  className?: string;
}) {
  const t = useTranslations("product");
  const cart = useCart();
  const addedToast = useAddedToast();

  // Also sold out when this visit has already found it so — see lib/cart/sold-out.ts.
  const knownSoldOut = useSoldOut();
  const comingSoon = variant.comingSoon === true;
  const soldOut = comingSoon || !variant.availableForSale || knownSoldOut(product.handle);
  // How many more the bag can take. When it already holds every unit in stock, the button
  // says so instead of claiming to add one more that the bag would refuse.
  const room = cart.canAdd(variant.id, variant.quantityAvailable);
  const allInBag = !soldOut && room === 0;
  const { invalid } = useSelection();
  const disabled = invalid || soldOut || allInBag;

  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => {
        const added = cart.addLine({
          variantId: variant.id,
          productHandle: product.handle,
          productTitle: product.title,
          variantTitle: variant.title,
          hasOptions: product.variants.length > 1,
          image: variant.image ?? product.featuredImage,
          unitPrice: variant.price,
          maxQuantity: variant.quantityAvailable,
          quantity,
        });
        // Adding is otherwise invisible: the drawer doesn't open and the quick-view sheet stays
        // where it is (the bar and the inline button behave alike). The toast is the confirmation —
        // so it says what really happened, never "added" when the bag was already full, and
        // it carries a way into the bag (see use-added-toast).
        if (added === 0) {
          addedToast(t("allInBag"));
          return;
        }
        addedToast(added < quantity ? t("addedPartly", { count: added }) : t("addedToCart"));
      }}
      className={cn("btn-primary w-full", disabled && "opacity-50 cursor-not-allowed", className)}
    >
      {invalid ? t("chooseOption") : comingSoon ? t("comingSoon") : soldOut ? t("outOfStock") : allInBag ? t("inBagMax") : t("addToCart")}
    </button>
  );
}
