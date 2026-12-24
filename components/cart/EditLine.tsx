"use client";

import { Select } from "@/components/ui/Select";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getWishlistProductsAction } from "@/app/actions/wishlist";
import { useCart, type LocalCartLine } from "@/lib/cart/store";
import type { Locale } from "@/lib/i18n/config";
import type { Product } from "@/lib/shopify/types";

// Coalesce drawer/cart-page and same-product requests, but refresh stock on later visits.
//
// Every line used to make its own server-action call, and Next runs server actions one after
// another, so a bag of five products waited for five round trips in a row (each one loading
// the catalogue) before the "Loading options" placeholders cleared. Lines that ask in the
// same moment are now sent as one call.
const productRequests = new Map<string, { expires: number; promise: Promise<Product | undefined> }>();
const pending = new Map<Locale, Map<string, Array<(p: Product | undefined) => void>>>();

function flush(locale: Locale) {
  const batch = pending.get(locale);
  pending.delete(locale);
  if (!batch) return;
  const handles = [...batch.keys()];
  getWishlistProductsAction(handles, locale).then(
    (products) => {
      for (const [handle, waiters] of batch) {
        const product = products.find((p) => p.handle === handle);
        waiters.forEach((w) => w(product));
      }
    },
    (error) => {
      for (const [handle, waiters] of batch) {
        productRequests.delete(`${locale}:${handle}`);
        waiters.forEach((w) => w(undefined));
      }
      console.error(error);
    },
  );
}

function fetchProduct(handle: string, locale: Locale) {
  const key = `${locale}:${handle}`;
  const cached = productRequests.get(key);
  if (cached && cached.expires > Date.now()) return cached.promise;
  const promise = new Promise<Product | undefined>((resolve) => {
    let batch = pending.get(locale);
    if (!batch) {
      batch = new Map();
      pending.set(locale, batch);
      setTimeout(() => flush(locale), 0);
    }
    const waiters = batch.get(handle) ?? [];
    waiters.push(resolve);
    batch.set(handle, waiters);
  });
  productRequests.set(key, { expires: Date.now() + 30_000, promise });
  return promise;
}

function optionLabel(variant: Product["variants"][number]) {
  return variant.selectedOptions.map((option) => option.value).filter(Boolean).join(" · ") || variant.title;
}

export function EditLine({ line, active = true }: { line: LocalCartLine; active?: boolean }) {
  const cart = useCart();
  const t = useTranslations("cart");
  const locale = useLocale() as Locale;
  const eligible = line.hasOptions !== false && !!line.variantTitle && line.variantTitle !== "Default Title";
  const [data, setData] = useState<Product>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [stockChanged, setStockChanged] = useState(false);

  useEffect(() => {
    if (!active || !eligible) return;
    let cancelled = false;
    setFailed(false);
    fetchProduct(line.productHandle, locale).then((product) => {
      if (cancelled) return;
      if (product) setData(product);
      else setFailed(true);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; };
  }, [active, eligible, line.productHandle, locale, retry]);

  const variants = data?.variants;
  const selected = variants?.find((v) => v.id === line.variantId);
  if (!eligible || (variants && (!selected || variants.length < 2))) {
    return line.variantTitle && line.variantTitle !== "Default Title"
      ? <p className="mt-1 text-xs opacity-60">{line.variantTitle}</p>
      : null;
  }

  return (
    <div className="my-1.5 w-fit min-w-[8rem] max-w-full">
      <Select
        appearance="cart"
        align="start"
        label={t("editVariant")}
        value={line.variantId}
        busy={!selected && !failed}
        disabled={!selected || failed}
        options={selected ? variants!.map((v) => {
          const soldOut = !v.availableForSale;
          const insufficient = cart.canAdd(v.id, v.quantityAvailable) < line.quantity;
          const disabled = v.id !== line.variantId && (soldOut || insufficient);
          return {
            value: v.id,
            label: `${optionLabel(v)}${disabled ? ` · ${t(soldOut ? "variantSoldOut" : "variantInsufficient")}` : ""}`,
            disabled,
          };
        }) : [{ value: line.variantId, label: line.variantTitle }]}
        onChange={(value) => {
          const v = variants?.find((v) => v.id === value);
          if (!v || v.id === line.variantId || !v.availableForSale) return;
          const changed = cart.replaceLine(line.variantId, {
            variantId: v.id,
            unitPrice: v.price,
            image: v.image ?? data!.featuredImage,
            variantTitle: optionLabel(v),
            maxQuantity: v.quantityAvailable,
          });
          setStockChanged(!changed);
        }}
      />
      {!selected && !failed && <p className="mt-1 text-xs opacity-60" role="status">{t("variantLoading")}</p>}
      {failed && <button type="button" className="mt-1 min-h-9 text-left text-xs underline underline-offset-4" onClick={() => { productRequests.delete(`${locale}:${line.productHandle}`); setRetry((v) => v + 1); }}>{t("variantRetry")}</button>}
      {stockChanged && <p role="status" className="mt-1 text-xs text-red-700">{t("variantInsufficient")}</p>}
    </div>
  );
}
