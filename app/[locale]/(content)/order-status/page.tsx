import type { Metadata } from "next";
import { Check, ChevronDown, ExternalLink, Phone } from "lucide-react";
import { setRequestLocale, getTranslations } from "next-intl/server";
import {
  WhatsAppIcon,
  formatWhatsAppNumber,
  getWhatsAppNumber,
} from "@/components/brand/WhatsAppIcon";
import { BUSINESS } from "@/lib/business";
import { Link } from "@/lib/i18n/routing";
import { getOrderByName, type OrderTracking } from "@/lib/shopify/orders";
import { getTrackingByToken } from "@/lib/echodesk/tracking";
import { localeAlternates } from "@/lib/seo";
import type { Locale } from "@/lib/i18n/config";
import { parseTrackingInput } from "@/lib/orders/tracking-input";
import { OrderNumber } from "@/components/commerce/OrderNumber";
import { ReviewInvite } from "@/components/commerce/ReviewInvite";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "orderStatus" });
  const title = t("metaTitle");
  const description = t("metaDescription");
  return {
    title,
    description,
    alternates: localeAlternates(locale, "/order-status"),
  };
}

/**
 * Order tracking page. Two render paths:
 *
 *   1. Static explainer — when there's no `?order=X` query or Shopify Admin isn't
 *      configured (local/dev), shows the same trust-anchor timeline + WhatsApp CTA
 *      this page has always had.
 *
 *   2. Live tracking — when the order resolves via `getOrderByName`, shows the
 *      derived current step (1-of-4 highlighted), the actual line items, and the
 *      carrier + tracking number + tracking URL when the fulfillment has them.
 *
 * The 4-step model matches the "How it works" modal vocabulary, so a buyer who saw
 * that on the PDP recognises the timeline here. Steps:
 *   01 Order placed → 02 Payment confirmed → 03 Hand-prepared in Tbilisi → 04 On its way
 */
