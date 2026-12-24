"use client";

import { Cookie } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/routing";
import { cn } from "@/lib/utils";
import { useCookieConsent } from "@/lib/ui/cookie-consent";
import { META_ENABLED } from "@/lib/analytics/meta";

/**
 * Bottom-of-viewport consent banner. Self-hides once a decision exists (or while
 * the provider is still hydrating, to avoid an SSR/CSR mismatch flash).
 *
 * Non-blocking on purpose — the user can keep browsing while deciding. We render
 * inside the layout's overlay stack so it sits above the BottomNav on mobile.
 *
 * Three ways out: "Essential only", "Accept all", and "Settings", which opens a panel that
 * explains each category and lets the visitor switch analytics on by itself. "Essential only"
 * and "Accept all" are deliberately the same size and weight — declining must be exactly as
 * easy as accepting — and nothing optional is on until it is chosen.
 *
 * The only optional cookie this site sets is Google Analytics, so the panel has one switch;
 * the stored decision stays two-valued ("accepted" means analytics on). Add a category here,
 * and to the stored value, if a marketing tag is ever introduced.
 */
export function CookieConsentBanner() {
  const t = useTranslations("cookies");
  const { decision, hydrating, setDecision } = useCookieConsent();
  const [panel, setPanel] = useState(false);
  // Off until chosen — a pre-ticked box is not consent.
  const [analytics, setAnalytics] = useState(false);

  const visible = !hydrating && !decision;

  // Tells the stylesheet a banner is up, so the chat launcher — which sits in the same corner —
  // steps aside on a phone until the visitor has answered.
  useEffect(() => {
    if (!visible) return;
    const root = document.documentElement;
    root.dataset.consentOpen = "true";
    return () => {
      delete root.dataset.consentOpen;
    };
  }, [visible]);

  if (!visible) return null;

  const privacyLink = (chunks: React.ReactNode) => (
    <Link href="/privacy" className="underline underline-offset-2">
      {chunks}
    </Link>
  );

  // One look for both decisions, so neither is the louder button.
  const decisionButton =
    "cursor-pointer rounded-full border border-[var(--color-brand-ink)] px-4 py-2.5 text-xs font-semibold tracking-wider uppercase transition-colors";
  const filled = cn(
    decisionButton,
    "bg-[var(--color-brand-ink)] text-[var(--color-brand-cream)] hover:bg-[var(--color-brand-maroon)] hover:border-[var(--color-brand-maroon)]",
  );

  // "Essential only" on the first banner: the same shape and size, drawn as an outline so the
  // filled button is the one that reads as the primary action.
  const outlined = cn(
    decisionButton,
    "bg-transparent text-[var(--color-brand-ink)] hover:bg-[var(--color-brand-ink)]/5",
  );

  return (
    <div
      role="dialog"
      aria-label={t("title")}
      aria-live="polite"
      // Mobile: sits just above the floating tab bar (56px pill + its 10px gap + the iOS
      // safe-area inset, then 8px of air), lined up with it at the sides, so the two read as
      // one stack rather than a card hovering over the page. Desktop (sm+): drop close to the
      // actual bottom edge — no tab bar there to clear.
      className="fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-30 px-5 sm:bottom-3 sm:px-4 sm:pb-4"
    >
      <div
        className={cn(
          "mx-auto max-h-[75dvh] overflow-y-auto rounded-2xl border p-3 sm:p-5",
          // Same glass as the tab bar beneath it (see BottomNav), so they match.
          panel ? "p-4" : "max-w-[22rem] sm:max-w-none",
          // Settings is a reading panel and spans the page; the three buttons alone get a card
          // that hugs them on wide screens, and the full width on a phone.
          panel ? "container-shop" : "sm:w-fit",
        )}
        style={{
          background: "color-mix(in oklab, var(--surface) 97%, transparent)",
          backdropFilter: "blur(24px) saturate(1.5)",
          WebkitBackdropFilter: "blur(24px) saturate(1.5)",
          borderColor: "rgba(255,255,255,0.65)",
          boxShadow: "0 8px 28px -8px rgba(13,13,13,0.28), 0 1px 0 rgba(255,255,255,0.7) inset",
        }}
      >
        {panel ? (
          <div className="space-y-4">
            <p className="text-sm font-medium leading-snug">{t("title")}</p>

            <div className="divide-y divide-black/10 text-xs leading-relaxed">
              <div className="space-y-1 pb-3">
                <p className="flex items-center justify-between gap-3 text-sm font-medium">
                  {t("essentialTitle")}
                  <span className="text-xs font-normal opacity-60">{t("essentialAlways")}</span>
                </p>
                <p className="opacity-80">{t("essentialBody")}</p>
              </div>

              <div className="space-y-1 py-3">
                <div className="flex items-center justify-between gap-3">
                  <p id="cookie-analytics-label" className="text-sm font-medium">
                    {META_ENABLED ? t("analyticsMarketingTitle") : t("analyticsTitle")}
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={analytics}
                    aria-labelledby="cookie-analytics-label"
                    onClick={() => setAnalytics((v) => !v)}
                    className={cn(
                      "relative h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border transition-colors",
                      analytics
                        ? "border-[var(--color-brand-ink)] bg-[var(--color-brand-ink)]"
                        : "border-black/25 bg-black/10",
                    )}
                  >
                    <span
                      className={cn(
                        "absolute top-0.5 left-0.5 h-[18px] w-[18px] rounded-full bg-white shadow transition-transform",
                        analytics && "translate-x-5",
                      )}
                    />
                  </button>
                </div>
                <p className="opacity-80">{t("analyticsBody")}</p>
                {META_ENABLED ? <p className="opacity-80">{t("metaBody")}</p> : null}
              </div>

              <div className="space-y-1 pt-3">
                <p className="text-sm font-medium">{t("thirdPartyTitle")}</p>
                <p className="opacity-80">{t("thirdPartyBody")}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 sm:gap-3">
              <button type="button" onClick={() => setDecision(analytics ? "accepted" : "rejected")} className={filled}>
                {t("save")}
              </button>
              <button type="button" onClick={() => setDecision("rejected")} className={filled}>
                {t("rejectAll")}
              </button>
              <button type="button" onClick={() => setDecision("accepted")} className={filled}>
                {t("acceptAll")}
              </button>
            </div>

            <p className="text-xs leading-relaxed opacity-70">
              {t.rich("retention", { link: privacyLink })}
            </p>
          </div>
        ) : (
          // Buttons only: the title and wording live in "Settings". Desktop: one centred row,
          // Essential only · Settings · Accept all. Phone: the two decisions share a row and
          // split it evenly, with "Settings" on its own line beneath.
          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center sm:justify-center sm:gap-3">
            <button type="button" onClick={() => setDecision("rejected")} className={cn(outlined, "px-2 sm:px-4")}>
              {t("rejectAll")}
            </button>
            <button
              type="button"
              onClick={() => setPanel(true)}
              className="order-last col-span-2 inline-flex cursor-pointer items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold tracking-wider uppercase underline underline-offset-4 opacity-80 hover:opacity-100 sm:order-none sm:col-auto sm:py-2.5"
            >
              <Cookie size={15} aria-hidden="true" className="flex-shrink-0 no-underline" />
              {t("settings")}
            </button>
            <button type="button" onClick={() => setDecision("accepted")} className={cn(filled, "px-2 sm:px-4")}>
              {t("acceptAll")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
