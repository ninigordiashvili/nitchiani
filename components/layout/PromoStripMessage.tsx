"use client";

import { Clock } from "lucide-react";
import { useShopOpen } from "@/lib/ui/use-shop-open";

/**
 * The strip's line. While the shop is taking orders it is the server-rendered promise passed in
 * as `children`; outside 10:00-24:00 it is swapped for the closed notice, so the page never
 * invites an order it will refuse. The notice is a client decision because the strip itself is
 * rendered once and cached, and the clock changes underneath it.
 */
export function PromoStripMessage({
  children,
  closedText,
  closedShort,
}: {
  children: React.ReactNode;
  closedText: string;
  /** The same, short enough for one line on a phone. */
  closedShort: string;
}) {
  const open = useShopOpen();
  if (open) return <>{children}</>;
  return (
    <>
      <Clock size={12} className="opacity-80" />
      <span className="sm:hidden">{closedShort}</span>
      <span className="hidden sm:inline">{closedText}</span>
    </>
  );
}
