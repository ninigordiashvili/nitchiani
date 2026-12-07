"use client";

import { useEffect, useState } from "react";
import { isOpenNow } from "@/lib/shop-hours";

/**
 * Whether the shop is taking orders right now, following the clock.
 *
 * Starts `true` so the server render and the first client render agree, then reads the time.
 * The order route is the real gate; this only decides what the page says.
 *
 * In development, `?shop=closed` or `?shop=open` forces the answer so the closed look can be
 * checked at any hour. It is compiled out of production: a shopper can't hide the notice, and
 * the server ignores it either way.
 */
export function useShopOpen(): boolean {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const tick = () => {
      if (process.env.NODE_ENV !== "production") {
        const forced = new URLSearchParams(window.location.search).get("shop");
        if (forced === "closed" || forced === "open") {
          setOpen(forced === "open");
          return;
        }
      }
      setOpen(isOpenNow());
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return open;
}
