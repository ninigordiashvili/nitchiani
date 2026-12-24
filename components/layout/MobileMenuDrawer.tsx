"use client";

import { MessageCircle, Package, Phone, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { CATEGORIES } from "@/lib/categories";
import { useEffect, useRef } from "react";
import { Link, usePathname } from "@/lib/i18n/routing";
import { BUSINESS } from "@/lib/business";
import { WhatsAppIcon } from "@/components/brand/WhatsAppIcon";
import { getWhatsAppNumber } from "@/components/brand/WhatsAppIcon";
import { ChatTrigger } from "@/components/ui/ChatTrigger";
import { useFocusTrap } from "@/lib/ui/use-focus-trap";
import { useSwipeDismiss } from "@/lib/ui/use-swipe-dismiss";

const SHOP_LINKS = [
  ...CATEGORIES.map((c) => ({ href: `/shop/${c.handle}`, labelKey: c.labelKey })),
];

const SECONDARY = [
  { href: "/about", labelKey: "about" as const },
  // { href: "/contact", labelKey: "contact" as const },  // hidden site-wide
];

/** Section headings: the old 11px, widely spaced grey were close to unreadable. */
const HEADING = "mb-3 text-[13px] font-medium uppercase tracking-[0.14em] text-[var(--color-brand-ink)]/75";

export function MobileMenuDrawer({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("nav");
  const whatsappNumber = getWhatsAppNumber();
  const pathname = usePathname();
  const isHere = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const telHref = `tel:${BUSINESS.phone.replace(/[^\d+]/g, "")}`;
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
          <span className="font-display text-lg tracking-[0.3em] uppercase">Nitchiani</span>
          <button
            type="button"
            onClick={onClose}
            aria-label={t("close")}
            className="-mr-2 flex h-11 w-11 items-center justify-center"
          >
            <X size={20} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-4 py-6">
          <p className={HEADING}>{t("shop")}</p>
          <ul className="pb-5">
            <li>
              <Link
                href="/shop"
                onClick={onClose}
                aria-current={pathname === "/shop" ? "page" : undefined}
                className={`flex min-h-14 items-center rounded-xl px-2 font-display text-lg tracking-tight transition-colors hover:bg-black/5 ${pathname === "/shop" ? "bg-black/[0.04] " : ""}${pathname === "/shop" ? "text-[var(--color-brand-maroon)]" : ""}`}
              >
                {t("allProducts")}
              </Link>
            </li>
            {SHOP_LINKS.map((l) => {
              const here = isHere(l.href);
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    onClick={onClose}
                    aria-current={here ? "page" : undefined}
                    className={`group flex min-h-14 items-center rounded-xl px-2 font-display text-lg tracking-tight transition-colors hover:bg-black/5 ${here ? "bg-black/[0.04] text-[var(--color-brand-maroon)]" : ""}`}
                  >
                    <span>{t(l.labelKey)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          {/* Order tracking has no account behind it, so this is the one place a returning
              customer can reach it without digging out the link from the confirmation email.
              It is the link most needed after a purchase, so it is a block, not a small line. */}
          <Link
            href="/order-status"
            onClick={onClose}
            aria-current={isHere("/order-status") ? "page" : undefined}
            className="flex min-h-14 items-center gap-3 rounded-xl border border-black/15 bg-white/50 px-3 text-base font-medium transition-colors hover:border-black/35"
          >
            <Package size={20} className="flex-shrink-0 text-[var(--color-brand-maroon)]" />
            {t("orderStatus")}
          </Link>

          <ul className="mt-4 border-t border-black/10 pt-3">
            {SECONDARY.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  onClick={onClose}
                  className="flex min-h-12 items-center rounded-xl px-2 text-base transition-colors hover:bg-black/5 hover:text-[var(--color-brand-maroon)]"
                >
                  {t(l.labelKey)}
                </Link>
              </li>
            ))}
          </ul>

          <div className="mt-4 border-t border-black/10 pt-5">
            <p className={HEADING}>{t("needHelp")}</p>
            {/* Calling and WhatsApp first: plenty of shoppers would rather speak to someone
                than type into a chat window. */}
            <div className="grid grid-cols-2 gap-2">
              <a
                href={telHref}
                onClick={onClose}
                className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-black/20 bg-white/60 px-3 text-sm font-medium transition-colors hover:border-black/45"
              >
                <Phone size={17} className="text-[var(--color-brand-maroon)]" />
                {t("callUs")}
              </a>
              <a
                href={`https://wa.me/${whatsappNumber}`}
                target="_blank"
                rel="noreferrer noopener"
                onClick={onClose}
                className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-black/20 bg-white/60 px-3 text-sm font-medium transition-colors hover:border-black/45"
              >
                <WhatsAppIcon size={17} />
                WhatsApp
              </a>
            </div>
            <ChatTrigger
              fallbackHref={`https://wa.me/${whatsappNumber}`}
              onOpen={onClose}
              className="mt-2 flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-full border border-black/20 bg-white/60 px-3 text-left transition-colors hover:border-black/45"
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
