"use client";

import { ArrowRight, Search, X } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { searchAction } from "@/app/actions/search";
import { ProductGrid } from "@/components/commerce/ProductGrid";
import type { Locale } from "@/lib/i18n/config";
import { Link } from "@/lib/i18n/routing";
import type { Product } from "@/lib/shopify/types";
import { useCartOpen } from "@/lib/cart/store";
import { useFocusTrap } from "@/lib/ui/use-focus-trap";
import { useOverlays } from "@/lib/ui/overlays";
import { useSwipeDismiss } from "@/lib/ui/use-swipe-dismiss";

export function SearchOverlay() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const overlays = useOverlays();
  const open = overlays.searchOpen;
  const setSearchOpen = overlays.setSearchOpen;
  // Stable identity: the ESC-key effect below lists `onClose` as a dependency, so an inline
  // arrow would tear down and re-register the keydown listener on every render.
  const onClose = useCallback(() => setSearchOpen(false), [setSearchOpen]);
  // Opening the bag ends the search: same reason as the quick-view sheet.
  const cartOpen = useCartOpen();
  useEffect(() => {
    if (cartOpen) setSearchOpen(false);
  }, [cartOpen, setSearchOpen]);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Product[]>([]);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const [corrected, setCorrected] = useState(false);
  const [resolvedQuery, setResolvedQuery] = useState("");
  const { dragOffset, handlers } = useSwipeDismiss({
    direction: "up",
    onDismiss: onClose,
  });
  const overlayRef = useRef<HTMLElement>(null);
  useFocusTrap(overlayRef, open);

  // Safety net: close on any navigation.
  //
  // The results grid below closes the overlay by catching bubbled clicks, which covers the
  // ordinary "tap a result" path and does it instantly, before the route resolves. But any
  // link that stops propagation on the way up escapes it — the quick-view sheet's "View full
  // details" did exactly that until it was taught to close the overlay itself. Watching the
  // path means a route change can never strand the panel open over the new page, whatever
  // route it out.
  //
  // `next/navigation`'s pathname is the real, locale-prefixed URL, so a locale switch counts
  // as a navigation here too — also correct, since the results were fetched for the old one.
  const pathname = usePathname();
  const lastPathRef = useRef(pathname);
  useEffect(() => {
    if (pathname === lastPathRef.current) return;
    lastPathRef.current = pathname;
    setSearchOpen(false);
  }, [pathname, setSearchOpen]);

  // Body scroll lock + focus the input on open. Reset on close.
  useEffect(() => {
    if (open) {
      document.body.style.overflow = "hidden";
      // Slight delay so the slide-in finishes before iOS triggers the keyboard.
      const id = setTimeout(() => inputRef.current?.focus(), 200);
      return () => {
        clearTimeout(id);
        document.body.style.overflow = "";
      };
    }
    setQuery("");
    setResults([]);
    setSuggestion(null);
    setCorrected(false);
  }, [open]);

  // ESC closes the overlay.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);
  // Debounced search — kick off the action 200ms after the last keystroke.
  useEffect(() => {
    const trimmed = query.trim();
    if (!open || !trimmed) {
      setResults([]);
      setSuggestion(null);
      setCorrected(false);
      setResolvedQuery("");
      return;
    }
    let stale = false;
    const id = setTimeout(async () => {
      const found = await searchAction(trimmed, locale).catch(() => ({ products: [], suggestion: null, corrected: false }));
      if (stale) return;
      setResults(found.products);
      setSuggestion(found.suggestion);
      setCorrected(found.corrected);
      setResolvedQuery(trimmed);
    }, 200);
    return () => {
      stale = true;
      clearTimeout(id);
    };
  }, [query, locale, open]);

  const trimmed = query.trim();
  const isPending = resolvedQuery !== trimmed;
  const showEmpty = !trimmed;
  const showNoResults = !!trimmed && !isPending && results.length === 0;
  const showResults = !!trimmed && !isPending && results.length > 0;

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
        ref={overlayRef}
        {...handlers}
        role="dialog"
        aria-modal="true"
        aria-label={t("search.placeholder")}
        className="absolute top-0 right-0 left-0 max-h-[90dvh] overflow-y-auto transition-transform duration-200 ease-[var(--ease-brand)]"
        style={{
          background: "var(--surface)",
          transform: open
            ? dragOffset < 0
              ? `translateY(${dragOffset}px)`
              : "translateY(0)"
            : "translateY(-100%)",
          ...(dragOffset < 0 ? { transition: "none" } : {}),
        }}
      >
        <div className="container-shop py-4">
          <div className="flex items-center gap-3 border-b border-black/10 pb-3">
            <Search size={18} className="flex-shrink-0 opacity-60" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              type="search"
              autoComplete="off"
              placeholder={t("search.placeholder")}
              // The form around this input carries the label; the input itself had none, so a
              // screen reader announced "edit text, blank" on the only control on the screen.
              aria-label={t("search.placeholder")}
              className="flex-1 bg-transparent text-base placeholder:opacity-60 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => {
                if (query) {
                  // Has text → wipe it and keep the overlay open so the user can refine.
                  setQuery("");
                  inputRef.current?.focus();
                } else {
                  onClose();
                }
              }}
              aria-label={query ? t("search.clearAria") : t("search.closeAria")}
              className="-mr-2 flex h-10 w-10 cursor-pointer items-center justify-center"
            >
              <X size={20} />
            </button>
          </div>

          <div className="py-6">
            {showEmpty && (
              <>
                <p className="label-eyebrow mb-3">{t("search.popularEyebrow")}</p>
                {/* Words, not just categories: what people actually type. One tap searches. */}
                <div className="flex flex-wrap gap-2">
                  {(t.raw("search.popularTerms") as string[]).map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setQuery(term);
                        inputRef.current?.focus();
                      }}
                      className="min-h-11 cursor-pointer rounded-full border border-black/20 bg-white/70 px-4 text-[15px] font-medium transition-colors hover:border-black/50"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </>
            )}

            {showNoResults && (
              <div className="py-10 text-center">
                <p className="text-sm opacity-70">{t("search.noResults", { query: trimmed })}</p>
                {suggestion ? (
                  <p className="mt-4 text-base">
                    {t("search.didYouMean")}{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setQuery(suggestion);
                        inputRef.current?.focus();
                      }}
                      className="cursor-pointer font-semibold text-[var(--color-brand-maroon)] underline underline-offset-4"
                    >
                      {suggestion}
                    </button>
                    ?
                  </p>
                ) : null}
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {(t.raw("search.popularTerms") as string[]).slice(0, 4).map((term) => (
                    <button
                      key={term}
                      type="button"
                      onClick={() => {
                        setQuery(term);
                        inputRef.current?.focus();
                      }}
                      className="min-h-11 cursor-pointer rounded-full border border-black/20 bg-white/70 px-4 text-[15px] font-medium"
                    >
                      {term}
                    </button>
                  ))}
                </div>
                <Link href="/shop" onClick={onClose} className="btn-ghost mt-5 inline-flex">
                  {t("search.noResultsCta")}
                </Link>
              </div>
            )}

            {showResults && (
              // Closing the overlay on click bubbles from any tap on a result card. The Link inside
              // the card handles navigation; this just clears the overlay state alongside it.
              <div onClick={onClose}>
                {corrected && suggestion ? (
                  <p className="mb-3 text-center text-sm opacity-75">
                    {t("search.showingFor")}
                    <strong className="font-semibold">{suggestion}</strong>
                  </p>
                ) : null}
                <div className="mb-4 text-center">
                  <Link href={`/shop?q=${encodeURIComponent(corrected && suggestion ? suggestion : trimmed)}`} className="btn-ghost inline-flex">
                    {t("search.viewAll")}
                    <ArrowRight size={14} />
                  </Link>
                </div>
                <ProductGrid products={results} />
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
