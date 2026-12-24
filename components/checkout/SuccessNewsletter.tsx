"use client";

import { Check } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { loadSavedContact } from "@/lib/checkout/saved-contact";
import { Link } from "@/lib/i18n/routing";

/**
 * The offer to hear from us again, made after the order rather than inside the checkout.
 *
 * It used to be a tick box beside the total, where it was one more thing to read at the
 * moment of paying. Here the order is already placed, so asking costs nobody anything. The
 * consent is the shopper pressing "Subscribe" next to a visible disclosure — nothing is
 * pre-filled into a list: the email is only suggested from the contact the browser already
 * holds, and is sent only on that press, through the same endpoint as the footer's signup.
 */
export function SuccessNewsletter() {
  const t = useTranslations("checkout");
  const tf = useTranslations("footer");
  const locale = useLocale() as "en" | "ka";
  const [email, setEmail] = useState("");
  const [state, setState] = useState<"idle" | "submitting" | "success" | "error">("idle");

  useEffect(() => {
    const saved = loadSavedContact();
    if (saved?.email) setEmail(saved.email);
  }, []);

  const onSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) return;
    setState("submitting");
    try {
      const res = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: trimmed, locale }),
      });
      setState(res.ok ? "success" : "error");
    } catch {
      setState("error");
    }
  };

  return (
    <div className="w-full max-w-sm rounded-[var(--radius-lg)] border border-[var(--border-card)] bg-white p-5 text-left">
      {state === "success" ? (
        <p className="flex items-center gap-2 text-sm font-medium">
          <Check size={18} className="flex-shrink-0 text-[var(--color-brand-maroon)]" aria-hidden />
          {tf("newsletterSuccess")}
        </p>
      ) : (
        <form onSubmit={onSubmit}>
          <p className="text-sm font-medium">{t("newsletterTitle")}</p>
          <div className="mt-3 flex gap-2">
            <input
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (state === "error") setState("idle");
              }}
              placeholder={tf("emailPlaceholder")}
              aria-label={tf("emailPlaceholder")}
              autoComplete="email"
              required
              className="min-h-11 min-w-0 flex-1 rounded-md border border-black/20 bg-white px-3 text-[15px] focus:border-[var(--color-brand-ink)] focus:outline-none"
            />
            <button
              type="submit"
              disabled={state === "submitting"}
              className="btn-primary min-h-11 px-5 disabled:opacity-60"
            >
              {t("newsletterCta")}
            </button>
          </div>
          {state === "error" ? (
            <p role="alert" className="mt-2 text-xs text-[var(--color-brand-maroon)]">
              {tf("newsletterError")}
            </p>
          ) : null}
          <p className="mt-3 text-xs leading-relaxed opacity-65">
            {tf.rich("newsletterConsent", {
              link: (chunks) => (
                <Link href="/privacy" className="underline underline-offset-2">
                  {chunks}
                </Link>
              ),
            })}
          </p>
        </form>
      )}
    </div>
  );
}
