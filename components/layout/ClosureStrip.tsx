"use client";

import { CalendarOff } from "lucide-react";
import { useTranslations } from "next-intl";
import { useStoreClosure } from "@/lib/ui/use-store-closure";

/**
 * The planned pause, said at the very top of every page: ahead of time the day before, and
 * in the present tense while orders are off. Renders nothing outside the window.
 */
export function ClosureStrip() {
  const state = useStoreClosure();
  const t = useTranslations("closure");
  if (state === "none") return null;
  return (
    <div role="status" className="w-full bg-[var(--color-brand-maroon)] text-[var(--color-brand-cream)]">
      <div className="container-shop flex items-center justify-center gap-2 py-2 text-center text-[13px] leading-snug sm:text-sm">
        <CalendarOff size={15} aria-hidden className="shrink-0" />
        <span>{state === "closed" ? t("stripClosed") : t("stripAnnounced")}</span>
      </div>
    </div>
  );
}
