"use client";

import { Heart, Home, Search, ShoppingBag } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/lib/i18n/routing";
import { useCart } from "@/lib/cart/store";
import { useOverlays } from "@/lib/ui/overlays";
import { useWishlist } from "@/lib/wishlist/store";
import { cn } from "@/lib/utils";
import { CountBadge } from "./CountBadge";

/**
 * Permanent bottom nav for mobile/tablet. Hidden on `sm:` and up — desktop has the full header
 * controls already.
 *
 * Always anchored to the bottom of the viewport on mobile so the primary navigation is one
 * thumb-tap away at all times. The mobile Header auto-hides on scroll-down instead, which
 * gives back vertical space without taking the nav with it.
 *
 * Only exception: on a PDP, the sticky Add-to-bag bar takes over this slot via
 * `overlays.pdpCtaActive` so the user doesn't see two stacked bars.
 *
 * Four slots: Home + Wishlist are nav links (active state via current path); Search opens the
 * search overlay and the bag opens the cart drawer. The previous `/shop` slot was dropped —
 * Home + the category chips on the homepage + the menu drawer all cover that intent.
 *
 * The bag is here as well as in the header, which is deliberate duplication. It was briefly
 * header-only, on the reasoning that one home for it is clearer than two — but the mobile
 * header auto-hides on a downward scroll, and every Add-to-bag button is far enough down a
 * page that reaching one means scrolling down. So the bag was reliably off-screen at the one
 * moment it mattered, and a customer wrote in to say they had added a durag and couldn't find
 * the cart. This nav never hides on scroll, so the count is always on screen.
 */
export function BottomNav() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const wishlist = useWishlist();
  const cart = useCart();
  const overlays = useOverlays();

  const effectiveHidden = overlays.pdpCtaActive;

  const routeActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  // The tab the finger just chose, until the page has actually changed. The capsule slides to
  // it on the tap rather than after the next page has loaded, so the bar answers at once even
  // when the page behind it takes a moment.
  const [tapped, setTapped] = useState<string | null>(null);
  useEffect(() => setTapped(null), [pathname]);
  const current = tapped ?? (routeActive("/") ? "/" : routeActive("/wishlist") ? "/wishlist" : null);
  const isActive = (href: string) => current === href;
  const slot = current === "/" ? 0 : current === "/wishlist" ? 1 : null;

  return (
    // A floating glass pill. The wrapper spans the width but lets taps through, so only the pill
    // itself catches them. Each tab carries its word under the icon: an icon alone does not say
    // the same thing to everyone (a heart is "favourites" to some and "like" to others), and
    // this bar is the only permanent navigation on a phone. The active tab is told apart by a
    // filled icon in a soft capsule.
    <nav
      aria-label={t("menu")}
      aria-hidden={effectiveHidden}
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 px-5 sm:hidden"
      style={{
        paddingBottom: "calc(env(safe-area-inset-bottom) + 10px)",
        transform: effectiveHidden ? "translateY(calc(100% + 16px))" : "translateY(0)",
        transition: "transform 0.25s var(--ease-brand)",
        willChange: "transform",
      }}
    >
      <ul
        className="pointer-events-auto relative mx-auto grid max-w-[22rem] grid-cols-4 gap-1 rounded-full border p-1.5"
        style={{
          background: "color-mix(in oklab, var(--surface) 97%, transparent)",
          backdropFilter: "blur(24px) saturate(1.5)",
          WebkitBackdropFilter: "blur(24px) saturate(1.5)",
          borderColor: "rgba(255,255,255,0.65)",
          boxShadow: "0 8px 28px -8px rgba(13,13,13,0.28), 0 1px 0 rgba(255,255,255,0.7) inset",
        }}
      >
        {/* The sliding capsule behind the active tab. One element that moves, not a background
            that switches, so changing tab reads as travel. Search and Bag open overlays and
            are never "current", so it fades out instead of pointing at them. */}
        <span
          aria-hidden="true"
          className="absolute top-1.5 left-1.5 h-14 rounded-full bg-[var(--color-brand-maroon)]/12 transition-[transform,opacity] duration-300 ease-[var(--ease-brand)]"
          style={{
            width: "calc((100% - 12px - 12px) / 4)",
            transform: `translateX(calc(${slot ?? 0} * (100% + 4px)))`,
            opacity: slot === null ? 0 : 1,
          }}
        />
        <NavItem
          href="/"
          icon={<Home size={22} fill={isActive("/") ? "currentColor" : "none"} strokeWidth={isActive("/") ? 2 : 1.75} />}
          label={t("home")}
          active={isActive("/")}
          onTap={() => setTapped("/")}
        />
        <NavItem
          href="/wishlist"
          icon={<Heart size={22} fill={isActive("/wishlist") ? "currentColor" : "none"} strokeWidth={isActive("/wishlist") ? 2 : 1.75} />}
          label={t("wishlist")}
          tabLabel={t("wishlistTab")}
          active={isActive("/wishlist")}
          badge={wishlist.count}
          onTap={() => setTapped("/wishlist")}
        />
        <li>
          <button
            type="button"
            onClick={() => overlays.setSearchOpen(true)}
            className={tabClass(false)}
            aria-label={t("search")}
          >
            <Search size={22} strokeWidth={1.75} />
            <TabLabel>{t("search")}</TabLabel>
          </button>
        </li>
        <li>
          <button
            type="button"
            onClick={() => cart.setOpen(true)}
            className={cn(
              tabClass(false),
              // Carrying something is a state worth showing, not just counting: the slot takes
              // the brand colour so it reads at a glance, mid-scroll, without having to find
              // and parse a badge.
              cart.totalQuantity > 0 && "text-[var(--color-brand-maroon)]",
            )}
            aria-label={t("cart")}
          >
            <span className="relative">
              <ShoppingBag size={22} strokeWidth={1.75} />
              {cart.totalQuantity > 0 ? (
                <CountBadge
                  count={cart.totalQuantity}
                  className="-top-1.5 -right-2"
                  motion="pulse"
                />
              ) : null}
            </span>
            <TabLabel>{t("cart")}</TabLabel>
          </button>
        </li>
      </ul>
    </nav>
  );
}

function TabLabel({ children, active = false }: { children: React.ReactNode; active?: boolean }) {
  return (
    <span className={cn("max-w-full whitespace-nowrap px-0.5 pb-0.5 text-[11px] leading-[1.4]", active ? "font-semibold" : "font-medium")}>
      {children}
    </span>
  );
}

/** One tab: a 56px-tall pill-shaped target, icon over word; the active one takes the brand colour. */
function tabClass(active: boolean) {
  return cn(
    "relative flex h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 rounded-full transition-colors",
    active ? "text-[var(--color-brand-maroon)]" : "text-[var(--color-brand-ink)] active:bg-black/5",
  );
}

function NavItem({
  href,
  icon,
  label,
  tabLabel,
  active,
  badge,
  onTap,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
  /** The short word printed under the icon, where the full name does not fit. */
  tabLabel?: string;
  active: boolean;
  badge?: number;
  onTap: () => void;
}) {
  return (
    <li>
      <Link
        href={href}
        // Fetched while the tab is on screen, so tapping it opens a page that is already here.
        prefetch
        onClick={onTap}
        aria-label={label}
        aria-current={active ? "page" : undefined}
        className={tabClass(active)}
      >
        <span className="relative">
          {icon}
          {badge && badge > 0 ? (
            <CountBadge count={badge} className="-top-1.5 -right-2" />
          ) : null}
        </span>
        <TabLabel active={active}>{tabLabel ?? label}</TabLabel>
      </Link>
    </li>
  );
}
