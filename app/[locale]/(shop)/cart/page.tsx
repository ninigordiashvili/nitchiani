"use client";

import { CheckoutLink } from "@/components/cart/CheckoutLink";
import { Minus, Plus, Trash2 } from "lucide-react";
import Image from "next/image";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/routing";
import { useCart } from "@/lib/cart/store";
import { isAtStockLimit } from "@/lib/cart/stock";
import { formatPrice } from "@/lib/money";
import type { Locale } from "@/lib/i18n/config";
import { BLUR_DATA_URL, safeImageSrc } from "@/lib/images";
import { CartUpsellRow } from "@/components/cart/CartUpsellRow";
import { ClearCartButton } from "@/components/cart/ClearCartButton";
import { EditLine } from "@/components/cart/EditLine";
import { CouponField } from "@/components/cart/CouponField";
import { EmptyCartRecommendations } from "@/components/cart/EmptyCartRecommendations";
import { HowItWorksButton } from "@/components/cart/HowItWorksButton";
import { RemovedUnavailableNotice } from "@/components/cart/RemovedUnavailableNotice";

export default function CartPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const cart = useCart();

  if (cart.lines.length === 0) {
    return (
      <div className="container-shop py-8 sm:py-12">
        <RemovedUnavailableNotice className="mb-6" />
        <EmptyCartRecommendations variant="page" />
      </div>
    );
  }

  return (
    <div className="container-shop py-8 sm:py-12">
      <RemovedUnavailableNotice className="mb-6" />
      <div className="mb-6 flex items-end justify-between gap-4">
        <h1 className="font-display text-3xl tracking-tight sm:text-4xl">
          {t("nav.cart")}
        </h1>
        <ClearCartButton />
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <ul className="min-w-0 divide-y divide-black/10">
          {cart.lines.map((line) => (
            <li key={line.variantId} className="flex gap-4 py-5">
              <div className="relative aspect-[4/5] w-20 sm:w-28 self-start flex-shrink-0 overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-card)] bg-white">
                <Image
                  src={safeImageSrc(line.image.url)}
                  alt={line.image.altText}
                  fill
                  sizes="112px"
                  placeholder="blur"
                  blurDataURL={BLUR_DATA_URL}
                  className="object-contain"
                />
              </div>
              <div className="flex min-w-0 flex-1 flex-col justify-between">
                <div>
                  <Link
                    href={`/products/${line.productHandle}`}
                    className="font-medium leading-tight"
                  >
                    {line.productTitle}
                  </Link>
                  <EditLine line={line} />
                </div>
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div className="flex items-center gap-1 sm:gap-2 rounded-md border border-black/10">
                    <button
                      type="button"
                      onClick={() =>
                        cart.updateQuantity(line.variantId, line.quantity - 1)
                      }
                      aria-label={t("nav.decreaseQuantity")}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="w-7 text-center text-sm">{line.quantity}</span>
                    <button
                      type="button"
                      onClick={() =>
                        cart.updateQuantity(line.variantId, line.quantity + 1)
                      }
                      // The store clamps anyway; disabling makes the ceiling visible instead
                      // of leaving a button that silently does nothing.
                      disabled={isAtStockLimit(line.quantity, line.maxQuantity)}
                      aria-label={t("nav.increaseQuantity")}
                      className="flex h-9 w-9 cursor-pointer items-center justify-center disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium tabular-nums">
                      {formatPrice(
                        {
                          amount: (
                            Number.parseFloat(line.unitPrice.amount) * line.quantity
                          ).toFixed(2),
                          currencyCode: line.unitPrice.currencyCode,
                        },
                        locale,
                      )}
                    </span>
                    <button
                      type="button"
                      onClick={() => cart.removeLine(line.variantId)}
                      aria-label={t("cart.remove")}
                      className="-my-2 -mr-2 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full opacity-70 transition hover:bg-black/5 hover:opacity-100"
                    >
                      <Trash2 size={20} />
                    </button>
                  </div>
                </div>
              </div>
            </li>
          ))}
        </ul>

        <aside className="h-fit rounded-md border border-black/10 p-6 lg:sticky lg:top-20">
          <h2 className="font-display mb-4 text-xl">{t("cart.subtotal")}</h2>
          <CouponField />
          <div className="flex items-center justify-between text-sm">
            <span className="opacity-70">{t("cart.subtotal")}</span>
            <span className="tabular-nums">{formatPrice(cart.subtotal, locale)}</span>
          </div>
          {cart.coupon && Number.parseFloat(cart.discount.amount) > 0 ? (
            <div
              className="mt-1 flex items-center justify-between text-sm"
              style={{ color: "var(--color-brand-maroon)" }}
            >
              <span className="opacity-80">
                {t("cart.discount")} · {cart.coupon.code}
              </span>
              <span className="tabular-nums">−{formatPrice(cart.discount, locale)}</span>
            </div>
          ) : null}
          <div className="mt-2 flex items-center justify-between text-sm">
            <span className="opacity-70">{t("cart.shipping")}</span>
            <span className="opacity-60">{t("cart.shippingNote")}</span>
          </div>
          <div className="my-4 border-t border-black/10" />
          <div className="flex items-center justify-between">
            <span className="font-medium">{t("cart.total")}</span>
            <span className="font-display text-xl tabular-nums">
              {formatPrice(cart.total, locale)}
            </span>
          </div>
          <div className="mt-6">
            <CheckoutLink className="btn-primary w-full">{t("cart.checkout")}</CheckoutLink>
          </div>
          <div className="mt-3 flex justify-center">
            <HowItWorksButton />
          </div>
        </aside>
      </div>

      <CartUpsellRow variant="page" />
    </div>
  );
}
