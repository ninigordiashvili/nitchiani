"use client";

import { MessageCircle, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { CATEGORIES } from "@/lib/categories";
import { useEffect, useRef } from "react";
import { Link } from "@/lib/i18n/routing";
import { getWhatsAppNumber } from "@/components/brand/WhatsAppIcon";
import { ChatTrigger } from "@/components/ui/ChatTrigger";
import { useFocusTrap } from "@/lib/ui/use-focus-trap";
import { useSwipeDismiss } from "@/lib/ui/use-swipe-dismiss";

const SHOP_LINKS = [
  ...CATEGORIES.map((c) => ({ href: `/shop/${c.handle}`, labelKey: c.labelKey })),
];

const SECONDARY = [
  { href: "/about", labelKey: "about" as const },
  // Tracking has no account behind it, so the menu is the only place a returning customer
  // can reach it without digging out the link from their confirmation email.
  { href: "/order-status", labelKey: "orderStatus" as const },
  // { href: "/contact", labelKey: "contact" as const },  // hidden site-wide
];

export function MobileMenuDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("nav");
  const whatsappNumber = getWhatsAppNumber();
  const { dragOffset, handlers } = useSwipeDismiss({
    direction: "left",
    onDismiss: onClose,
  });
  const drawerRef = useRef<HTMLElement>(null);
  useFocusTrap(drawerRef, open);

  useEffect(() => {
    if (!open) return;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div
      aria-hidden={!open}
      inert={!open}
      className="fixed inset-0 z-50 transition-opacity"
      style={{ opacity: open ? 1 : 0, pointerEvents: open ? "auto" : "none" }}
    >
      <div
        className="absolute inset-0"
        style={{ background: "rgba(10,31,31,0.45)" }}
        onClick={onClose}
      />
      <aside
        ref={drawerRef}
        {...handlers}
        role="dialog"
        aria-modal="true"
        aria-label={t("menu")}
        className="absolute top-[calc(0.5rem+env(safe-area-inset-top))] bottom-[calc(0.5rem+env(safe-area-inset-bottom))] left-2 flex w-[calc(100%-1rem)] sm:max-w-sm flex-col overflow-hidden rounded-3xl transition-transform duration-200"
        style={{
          background: "color-mix(in oklab, var(--surface) 97%, transparent)",
          backdropFilter: "blur(24px) saturate(1.5)",
          WebkitBackdropFilter: "blur(24px) saturate(1.5)",
          border: "1px solid rgba(255,255,255,0.65)",
          boxShadow: "0 8px 28px -8px rgba(13,13,13,0.28), 0 1px 0 rgba(255,255,255,0.7) inset",
          transform: open
            ? dragOffset < 0
              ? `translateX(${dragOffset}px)`
              : "translateX(0)"
            : "translateX(calc(-100% - 16px))",
          // Match the cart drawer: disable transition during drag so the drawer tracks
          // the finger 1:1, then snap back via the original transition on release.
          ...(dragOffset < 0 ? { transition: "none" } : {}),
        }}
      >
        <div className="flex h-14 items-center justify-between border-b border-black/10 px-4">
          <span className="label-eyebrow">{t("menu")}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="-mr-2 flex h-10 w-10 items-center justify-center"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-6">
          <p className="label-eyebrow mb-3">{t("shop")}</p>
          <ul className="space-y-2 pb-6">
            {SHOP_LINKS.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={onClose}
                  className="group font-display text-base tracking-tight transition-colors hover:text-[var(--color-brand-maroon)]"
                >
                  <span className="underline-motion">{t(l.labelKey)}</span>
                </Link>
              </li>
            ))}
          </ul>

          <ul className="space-y-2 border-t border-black/10 pt-5">
            {SECONDARY.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={onClose}
                  className="group text-xs uppercase tracking-[0.18em] transition-colors hover:text-[var(--color-brand-maroon)]"
                >
                  <span className="underline-motion">{t(l.labelKey)}</span>
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-6 border-t border-black/10 pt-5">
            <p className="label-eyebrow mb-3">{t("needHelp")}</p>
            <ChatTrigger
              fallbackHref={`https://wa.me/${whatsappNumber}`}
              onOpen={onClose}
              className="flex w-full cursor-pointer items-center gap-3 rounded-md border border-black/10 px-3 py-2.5 text-left transition-colors hover:border-black/30"
            >
              <span
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full"
                style={{
                  background: "var(--color-brand-maroon)",
                  color: "var(--color-brand-cream)",
                }}
              >
                <MessageCircle size={16} />
              </span>
              <span className="text-sm font-medium">{t("chatOnSite")}</span>
            </ChatTrigger>
          </div>

        </nav>
      </aside>
    </div>
  );
}
