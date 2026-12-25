"use client";

import { useLinkStatus } from "next/link";
import { useTranslations } from "next-intl";
import { CATEGORIES } from "@/lib/categories";
import { Link, usePathname } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";

// Shop-all first, then the category set from lib/categories.
const CHIPS = [
  { href: "/shop", labelKey: "allProducts" },
  ...CATEGORIES.map((c) => ({ href: `/shop/${c.handle}`, labelKey: c.labelKey })),
];


export function CategoryChips() {
  const t = useTranslations("nav");
  const pathname = usePathname();

  return (
    <nav
      // 20px of visible space above and below the chip pills, symmetric.
      // Top: `mt-4` (16) + `pt-1` (4) = 20.
      // Bottom: `pb-1` (4) + `mt-4` (16) on the next section = 20.
      className="container-shop no-scrollbar mt-4 flex snap-x snap-mandatory scroll-px-4 items-center gap-2 sm:scroll-px-6 lg:scroll-px-8 overflow-x-auto py-1 [mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)] sm:[mask-image:none]"
      aria-label={t("browseCategories")}
    >
      {CHIPS.map((c) => {
        const isActive = pathname === c.href;
        return (
          <Link
            key={c.href}
            href={c.href}
            // Fetched as soon as the chip is on screen, in full, so the tap opens a page that
            // is already here rather than starting its request then.
            prefetch
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-h-11 flex-shrink-0 snap-start items-center rounded-full border px-4 py-2 text-[13px] font-medium uppercase tracking-[0.14em] transition-colors",
              isActive
                ? "border-[var(--text-primary)] bg-[var(--text-primary)] text-[var(--surface)]"
                : "border-black/15 hover:bg-[var(--text-primary)] hover:text-[var(--surface)]",
              // Instant answer to the tap: pressed while the finger is down, and held dark
              // (pulsing) from the tap until the new page arrives, which on a first visit can
              // take a moment — without it the chip looked untouched and got tapped again.
              "active:bg-[var(--text-primary)] active:text-[var(--surface)]",
              "has-[[data-pending]]:animate-pulse has-[[data-pending]]:border-[var(--text-primary)] has-[[data-pending]]:bg-[var(--text-primary)] has-[[data-pending]]:text-[var(--surface)]",
            )}
          >
            <ChipLabel>{t(c.labelKey)}</ChipLabel>
          </Link>
        );
      })}
    </nav>
  );
}

/** Marks itself while the link it sits in is navigating; the link styles itself from that. */
function ChipLabel({ children }: { children: React.ReactNode }) {
  const { pending } = useLinkStatus();
  return <span data-pending={pending ? "" : undefined}>{children}</span>;
}
