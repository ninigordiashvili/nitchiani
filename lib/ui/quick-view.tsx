"use client";

import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { Product } from "../shopify/types";

/**
 * Quick-view state. Lifted to a context so any ProductCard on any page (homepage grids,
 * collection pages, search results, wishlist, recommendations) can open the SAME modal
 * mounted once at the layout level.
 */

type QuickViewState = {
  product: Product | null;
  open: (product: Product) => void;
  close: () => void;
  /** Closes without touching history — for a link that is about to navigate away itself. */
  closeForNavigation: () => void;
};

const QuickViewContext = createContext<QuickViewState | null>(null);

export function QuickViewProvider({ children }: { children: React.ReactNode }) {
  const [product, setProduct] = useState<Product | null>(null);
  const pathname = usePathname();

  // The sheet owns one history entry while it is open, so the phone's Back gesture closes the
  // sheet instead of leaving the page. `pushed` says that entry exists; `skipPops` swallows the
  // popstate our own `history.back()` (from a button close) causes.
  const pushed = useRef(false);
  const skipPops = useRef(0);

  const open = useCallback((p: Product) => {
    setProduct(p);
    if (!pushed.current) {
      // Keep Next's own state on the entry (and leave the URL alone): its router reloads the
      // page on a popstate whose state it does not recognise.
      window.history.pushState({ ...window.history.state, quickView: true }, "");
      pushed.current = true;
    }
  }, []);

  const close = useCallback(() => {
    setProduct(null);
    if (pushed.current) {
      pushed.current = false;
      skipPops.current += 1;
      window.history.back();
    }
  }, []);

  const closeForNavigation = useCallback(() => {
    setProduct(null);
    pushed.current = false;
  }, []);

  useEffect(() => {
    const onPop = () => {
      if (skipPops.current > 0) {
        skipPops.current -= 1;
        return;
      }
      if (pushed.current) {
        pushed.current = false;
        setProduct(null);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  // Any other navigation while the sheet is up leaves its entry behind; forget it rather than
  // calling `back()` later and undoing the navigation.
  useEffect(() => {
    pushed.current = false;
    setProduct(null);
  }, [pathname]);

  const value = useMemo<QuickViewState>(
    () => ({ product, open, close, closeForNavigation }),
    [product, open, close, closeForNavigation],
  );

  return <QuickViewContext.Provider value={value}>{children}</QuickViewContext.Provider>;
}

export function useQuickView() {
  const ctx = useContext(QuickViewContext);
  if (!ctx) throw new Error("useQuickView must be used inside <QuickViewProvider>");
  return ctx;
}
