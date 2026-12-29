"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";
import { useStoreClosure } from "@/lib/ui/use-store-closure";

/**
 * The bag's way into checkout. While orders are paused it is not a link at all: the shopper is
 * told on the spot, instead of walking to the checkout page to be turned away there.
 */
export function CheckoutLink({
  className,
  onClick,
  children,
}: {
  className?: string;
  onClick?: () => void;
  children: React.ReactNode;
}) {
  const paused = useStoreClosure() === "closed";
  const t = useTranslations("closure");
  if (!paused) {
    return (
      <Link href="/checkout" onClick={onClick} className={className}>
        {children}
      </Link>
    );
  }
  return (
    <div>
      <button type="button" disabled className={cn(className, "cursor-not-allowed opacity-50")}>
        {children}
      </button>
      <p role="status" className="mt-2 text-center text-sm leading-snug opacity-80">
        {t("checkoutTitle")} · {t("cartReopens")}
      </p>
    </div>
  );
}
