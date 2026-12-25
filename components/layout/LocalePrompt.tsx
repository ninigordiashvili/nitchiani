"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { locales, type Locale } from "@/lib/i18n/config";
import { usePathname, useRouter } from "@/lib/i18n/routing";

/**
 * One-time soft prompt for visitors landing on the "wrong" locale. Compares
 * `navigator.languages` to the current URL locale; when a supported alternative ranks
 * higher in the user's browser preferences, shows a slim banner offering to switch.
 *
 * Critically, the prompt copy renders in the *suggested* locale, not the current one —
 * a Georgian-speaking visitor on `/en` should see "საიტი ხელმისაწვდომია ქართულადაც"
 * (in their own script) so they immediately recognise the site speaks their language.
 *
 * Dismissal persists in `localStorage` forever — the user said "no thanks" and we don't nag.
 */

const STORAGE_KEY = "nitchiani:locale-prompt:dismissed:v1";

/** Self-contained copy keyed by the *suggested* (target) locale. */
const PROMPT_COPY: Record<
  Locale,
  { availableIn: string; switchCta: string; dismiss: string }
> = {
  en: {
    availableIn: "This site is also available in English.",
    switchCta: "Switch to English",
    dismiss: "Dismiss",
  },
  ka: {
    availableIn: "საიტი ხელმისაწვდომია ქართულადაც.",
    switchCta: "გადართე ქართულზე",
    dismiss: "დახურვა",
  },
};

export function LocalePrompt() {
  const current = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const [suggested, setSuggested] = useState<Locale | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (localStorage.getItem(STORAGE_KEY)) return;
    } catch {
      // ignore — if storage is blocked, behave as never-dismissed
    }

    // Walk the browser's ordered language preferences. First supported locale that
    // *differs* from the current URL locale wins. Skips short codes like "en-US" by
    // trimming to the language part.
    const browserLangs = navigator.languages ?? [navigator.language];
    for (const lang of browserLangs) {
      const short = lang.toLowerCase().split("-")[0];
      if ((locales as readonly string[]).includes(short) && short !== current) {
        setSuggested(short as Locale);
        return;
      }
    }
  }, [current]);

  if (!suggested) return null;
  const copy = PROMPT_COPY[suggested];
  // On the Georgian site the sentence is in Georgian, with the button naming the other
  // language in its own: a Georgian shopper whose phone happens to be set to English should
  // not meet a banner she cannot read. (On the English site it stays in the suggested
  // language, as the comment at the top explains.)
  const sentence =
    current === "ka" && suggested === "en" ? "საიტი ინგლისურადაც არის." : copy.availableIn;

  const persistDismissal = () => {
    try {
      localStorage.setItem(STORAGE_KEY, "1");
    } catch {
      // ignore
    }
  };

  const dismiss = () => {
    setSuggested(null);
    persistDismissal();
  };

  const switchLocale = () => {
    persistDismissal();
    router.replace(pathname, { locale: suggested });
  };

  return (
    <div
      role="region"
      aria-label={sentence}
      // Laid over the top of the page rather than in the flow. It appears only after the
      // browser's language list has been read, so an in-flow bar pushed the header and the
      // whole page down ~37px a moment after first paint (Lighthouse: layout shift 0.075).
      className="absolute inset-x-0 top-0 z-[60] border-b border-black/10 shadow-sm"
      style={{ background: "var(--surface)" }}
    >
      <div className="container-shop flex items-center justify-center gap-1 py-1 pr-12 text-center text-[13px] sm:gap-3 sm:pr-14">
        {/* The sentence goes on a narrow phone: with it, the line broke in two and the banner grew
            to nearly twice the height. The button names the language by itself. */}
        <span className="opacity-80 max-[419px]:hidden">{sentence}</span>
        <button
          type="button"
          onClick={switchLocale}
          className="flex min-h-11 flex-shrink-0 cursor-pointer items-center px-2 font-medium underline underline-offset-2"
          style={{ color: "var(--color-brand-maroon)" }}
        >
          {copy.switchCta}
        </button>
      </div>
      <button
        type="button"
        onClick={dismiss}
        aria-label={copy.dismiss}
        className="absolute top-1/2 right-1 flex h-10 w-10 -translate-y-1/2 cursor-pointer items-center justify-center opacity-60 hover:opacity-100 sm:right-3"
      >
        <X size={18} />
      </button>
    </div>
  );
}
