"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { useCurrency } from "@/lib/currency/store";
import { CURRENCY_SYMBOL, SUPPORTED_CURRENCIES } from "@/lib/currency/rates";
import { locales, type Locale } from "@/lib/i18n/config";
import { usePathname, useRouter } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";

/**
 * Combined currency + language picker. Trigger is a quiet `KA ▾` text button; tapping opens
 * a list-style menu (native-app pattern) with the current selection marked by a maroon check.
 *
 * Native language names ("ქართული" / "English") instead of pill abbreviations — a Georgian
 * shopper who lands in EN should be able to recognise their language in their own script
 * without learning the ISO code first.
 */

const LANGUAGE_LABELS: Record<Locale, string> = {
  ka: "ქართული",
  en: "English",
};

export function LocaleSwitcher({ locale }: { locale: Locale }) {
  const t = useTranslations("nav");
  const router = useRouter();
  const pathname = usePathname();
  const { currency, setCurrency } = useCurrency();
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!wrapperRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={wrapperRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        aria-label={`${t("language")} · ${t("currency")}`}
        className="inline-flex h-9 cursor-pointer items-center gap-1 rounded-full px-3 text-xs font-medium uppercase tracking-[0.1em] transition-colors hover:bg-black/5"
      >
        <span>{locale}</span>
        <ChevronDown
          size={12}
          className={cn(
            "opacity-50 transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {open ? (
        <div
          role="menu"
          // Compact, and the same glass as the mobile tab bar and the cookie banner.
          className="absolute top-full right-0 z-50 mt-2 w-max min-w-[11rem] overflow-hidden rounded-2xl border"
          style={{
            background: "color-mix(in oklab, var(--surface) 97%, transparent)",
            backdropFilter: "blur(24px) saturate(1.5)",
            WebkitBackdropFilter: "blur(24px) saturate(1.5)",
            borderColor: "rgba(255,255,255,0.65)",
            boxShadow: "0 8px 28px -8px rgba(13,13,13,0.28), 0 1px 0 rgba(255,255,255,0.7) inset",
          }}
        >
          <Row label={t("language")}>
            {locales.map((l) => (
              <Chip
                key={l}
                active={l === locale}
                label={LANGUAGE_LABELS[l]}
                onClick={() => {
                  router.replace(pathname, { locale: l });
                  setOpen(false);
                }}
              />
            ))}
          </Row>
          <div className="mx-3 border-t border-black/5" />
          <Row label={t("currency")}>
            {SUPPORTED_CURRENCIES.map((c) => (
              <Chip
                key={c}
                active={c === currency}
                label={`${CURRENCY_SYMBOL[c]} ${c}`}
                onClick={() => {
                  setCurrency(c);
                  setOpen(false);
                }}
              />
            ))}
          </Row>
        </div>
      ) : null}
    </div>
  );
}

/** One setting per row: its name above, the choices side by side as chips. */
function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="px-3 py-2">
      <p className="mb-1.5 text-[10px] font-medium uppercase tracking-[0.16em] opacity-60">{label}</p>
      <div className="flex gap-1.5">{children}</div>
    </div>
  );
}

function Chip({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={active}
      onClick={onClick}
      className={cn(
        "flex-1 cursor-pointer whitespace-nowrap rounded-full border px-2.5 py-1 text-center text-[12px] transition-colors",
        active
          ? "border-[var(--color-brand-ink)] bg-[var(--color-brand-ink)] font-medium text-[var(--color-brand-cream)]"
          : "border-black/15 hover:border-black/40",
      )}
    >
      {label}
    </button>
  );
}