export default async function OrderStatusPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<{ order?: string; token?: string }>;
}) {
  const { locale } = await params;
  const { order: orderParam, token: tokenParam } = await searchParams;
  setRequestLocale(locale);

  const [t, tWa, tNav] = await Promise.all([
    getTranslations("orderStatus"),
    getTranslations("whatsapp"),
    getTranslations("nav"),
  ]);

  const whatsappNumber = getWhatsAppNumber();

  // Two ways in, in order of reliability:
  //   1. `?token=` — the order's public_token, from the confirmation email. Works without an
  //      account and is the link we hand the customer at checkout.
  //   2. `?order=` — legacy Shopify order-name lookup, kept so older links don't break.
  //
  // A pasted value could be either, so a token lookup is tried first and the name lookup is
  // the fallback; a wrong guess costs one request, not a dead end.
  // What was typed may be the token, a pasted tracking link, or an order number — which
  // cannot be looked up, and gets its own answer below rather than a dead "not found".
  const typed = parseTrackingInput(tokenParam ?? orderParam ?? "");
  const lookup = typed.kind === "token" ? typed.token : (tokenParam ?? orderParam);
  const order =
    (lookup ? await getTrackingByToken(lookup, locale).catch(() => null) : null) ??
    (orderParam ? await getOrderByName(orderParam).catch(() => null) : null);

  const message = orderParam
    ? tWa("orderMessage", { id: orderParam })
    : tWa("orderMessageGeneric");
  const whatsappHref = `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(message)}`;

  return (
    <div className="container-shop pb-8 sm:pb-12">
      {/* The page keeps one shape whether or not an order is loaded: heading, the lookup, then
          the result beneath it. Swapping the whole page out on a hit meant the field vanished,
          so checking a second order meant going back — and the result read as a different page
          rather than an answer to what was just typed. */}
      {/* With an order found the page is the answer: the heading is kept for screen readers and
          search, the lookup's explanation goes (it explained how to get here), and the
          disclosure about the courier's page drops below the result. */}
      <header className={order ? "sr-only" : "mb-8 max-w-2xl"}>
        <p className="label-eyebrow mb-2">{t("eyebrow")}</p>
        <h1 className="font-display text-3xl leading-tight tracking-tight sm:text-4xl">
          {t("title")}
        </h1>
        {order ? null : (
          <>
            <p className="mt-4 text-sm opacity-80 sm:text-base">{t("intro")}</p>
            <p className="mt-3 text-xs leading-relaxed opacity-65 sm:text-sm">
              {t.rich("trackingNote", {
            link: (chunks) => (
              <Link href="/privacy" className="underline underline-offset-2">
                {chunks}
              </Link>
            ),
          })}
        </p>
          </>
        )}
      </header>

      {/* A found order leads the page: one plain sentence saying where it is, one big button
          to the courier's map when there is one, and a way to call. The timeline, the tracking
          number and the item list are behind "Order details" — they are for whoever wants them,
          and between them they used to bury the one answer most people come for. */}
      {order ? (
        <section className="mb-8">
          <div className="rounded-lg border border-[var(--color-brand-maroon)]/30 bg-white p-5 sm:p-7">
            {order.name ? (
              <div className="mb-3">
                <OrderNumber number={order.name} align="start" />
              </div>
            ) : null}
            <h2 className="font-display text-2xl leading-snug tracking-tight sm:text-3xl">
              {t(`headline${order.step}`)}
            </h2>
            {/* Four dots, the filled ones being how far it has got: readable without reading. */}
            <div className="mt-4 flex items-center gap-2" role="img" aria-label={t("stepOf", { current: order.step, total: 4 })}>
              {[1, 2, 3, 4].map((n) => (
                <span
                  key={n}
                  className="h-2.5 flex-1 rounded-full"
                  style={{
                    background: n <= order.step ? "var(--color-brand-maroon)" : "color-mix(in oklab, var(--color-brand-ink) 12%, transparent)",
                  }}
                />
              ))}
            </div>
            <p className="mt-2 text-sm opacity-70">{t("stepOf", { current: order.step, total: 4 })}</p>

            <div className="mt-6 flex flex-col gap-3">
              {order.tracking?.url ? (
                <a
                  href={order.tracking.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="btn-primary min-h-14 w-full text-base"
                >
                  <ExternalLink size={18} aria-hidden />
                  {t("trackBig")}
                </a>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <a href={`tel:+${whatsappNumber}`} className="btn-ghost min-h-14 text-base">
                  <Phone size={18} aria-hidden />
                  {tNav("callUs")}
                </a>
                <a
                  href={whatsappHref}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="btn-ghost min-h-14 text-base"
                >
                  <WhatsAppIcon size={18} />
                  {t("openWhatsApp")}
                </a>
              </div>
            </div>
          </div>

          <details className="group mt-4 rounded-lg border border-black/10">
            <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-5 text-base font-medium [&::-webkit-details-marker]:hidden">
              {t("detailsToggle")}
              <ChevronDown size={18} aria-hidden className="transition-transform group-open:rotate-180" />
            </summary>
            <div className="px-5 pt-2 pb-5">
              <LiveTracking order={order} locale={locale} />
            </div>
          </details>
        </section>
      ) : null}

      {order ? (
        <p className="mb-8 text-xs leading-relaxed opacity-65 sm:text-sm">
          {t.rich("trackingNote", {
            link: (chunks) => (
              <Link href="/privacy" className="underline underline-offset-2">
                {chunks}
              </Link>
            ),
          })}
        </p>
      ) : (
        <OrderLookup t={t} defaultValue={lookup} />
      )}

      {order ? null : typed.kind === "orderNumber" ? (
        /* An order number: say why it can't be looked up, and what to do instead. */
        <div
          role="status"
          className="mb-10 rounded-lg border p-5"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <p className="font-display text-lg tracking-tight">{t("looksLikeOrderNumberTitle")}</p>
          <p className="mt-2 max-w-md text-sm opacity-75">
            {t("looksLikeOrderNumberDesc", { number: typed.number })}
          </p>
        </div>
      ) : lookup ? (
        /* A code was supplied but nothing came back — say so plainly, directly under the
           field it was typed into. */
        <div
          role="status"
          className="mb-10 rounded-lg border p-5"
          style={{ borderColor: "var(--border-soft)" }}
        >
          <p className="font-display text-lg tracking-tight">{t("notFoundTitle")}</p>
          <p className="mt-2 max-w-md text-sm opacity-75">{t("notFoundDesc")}</p>
        </div>
      ) : null}

      {order ? null : (
      <div className="rounded-lg border border-black/10 p-5 sm:p-6">
        <p className="label-eyebrow mb-2">{t("contactEyebrow")}</p>
        <p className="font-display text-xl tracking-tight sm:text-2xl">{t("contactTitle")}</p>
        <p className="mt-2 max-w-md text-sm opacity-75">
          {t.rich("contactDesc", {
            phone: formatWhatsAppNumber(whatsappNumber),
            email: BUSINESS.email,
            link: (chunks) => (
              <Link href="/terms" className="underline underline-offset-2">
                {chunks}
              </Link>
            ),
          })}
        </p>
        <a
          href={whatsappHref}
          target="_blank"
          rel="noreferrer noopener"
          className="btn-primary mt-5"
        >
          <WhatsAppIcon size={16} />
          {t("openWhatsApp")}
        </a>
      </div>
      )}
    </div>
  );
}

/** Real-order timeline — current step highlighted, completed steps checked, future steps muted. */
async function LiveTracking({
  order,
  locale,
}: {
  order: OrderTracking;
  locale: Locale;
}) {
  const t = await getTranslations("orderStatus");

  const stepCopy = [
    t("step1"),
    t("step2"),
    t("step3"),
    t("step4"),
  ];

  const placedAt = order.createdAt
    ? new Intl.DateTimeFormat(locale === "ka" ? "ka-GE" : "en-US", {
        year: "numeric",
        month: "long",
        day: "numeric",
      }).format(new Date(order.createdAt))
    : null;

  return (
    <div className="mb-10 space-y-8">
      {/* Step timeline */}
      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {stepCopy.map((label, idx) => {
          const stepNumber = (idx + 1) as 1 | 2 | 3 | 4;
          const completed = stepNumber < order.step;
          const current = stepNumber === order.step;
          return (
            <li
              key={idx}
              aria-current={current ? "step" : undefined}
              className={`flex items-start gap-3 rounded-md border p-4 transition-colors ${
                current
                  ? "border-[var(--color-brand-maroon)]"
                  : completed
                    ? "border-black/15"
                    : "border-black/10 opacity-60"
              }`}
            >
              <span
                className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums"
                style={{
                  background:
                    completed || current
                      ? "color-mix(in oklab, var(--color-brand-maroon) 10%, transparent)"
                      : "color-mix(in oklab, var(--color-brand-ink) 5%, transparent)",
                  color:
                    completed || current
                      ? "var(--color-brand-maroon)"
                      : "var(--color-brand-ink)",
                }}
              >
                {completed ? <Check size={16} /> : `0${stepNumber}`}
              </span>
              {/* The number already sits in the badge to the left — repeating it above the
                  label rendered every step twice ("01 / 01 Order placed"). */}
              <p className="self-center text-sm font-medium leading-tight">{label}</p>
            </li>
          );
        })}
      </ol>

      {/* Tracking number + carrier — only when fulfillment has it */}
      {order.tracking?.number ? (
        <div className="rounded-md border border-black/10 p-4 sm:p-5">
          <p className="label-eyebrow mb-2">{t("trackingLabel")}</p>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
            {order.tracking.company ? (
              <span className="font-medium">{order.tracking.company}</span>
            ) : null}
            <span className="font-mono tabular-nums opacity-90">{order.tracking.number}</span>
          </div>
          {order.tracking.url ? (
            <a
              href={order.tracking.url}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium tracking-[0.16em] uppercase opacity-80 hover:opacity-100"
            >
              {t("trackingCta")}
              <ExternalLink size={12} />
            </a>
          ) : null}
        </div>
      ) : null}

      {/* Once it is on its way, ask how it went — see ReviewInvite for why this is a
          WhatsApp link rather than a form. */}
      {order.step >= 4 ? <ReviewInvite orderNumber={order.name} /> : null}

      {/* Order summary: items + placement date */}
      <div className="rounded-md border border-black/10 p-4 sm:p-5">
        <div className="mb-3 flex items-baseline justify-between gap-3">
          <p className="label-eyebrow">{t("orderItems")}</p>
          {placedAt ? (
            <p className="text-xs tabular-nums opacity-60">{placedAt}</p>
          ) : null}
        </div>
        <ul className="space-y-2 text-sm">
          {order.lines.map((line, i) => (
            <li key={i} className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 truncate">
                {line.title}
                {line.variantTitle ? (
                  <span className="opacity-60"> · {line.variantTitle}</span>
                ) : null}
              </span>
              <span className="flex-shrink-0 tabular-nums opacity-70">× {line.quantity}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/**
 * Order-number lookup. A plain GET form submitting to this same route, so it works without
 * JavaScript and leaves a shareable/bookmarkable `?order=` URL — which is also the link the
 * confirmation email points at.
 *
 * Deliberately not behind an account: the order number is the credential. `getOrderByName`
 * matches an exact name, so there is nothing to enumerate usefully, and the response exposes
 * only fulfilment state — no address, no contact details, no payment data.
 */
function OrderLookup({
  t,
  defaultValue,
}: {
  t: Awaited<ReturnType<typeof getTranslations<"orderStatus">>>;
  defaultValue?: string;
}) {
  return (
    <form
      method="get"
      className="mb-10 rounded-lg border p-5 sm:p-6"
      style={{ borderColor: "var(--border-soft)" }}
    >
      <label htmlFor="order-lookup" className="mb-2 block text-sm font-semibold text-[var(--color-brand-ink)]">
        {t("lookupLabel")}
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          id="order-lookup"
          name="token"
          type="text"
          autoComplete="off"
          required
          defaultValue={defaultValue ?? ""}
          placeholder={t("lookupPlaceholder")}
          // White on the cream card with a firm edge, so the field reads as the place to type.
          className="w-full rounded-md border border-black/25 bg-white px-3.5 py-3 text-base text-[var(--color-brand-ink)] shadow-sm outline-none transition-colors placeholder:text-black/45 hover:border-black/40 focus:border-[var(--color-brand-ink)] focus:ring-2 focus:ring-[color-mix(in_oklab,var(--color-brand-maroon)_25%,transparent)]"
        />
        <button type="submit" className="btn-primary shrink-0 justify-center">
          {t("lookupCta")}
        </button>
      </div>
      <p className="mt-2 text-xs opacity-75">{t("lookupHint")}</p>
    </form>
  );
}
