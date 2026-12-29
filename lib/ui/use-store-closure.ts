"use client";

import { useEffect, useState } from "react";
import { isClosureAnnounced, isStoreClosed } from "@/lib/store-closure";

export type ClosureState = "none" | "announced" | "closed";

/**
 * Where the planned pause stands, following the clock. Starts at `none` so the server render
 * and the first client render agree, then reads the time. The order route is the real gate;
 * this only decides what the page says.
 */
export function useStoreClosure(): ClosureState {
  const [state, setState] = useState<ClosureState>("none");
  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setState(isStoreClosed(now) ? "closed" : isClosureAnnounced(now) ? "announced" : "none");
    };
    tick();
    const id = setInterval(tick, 30_000);
    return () => clearInterval(id);
  }, []);
  return state;
}
