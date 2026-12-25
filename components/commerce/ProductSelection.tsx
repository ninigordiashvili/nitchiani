"use client";

import { createContext, useContext, useState, type ReactNode } from "react";
import { variantKey } from "@/lib/products/variant-key";
import { useUrlQuery } from "@/lib/ui/use-url-query";
import type { Product, ProductVariant } from "@/lib/shopify/types";

type Choice = {
  selected: ProductVariant;
  invalid: boolean;
  select: (variant: ProductVariant) => void;
  photo: string | undefined;
  browse: (url: string) => void;
};

const Selection = createContext<Choice | null>(null);
export function useSelection() {
  const choice = useContext(Selection);
  if (!choice) throw new Error("Product selection provider missing");
  return choice;
}
export { variantKey };

// Only a shopper action writes the URL. Reading a shared link, hydration and
// back/forward must never publish a default colour back to the address bar.
export function ProductSelection({
  product,
  syncUrl = false,
  initialVariant,
  children,
}: {
  product: Product;
  syncUrl?: boolean;
  /** The colour the page was opened on by its own address (`/c/<variant>`). A `?variant=` the
   *  shopper picks afterwards takes over. */
  initialVariant?: string;
  children: ReactNode;
}) {
  const query = useUrlQuery();
  const [local, setLocal] = useState<string | null>(() => {
    const preview = product.variants.find((v) => v.id === product.previewVariantId);
    return preview ? variantKey(preview) : null;
  });
  // The colour the shopper chose on this page. The address bar follows it (see `select`), but the
  // choice is held here too, so the page does not depend on reading its own address back.
  const [picked, setPicked] = useState<string | null>(null);
  const [extra, setExtra] = useState<{ id: string; url: string } | null>(null);
  const wanted = syncUrl ? (picked ?? query.get("variant") ?? initialVariant ?? null) : local;
  const match = product.variants.find((v) => variantKey(v) === wanted);
  const selected = match ?? product.variants.find((v) => v.availableForSale) ?? product.variants[0];
  const invalid = !!wanted && !match && product.variants.length > 1;
  function select(v: ProductVariant) {
    setExtra(null);
    if (syncUrl) {
      const key = variantKey(v);
      setPicked(key);
      // The address becomes the colour's own (`…/c/<variant>`), the same one the Share button
      // builds. Copying the link from the browser's address bar or its own Share menu then
      // sends this colour, and the preview a messenger builds from it shows this colour too —
      // a `?variant=` query could do the first but never the second.
      if (product.variants.length > 1) {
        const base = window.location.pathname.replace(/\/c\/[^/]+\/?$/, "").replace(/\/$/, "");
        const params = new URLSearchParams(window.location.search);
        params.delete("variant");
        const qs = params.toString();
        window.history.replaceState(
          window.history.state,
          "",
          `${base}/c/${encodeURIComponent(key)}${qs ? `?${qs}` : ""}`,
        );
      }
    } else setLocal(variantKey(v));
  }
  function browse(url: string) {
    const choices = product.variants.filter((v) => v.image?.url === url);
    const exact =
      choices.find((v) => v.id === selected.id) ??
      choices.find((v) => v.availableForSale) ??
      choices[0];
    if (exact) select(exact);
    else setExtra({ id: selected.id, url });
  }
  const photo = extra?.id === selected.id ? extra.url : selected.image?.url;
  return (
    <Selection.Provider value={{ selected, invalid, select, photo, browse }}>
      {children}
    </Selection.Provider>
  );
}
