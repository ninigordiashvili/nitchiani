"use client";

import { pickupAddress } from "@/lib/business";
import { rememberOrderSnapshot } from "@/lib/analytics/purchase";
import { CURRENCY, trackEvent } from "@/lib/analytics/ga";
import { useCookieConsent } from "@/lib/ui/cookie-consent";
import { useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useShopOpen } from "@/lib/ui/use-shop-open";
import { useStoreClosure } from "@/lib/ui/use-store-closure";
import { loadSavedContact, saveContact, type SavedContact } from "@/lib/checkout/saved-contact";
import { rememberPendingPayment } from "@/lib/cart/pending-payment";
import { RemovedUnavailableNotice } from "@/components/cart/RemovedUnavailableNotice";
import { BankLogo, type Bank } from "@/components/commerce/BankLogo";
import { CardBrandLogos } from "@/components/commerce/CardBrandLogos";
import {
  AlertCircle,
  ArrowRight,
  Banknote,
  X,
  Check,
  CreditCard,
  Loader2,
  MapPin,
  Minus,
  Navigation,
  Phone,
  Plus,
  RefreshCw,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import Image from "next/image";
import { Link, useRouter } from "@/lib/i18n/routing";
import { getWhatsAppNumber } from "@/components/brand/WhatsAppIcon";
import { useCart } from "@/lib/cart/store";
import { isAtStockLimit } from "@/lib/cart/stock";
import { formatPrice } from "@/lib/money";
import type { Locale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";
import { BLUR_DATA_URL, safeImageSrc } from "@/lib/images";
import { CouponField } from "@/components/cart/CouponField";
import { HowItWorksButton } from "@/components/cart/HowItWorksButton";
import { AddressPicker } from "@/components/checkout/AddressPicker";
import { CityPicker } from "@/components/checkout/CityPicker";
import { type CardOption, cardOptions, type PaymentAvailability } from "@/lib/echodesk/payments";
import type { DeliveryChoice } from "@/lib/echodesk/shipping";
import type { EchoDeskStoreConfig } from "@/lib/echodesk/types";
import { ClarifyDetailsModal } from "@/components/checkout/ClarifyDetailsModal";
import { getShippingQuoteAction } from "@/app/actions/shipping";
import { courierTime } from "@/lib/checkout/couriers";
import { cityName, GEORGIAN_CITIES } from "@/lib/checkout/georgian-cities";
import { nameInScript } from "@/lib/checkout/person-name";
import { quoteItems, type ShippingResolution } from "@/lib/echodesk/shipping";
import { PhoneInput } from "@/components/commerce/PhoneInput";

/**
 * Built per-render from the message bundle rather than declared at module scope, so the
 * shopper reads validation errors in their own language. They used to surface zod's raw
 * strings — "Enter a valid phone number", "Required" — in English on the Georgian storefront.
 */
type Translate = ReturnType<typeof useTranslations>;

/**
 * `pickup` relaxes the address and city: a shopper collecting from the store has nowhere to
 * be delivered to, and demanding an address from them only invents one nobody will use.
 */
const buildCheckoutSchema = (t: Translate, { pickup }: { pickup: boolean }) => z.object({
  firstName: z.string().trim().min(1, t("checkout.validation.required")),
  // Required: EchoDesk rejects an order without it ("Missing required fields: last_name"),
  // so leaving it optional here only moves the failure to the last step of checkout.
  lastName: z.string().trim().min(1, t("checkout.validation.required")),
  // Canonical E.164 phone. `+` followed by 7–15 digits, leading digit 1–9. The PhoneInput
  // component now accepts diaspora numbers (US/UK/DE/IL/TR/FR/IT/ES/RU) in addition to
  // Georgia (+995), so the schema is loosened to the generic E.164 shape. The PhoneInput
  // itself clamps each country's local digits length, so an obviously-broken value can't
  // get this far.
  phone: z.string({ required_error: t("checkout.validation.phone") })
    .regex(/^\+[1-9]\d{6,14}$/, t("checkout.validation.phone"))
    .refine((v) => !v.startsWith("+995") || v.length === 13, t("checkout.validation.phone")),
  // Required for the same reason as the surname: EchoDesk's guest checkout lists `email`
  // among its required fields and rejects the order without one. Asking here costs a field;
  // not asking cost the whole order, after the shopper had filled the form in.
  email: z
    .string()
    .trim()
    .min(1, t("checkout.validation.required"))
    .email(t("checkout.validation.email")),
  address: pickup ? z.string().optional() : z.string({ required_error: t("checkout.validation.address") }).trim().min(3, t("checkout.validation.address")),
  // Coordinates from the Places picker or a dragged map pin. Optional throughout: many
  // Tbilisi buildings aren't in Places, and typed-only addresses must still check out.
  lat: z.number().optional(),
  lng: z.number().optional(),
  city: pickup ? z.string().optional() : z.string({ required_error: t("checkout.validation.required") }).trim().min(1, t("checkout.validation.required")),
  notes: z.string().optional(),
  // Marketing consent, and nothing else, is what this tick covers. It is deliberately NOT
  // required to place an order and NOT pre-ticked: we are the controller, so the lawfulness of
  // every consent collected here is ours to answer for, and a consent that was a condition of
  // buying — or that the shopper never actively gave — is not a consent. The delivery
  // transfers themselves need no tick; they are contract performance, and the disclosure above
  // the submit button is what informs the shopper of them.
  paymentMethod: z.enum(["bank_transfer", "cod", "bog_card", "tbc_card"]),
});
type CheckoutInput = z.infer<ReturnType<typeof buildCheckoutSchema>>;

/**
 * Bank transfer is hidden from checkout for now. Everything behind it — the option, the chat
 * hand-off, the copy — stays in place; set this to true to bring it back.
 */
const SHOW_BANK_TRANSFER = false;

export function CheckoutForm({
  payments,
  delivery,
  pickup,
}: {
  /** What the tenant actually has switched on — see lib/echodesk/payments.ts. */
  payments: PaymentAvailability;
  /** The shop's delivery methods, including a pickup one if it configures it. */
  delivery: DeliveryChoice[];
  /** Store address, when collection is offered. */
  pickup: NonNullable<EchoDeskStoreConfig["pickup"]> | null;
}) {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const cart = useCart();
  const { decision: cookieDecision } = useCookieConsent();
  // GA4 `begin_checkout`: once per visit to this page, when the bag has loaded and analytics
  // consent exists. Counts the page being opened, which is what "reached checkout" means.
  const beganCheckout = useRef(false);
  useEffect(() => {
    if (beganCheckout.current || cookieDecision !== "accepted" || cart.lines.length === 0) return;
    beganCheckout.current = true;
    trackEvent("begin_checkout", {
      currency: CURRENCY,
      value: Number.parseFloat(cart.subtotal.amount),
      items: cart.lines.map((l) => ({
        item_id: l.productHandle,
        item_name: l.productTitle,
        item_variant: l.variantTitle,
        price: Number.parseFloat(l.unitPrice.amount),
        quantity: l.quantity,
      })),
    });
  }, [cookieDecision, cart.lines, cart.subtotal.amount]);
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // Outside working hours (lib/shop-hours.ts) the quote leaves out the instant couriers, so it is
  // asked again when the clock crosses 10:00 or midnight.
  const shopOpen = useShopOpen();
  // The planned pause: no order can be placed while it lasts (the server refuses one too).
  const paused = useStoreClosure() === "closed";

  /** Maps an API error key to localised copy, falling back to the generic failure line. */
  const translateCheckoutError = (key: unknown): string => {
    if (typeof key !== "string" || !key) return t("checkout.errors.orderFailed");
    // `t.has` guards keys added server-side that this bundle doesn't know yet.
    const path = `checkout.errors.${key}`;
    return t.has(path as never) ? t(path as never) : t("checkout.errors.orderFailed");
  };
  /**
   * What the form opens on. Card when the shop can take it, then cash on delivery, and
   * bank transfer last — it is the one that always works, because it needs no gateway, so
   * it is the right floor rather than the right default.
   */
  // One option per bank the shop has live, read from the tenant — a bank switched off in
  // EchoDesk drops out here without a deploy.
  const cards = payments.card ? cardOptions(payments.providers) : [];
  // Bank transfer is switched off for now (SHOW_BANK_TRANSFER) but kept intact. It still
  // appears if it's the only way left to pay — cards off and no cash on delivery — so the
  // checkout never ends up with nothing to choose.
  const showCashOnDelivery = payments.cashOnDelivery;
  const showBankTransfer = SHOW_BANK_TRANSFER || (cards.length === 0 && !showCashOnDelivery);

  const defaultPaymentMethod: CheckoutInput["paymentMethod"] = cards[0]
    ? cards[0].method
    : showCashOnDelivery
      ? "cod"
      : "bank_transfer";

  // Bank transfer can't complete on the site — EchoDesk has no equivalent and the order is
  // refused — so placing the order hands the shopper a chat instead.
  const [clarifyOpen, setClarifyOpen] = useState(false);

  /**
   * Delivery, priced from the address as it is typed. Null means it can't be priced — the
   * tenant has no courier and no configured method — and the summary then shows no delivery
   * line at all, which is the state today.
   *
   * Only an estimate: the order route prices it again and that is what gets charged. Both ask
   * the same endpoint with the same address, so they agree.
   */
  const [shipping, setShipping] = useState<ShippingResolution>({ status: "unpriced" });
  const [waitingForQuote, setWaitingForQuote] = useState(false);

  /**
   * The delivery method the shopper picked. Defaults to the shop's first, which is what the
   * server would have chosen anyway, so the chooser changes nothing until it is used.
   */
  const [methodId, setMethodId] = useState<number | null>(delivery[0]?.methodId ?? null);
  const chosen = delivery.find((m) => m.methodId === methodId) ?? null;

  /**
   * Collection at the store instead of delivery. Free, and needs no address pricing at all —
   * so it also sidesteps the courier quote and the map pin it would otherwise require.
   *
   * Courier is the default even where collection is offered: most orders are delivered, and
   * defaulting to collection would quietly send parcels nobody is coming to fetch.
   */
  const [isPickup, setIsPickup] = useState(false);

  /**
   * The schema follows `isPickup`, but react-hook-form keeps the resolver it was created
   * with. So the resolver reads the current schema through a ref rather than capturing one.
   */
  const checkoutSchema = useMemo(() => buildCheckoutSchema(t, { pickup: isPickup }), [t, isPickup]);
  const schemaRef = useRef(checkoutSchema);
  schemaRef.current = checkoutSchema;

  /**
   * The courier the shopper picked from the quote. Null means "whichever the quote led with",
   * which is the cheapest — a sensible default nobody has to think about.
   */
  const [courierKey, setCourierKey] = useState<string | null>(null);
  // True only while a quote is actually in flight — not during the debounce, or every
  // keystroke would flash a spinner at the shopper.
  const [quoting, setQuoting] = useState(false);
  // Bumped by the retry button: the quote depends on the address, and re-asking for the
  // same address needs something in the dependency list to actually change.
  const [quoteAttempt, setQuoteAttempt] = useState(0);
  const [noteOpen, setNoteOpen] = useState(false);

  // Mobile-only two-step flow: 1 = contact/shipping, 2 = payment + place order.
  // Desktop ignores `step` entirely because both fieldsets are rendered side-by-side via
  // the existing `lg:grid-cols-[1fr_360px]` layout.
  const [step, setStep] = useState<1 | 2>(1);

  const {
    control,
    register,
    handleSubmit,
    trigger,
    watch,
    setValue,
    reset,
    clearErrors,
    formState: { errors },
  } = useForm<CheckoutInput>({
    resolver: (values, context, options) => zodResolver(schemaRef.current)(values, context, options),
    defaultValues: {
      // No city is pre-filled. A value the shopper did not choose is one they have to
      // notice and clear, and it silently ships every unread order to the capital.
      paymentMethod: defaultPaymentMethod,
    },
  });

  // Pre-fill the form from saved contact (set by a previous successful checkout). Runs on
  // mount so we don't mismatch SSR; `reset` is RHF's way to swap defaults without losing
  // the form's other state (errors, dirty flags reset cleanly).
  useEffect(() => {
    const saved = loadSavedContact();
    // Most orders go to Tbilisi, so the city starts there rather than empty; choosing a place
    // on the map, or typing another city, replaces it. Collection needs no city at all.
    const tbilisi = GEORGIAN_CITIES.find((c) => c.en === "Tbilisi");
    const defaultCity = tbilisi ? cityName(tbilisi, locale) : "";
    if (!saved) {
      if (defaultCity) setValue("city", defaultCity);
      return;
    }
    reset({
      ...saved,
      paymentMethod: defaultPaymentMethod,
      city: saved.city || defaultCity,
    });
    // Mount-only on purpose: re-running when `defaultPaymentMethod` changes would overwrite
    // whatever the shopper has typed, and the shop's payment settings don't change mid-visit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reset]);

  // Keep what is typed as it is typed, so an attempt that is abandoned (or fails at the last
  // step) still leaves the next visit pre-filled. Debounced, and merged over the saved copy:
  // an empty field never erases a value already kept, and the first render's empty form
  // cannot wipe the contact this device remembered. Stays on this device (localStorage).
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sub = watch((v) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const previous = loadSavedContact();
        const pick = (key: keyof SavedContact) => {
          const next = (v[key] ?? "").toString().trim();
          return next || previous?.[key] || "";
        };
        const draft: SavedContact = {
          firstName: pick("firstName"),
          lastName: pick("lastName"),
          email: pick("email"),
          phone: pick("phone"),
          address: pick("address"),
          city: pick("city"),
        };
        if (Object.values(draft).some(Boolean)) saveContact(draft);
      }, 600);
    });
    return () => {
      clearTimeout(timer);
      sub.unsubscribe();
    };
  }, [watch]);

  // An "enter your address" left over from a delivery attempt would read as still required
  // once the shopper has switched to collecting it themselves.
  useEffect(() => {
    if (isPickup) clearErrors(["address", "city"]);
  }, [isPickup, clearErrors]);

  const paymentMethod = watch("paymentMethod");
  const addressValue = watch("address");
  const notesValue = watch("notes");
  const addressRef = useRef<HTMLLabelElement>(null);
  const cityValue = watch("city");
  const latValue = watch("lat");
  const lngValue = watch("lng");
  const subtotalAmount = cart.subtotal.amount;
  const items = useMemo(() => quoteItems(cart.lines), [cart.lines]);
  const pin = useMemo(() => latValue != null && lngValue != null
    ? { lat: latValue, lng: lngValue } : null, [latValue, lngValue]);

  useEffect(() => {
    // Invalidate the previous price immediately, including during the debounce.
    let stale = false;
    setShipping({ status: "unpriced" });
    setQuoting(false);
    const street = addressValue?.trim() ?? "";
    const city = cityValue?.trim() ?? "";
    const ready = !isPickup && items.length > 0 && !!street && !!city;
    setWaitingForQuote(ready);
    if (!ready) return;
    const timer = setTimeout(() => {
      setQuoting(true);
      void getShippingQuoteAction(
        locale,
        Number.parseFloat(subtotalAmount),
        { street, city, lat: latValue, lng: lngValue },
        items,
      )
        .then((r) => {
          if (stale) return;
          setShipping(r);
          // Keep the shopper's courier if the new quote still offers it. Clearing it meant
          // that deleting a line — or any edit that re-quotes — silently swapped their choice
          // back to the cheapest option, so someone who picked a 45-minute delivery could end
          // up booked onto a four-day one without being told.
          setCourierKey((current) =>
            current && r.status === "priced"
              ? ((r.option.couriers ?? []).some((c) => c.key === current) ? current : null)
              : null,
          );
        })
        .catch(() => {
          if (!stale) setShipping({ status: "unavailable" });
        })
        .finally(() => {
          if (!stale) {
            setQuoting(false);
            setWaitingForQuote(false);
          }
        });
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [isPickup, addressValue, cityValue, latValue, lngValue, subtotalAmount, items, locale, quoteAttempt, shopOpen]);

  /**
   * What the summary shows for delivery.
   *
   * A live courier quote wins — it prices the actual pin. Otherwise the chosen method decides,
   * so switching to collection drops the charge in the UI immediately rather than after a
   * round trip. `shipping.price === 0` means the server applied the free-shipping threshold,
   * which overrides the method's own price.
   */
  const priced = shipping.status === "priced" ? shipping.option : null;
  const couriers = priced?.couriers ?? [];
  const pickupLabel =
    pickup &&
    locale === "ka" &&
    /sairme/i.test(pickup.address ?? "") &&
    /\b5\b/.test(pickup.address ?? "")
      ? "თბილისი, საირმის ქ. 5"
      : [pickup?.address, pickup?.city].filter(Boolean).join(", ");
  // What Google Maps is asked to find. The shop's own wording when the pickup is the known
  // Sairme Street address — its name is the one Maps recognises — otherwise whatever EchoDesk holds.
  const pickupMapsQuery =
    pickup && /sairme/i.test(pickup.address ?? "")
      ? pickupAddress(locale)
      : [pickup?.address, pickup?.city, locale === "ka" ? "საქართველო" : "Georgia"].filter(Boolean).join(", ");
  const chosenCourier = couriers.find((c) => c.key === courierKey) ?? null;
  /** True while the thing standing between the shopper and the order is the delivery price. */
  const deliveryBlocked =
    !isPickup && (shipping.status === "needsLocation" || shipping.status === "unavailable");

  useEffect(() => {
    if (!deliveryBlocked) {
      setSubmitError((error) => error === t("checkout.errors.deliveryNeedsLocation") ||
        error === t("checkout.errors.deliveryUnavailable") ? null : error);
    }
  }, [deliveryBlocked, t]);

  const shippingAmount = (() => {
    if (isPickup) return 0;
    if (!priced) return 0;
    // A picked courier decides; otherwise the quote's own default.
    if (priced.source === "quote") return chosenCourier ? chosenCourier.price : priced.price;
    if (priced.price === 0) return 0;
    return chosen ? chosen.price : priced.price;
  })();
  const displayTotal = {
    amount: (Number.parseFloat(cart.total.amount) + shippingAmount).toFixed(2),
    currencyCode: cart.total.currencyCode,
  };

  if (cart.lines.length === 0) {
    return (
      <div className="container-shop flex min-h-[60vh] flex-col items-center justify-center gap-3 py-12 text-center">
        <RemovedUnavailableNotice className="mb-3 max-w-md" />
        <h1 className="font-display text-3xl">{t("cart.empty")}</h1>
        <p className="text-sm opacity-70">{t("cart.emptyDesc")}</p>
        {/* Without this the screen is a dead end: it says the bag is empty and offers no way
            to fill it, which is reachable now that the last item can be removed from the
            summary itself. */}
        <Link href="/shop" className="btn-primary mt-2">
          {t("cart.seeAllProducts")}
        </Link>
      </div>
    );
  }

  const advanceToPayment = async () => {
    const ok = await trigger([
      "firstName",
      "lastName",
      "phone",
      "email",
      "address",
      "city",
    ], { shouldFocus: true });
    if (!ok) {
      requestAnimationFrame(() => document.querySelector("[data-invalid=true] input")?.scrollIntoView({ block: "center" }));
      return;
    }
    if (!isPickup && (waitingForQuote || deliveryBlocked)) {
      addressRef.current?.scrollIntoView({ block: "center" });
      return;
    }
    setStep(2);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const backToShipping = () => {
    setStep(1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const onSubmit = async (values: CheckoutInput) => {
    // The server refuses an unpinned courier order with 400 `deliveryNeedsLocation`, and
    // rightly — but letting the round-trip deliver that verdict means the shopper fills the
    // whole form, picks a payment method, presses the button and only then learns what was
    // missing, in a message at the other end of the page. Caught here instead, next to the
    // field that fixes it and before anything is sent.
    if (!isPickup && waitingForQuote) return;
    if (deliveryBlocked) {
      setSubmitError(t(shipping.status === "needsLocation"
        ? "checkout.errors.deliveryNeedsLocation" : "checkout.errors.deliveryUnavailable"));
      setStep(1);
      addressRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch("/api/checkout/initiate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...values,
          locale,
          lines: cart.lines.map((l) => ({
            variantId: l.variantId,
            productHandle: l.productHandle,
            productTitle: l.productTitle,
            variantTitle: l.variantTitle,
            unitPrice: l.unitPrice,
            quantity: l.quantity,
          })),
          subtotal: cart.subtotal,
          shippingMethodId: isPickup ? null : methodId,
          pickup: isPickup,
          courierKey: isPickup ? null : (chosenCourier?.key ?? null),
          couponCode: cart.coupon?.code ?? null,
          discount: cart.discount,
          total: cart.total,
        }),
      });
      const data = (await res.json()) as {
        /** Set when a line exceeded stock — lets us name the product and what's left. */
        stock?: { product: string; available: number };
        /** Set when a line names a product the shop no longer sells. */
        unavailable?: { product?: string };
        /** Short backend reason, sent only when the failure is one we could not classify. */
        detail?: string;
        orderId?: string;
        /** Public order token, when the backend issues one — used to build the tracking link. */
        trackingToken?: string;
        redirectUrl?: string;
        error?: string;
      };
      // The API answers with a stable key, never a sentence, so the message the shopper reads
      // is rendered in their own language here rather than echoed from the server in English.
      if (!res.ok) {
        // The one failure we can describe exactly. Rendered from our own message bundle with
        // the backend's product name and count filled in, so the shopper reads their own
        // language and knows precisely what to change.
        if (data.stock) {
          const { product, available } = data.stock;
          // "Only 0 left" is not an instruction. When nothing remains, the fix is to remove
          // the line, so the message says that instead.
          throw new Error(
            available > 0
              ? t("checkout.errors.insufficientStock", { product, count: available })
              : t("checkout.errors.insufficientStockNone", { product }),
          );
        }
        // Also exact: a product removed from the shop since it went in the bag. Without this
        // the shopper only saw "couldn't place the order", with nothing to change.
        if (data.unavailable) {
          throw new Error(
            data.unavailable.product
              ? t("checkout.errors.itemUnavailableNamed", { product: data.unavailable.product })
              : t("checkout.errors.itemUnavailable"),
          );
        }
        const base = translateCheckoutError(data.error);
        throw new Error(
          typeof data.detail === "string" && data.detail ? `${base} (${data.detail})` : base,
        );
      }

      // Persist the contact + shipping fields for the next checkout. We save BEFORE the
      // redirect so card-payment users (who leave the site to BOG/TBC) still benefit on
      // their next visit even though we never reach the success page handler here.
      // A pickup order may leave the address blank; that shouldn't erase the address saved
      // from an earlier delivery, which the next order will want back.
      // For the success page's GA4 `purchase`: the bag is gone by then.
      rememberOrderSnapshot({
        value: Number.parseFloat(cart.total.amount),
        items: cart.lines.map((l) => ({
          item_id: l.productHandle,
          item_name: l.productTitle,
          item_variant: l.variantTitle,
          price: Number.parseFloat(l.unitPrice.amount),
          quantity: l.quantity,
        })),
        orderId: data.redirectUrl ? undefined : data.orderId,
        token: data.redirectUrl ? data.trackingToken : undefined,
      });
      const previous = loadSavedContact();
      saveContact({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email ?? "",
        phone: values.phone,
        address: values.address?.trim() || previous?.address || "",
        city: values.city?.trim() || previous?.city || "",
      });

      if (data.redirectUrl) {
        // The bag stays until the payment is confirmed — see lib/cart/pending-payment.ts.
        // Carries the code too, so it can be marked spent once the payment goes through —
        // not now, because a failed payment should leave the shopper their discount.
        rememberPendingPayment(data.trackingToken, cart.coupon?.code);
        // BOG hosted payment page — clear cart only after payment confirms via webhook,
        // but redirect now so the customer can complete payment.
        window.location.href = data.redirectUrl;
        return;
      }

      if (!data.orderId) throw new Error(t("checkout.errors.orderFailed"));
      cart.clear();
      // `trackingToken` is the order's public token when the backend issues one. Carrying it
      // through is what lets the success page hand the customer a working tracking link —
      // without it they'd have nothing to look the order up with.
      const trackingQs = data.trackingToken
        ? `&token=${encodeURIComponent(data.trackingToken)}`
        : "";
      router.push(`/checkout/success?order=${encodeURIComponent(data.orderId)}${trackingQs}`);
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : t("checkout.errors.orderFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container-shop pb-8 sm:pb-12">
      {paused ? (
        <div role="status" className="mb-6 rounded-lg border border-[var(--color-brand-maroon)]/40 bg-white p-4 sm:p-5">
          <p className="font-display text-xl leading-snug">{t("closure.checkoutTitle")}</p>
          <p className="mt-1.5 text-sm leading-relaxed opacity-80">{t("closure.checkoutBody")}</p>
        </div>
      ) : null}
      <RemovedUnavailableNotice className="mb-4" />
      <h1 className="font-display mb-6 text-3xl tracking-tight sm:mb-8 sm:text-4xl">
        {t("checkout.title")}
      </h1>

      {/* Mobile step indicator. Desktop has both fieldsets visible at once so the indicator
          is irrelevant there — `sm:hidden` removes it from the wider layout entirely. */}
      <div className="mb-6 flex items-center gap-2 sm:hidden">
        {/* Both steps are tappable. Step 2 goes through the same check as "Continue to payment",
            so it cannot be used to skip the delivery details. */}
        <button
          type="button"
          onClick={backToShipping}
          aria-current={step === 1 ? "step" : undefined}
          className="flex cursor-pointer items-center gap-2"
        >
          <StepBadge num={1} state={step === 1 ? "active" : "done"} />
          <span className={cn("text-xs", step === 1 ? "font-medium" : "opacity-70")}>
            {t("checkout.stepContact")}
          </span>
        </button>
        <span className="mx-1 h-px flex-1 bg-black/10" />
        <button
          type="button"
          onClick={step === 1 ? advanceToPayment : undefined}
          aria-current={step === 2 ? "step" : undefined}
          className="flex cursor-pointer items-center gap-2"
        >
          <StepBadge num={2} state={step === 2 ? "active" : "future"} />
          <span className={cn("text-xs", step === 2 ? "font-medium" : "opacity-70")}>
            {t("checkout.stepPayment")}
          </span>
        </button>
      </div>

      <form
        onSubmit={handleSubmit(onSubmit)}
        className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,1fr)_360px]"
      >
        <div className="min-w-0">
          {/* How the order is received, when the shop offers a choice: collection at the
                  store, or a courier. Collection comes from the tenant's pickup settings — it
                  is not a shipping method, so a shop can offer it without configuring one.

                  Hidden entirely when there is nothing to choose between. */}
          {pickup || delivery.length > 1 ? (
            <fieldset className={cn("mb-6 min-w-0", step === 2 && "hidden sm:block")}>
              <legend className="sr-only">
                {t("checkout.receiveHow")}
              </legend>
              <div className="grid gap-2 sm:grid-cols-2 sm:items-stretch">
                {delivery.map((m) => (
                  <label
                    key={m.methodId}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-white/60 px-3 py-3 text-base transition-colors",
                      !isPickup && methodId === m.methodId
                        ? "border-[var(--color-brand-ink)]"
                        : "border-black/15 hover:border-black/30",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="receiveHow"
                        className="accent-[var(--color-brand-ink)]"
                        checked={!isPickup && methodId === m.methodId}
                        onChange={() => {
                          setIsPickup(false);
                          setMethodId(m.methodId);
                        }}
                      />
                      <span>
                        {m.label}
                        {m.estimatedDays ? (
                          <span className="ml-1 text-sm text-stone-700">
                            · {t("checkout.deliveryDays", { count: m.estimatedDays })}
                          </span>
                        ) : null}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      {m.price > 0 ? (
                        <span className="tabular-nums">
                          {formatPrice(
                            {
                              amount: m.price.toFixed(2),
                              currencyCode: cart.subtotal.currencyCode,
                            },
                            locale,
                          )}
                        </span>
                      ) : null}
                      <Truck size={22} className="flex-shrink-0" aria-hidden />
                    </span>
                  </label>
                ))}

                {/* Courier stays selectable even with no flat method configured — the price
                        then comes from the courier quote, which needs the address below. */}
                {delivery.length === 0 ? (
                  <label
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-white/60 px-3 py-3 text-base transition-colors",
                      !isPickup
                        ? "border-[var(--color-brand-ink)]"
                        : "border-black/15 hover:border-black/30",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="receiveHow"
                        className="accent-[var(--color-brand-ink)]"
                        checked={!isPickup}
                        onChange={() => setIsPickup(false)}
                      />
                      <span>{t("checkout.courierDelivery")}</span>
                    </span>
                    <Truck size={22} className="flex-shrink-0" aria-hidden />
                  </label>
                ) : null}

                {pickup ? (
                  <label
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-3 rounded-md border bg-white/60 px-3 py-3 text-base transition-colors",
                      isPickup
                        ? "border-[var(--color-brand-ink)]"
                        : "border-black/15 hover:border-black/30",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="receiveHow"
                        className="accent-[var(--color-brand-ink)]"
                        checked={isPickup}
                        onChange={() => setIsPickup(true)}
                      />
                      <span>
                        <span className="block">{t("checkout.pickupAtStore")}</span>
                        <span className="block text-sm text-stone-700">{pickupLabel}</span>
                      </span>
                    </span>
                    <Store size={22} className="flex-shrink-0" aria-hidden />
                  </label>
                ) : null}
              </div>
            </fieldset>
          ) : null}

          {/* Shipping fieldset — hidden on mobile step 2; always visible on sm+. */}
          <fieldset className={cn("mb-8 min-w-0", step === 2 && "hidden sm:block")}>
            <legend className="font-display mb-4 text-xl">{t("checkout.contactSection")}</legend>
            {/* First and last name share a row on a phone too; phone and email take a full row
                each, where the longer input is needed. */}
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("checkout.firstName")} error={errors.firstName?.message} required>
                <input className={inputCls} autoComplete="given-name" aria-required {...register("firstName", { onChange: () => { if (errors.firstName) void trigger("firstName"); } })} />
              </Field>
              <Field label={t("checkout.lastName")} required error={errors.lastName?.message}>
                <input className={inputCls} autoComplete="family-name" {...register("lastName", { onChange: () => { if (errors.lastName) void trigger("lastName"); } })} />
              </Field>
              <Field label={t("checkout.phone")} error={errors.phone?.message} required className="col-span-2 sm:col-span-1">
                <Controller
                  control={control}
                  name="phone"
                  render={({ field }) => (
                    <PhoneInput
                      value={field.value}
                      onChange={(v) => setValue("phone", v, { shouldValidate: !!errors.phone })}
                      ref={field.ref}
                      onBlur={field.onBlur}
                      aria-invalid={errors.phone ? true : undefined}
                      aria-required
                    />
                  )}
                />
              </Field>
              <Field label={t("checkout.email")} error={errors.email?.message} required className="col-span-2 sm:col-span-1">
                <input className={inputCls} type="email" autoComplete="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} aria-required {...register("email", { onChange: () => { if (errors.email) void trigger("email"); } })} />
              </Field>
            </div>
          </fieldset>

          {/* Where it goes, kept apart from who to reach. The first fieldset is answered from
              memory; this one needs the map, and mixing them made one long block where the
              pin — the only field a courier actually navigates by — read as one more optional
              line among six. */}
          <fieldset className={cn("mb-8 min-w-0 border-t border-black/10 pt-6", step === 2 && "hidden sm:block")}>
            <legend className="sr-only">{t("checkout.deliverySection")}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {/* Collection needs no address, so the fields go rather than sit there as optional
                  clutter. What was typed is kept, and comes back if the shopper switches to delivery. */}
              {!isPickup ? (
                <>
                  <Field label={t("checkout.address")} error={errors.address?.message} ref={addressRef} className="sm:col-span-2" required>
                    <Controller
                      control={control}
                      name="address"
                      render={({ field }) => (
                        <AddressPicker
                          value={field.value ?? ""}
                          pin={pin}
                          onChange={(v) => setValue("address", v, { shouldValidate: !!errors.address })}
                          onBlur={field.onBlur}
                          ariaInvalid={errors.address ? true : undefined}
                          // Only when the pin is what stands between the shopper and a price:
                          // a shop with a flat method prices fine without one, and shouting
                          // "required" there would be a lie.
                          pinRequired={!isPickup && shipping.status === "needsLocation"}
                          // Delivery prices from a courier quote and nothing else, so the map
                          // is the step — not an optional refinement behind a button.
                          alwaysOpen={!isPickup}
                          onPlace={(place) => {
                            // City and postcode are only overwritten when Google actually
                            // returned them, so picking a place can't blank a value the
                            // customer typed by hand.
                            if (place.city) setValue("city", place.city, { shouldValidate: true });
                            setValue("lat", place.lat);
                            setValue("lng", place.lng);
                          }}
                        />
                      )}
                    />
                  </Field>
                  {/* Full width, not half. Sharing a row with the address was the other option and it
                      fails on this form: the address carries a suggestions dropdown and, when the
                      pin is still missing, a bordered button and a line of explanation beneath it —
                      so the two cells end up wildly different heights and the city label floats
                      beside a paragraph. Half a field with a hole next to it looked unfinished
                      once the postcode went, so it takes the whole row. */}
                  <Field label={t("checkout.city")} error={errors.city?.message} className="sm:col-span-2" required>
                    <Controller
                      control={control}
                      name="city"
                      render={({ field }) => (
                        <CityPicker
                          value={field.value ?? ""}
                          onChange={(v) => {
                            if (pin && v !== field.value) {
                              setValue("lat", undefined);
                              setValue("lng", undefined);
                            }
                            setValue("city", v, { shouldValidate: !!errors.city });
                          }}
                          onBlur={field.onBlur}
                          ariaInvalid={errors.city ? true : undefined}
                        />
                      )}
                    />
                  </Field>
                </>
              ) : null}
              {(pickup || delivery.length > 1 || couriers.length || quoting || shipping.status === "unavailable") ? (
                <div className="min-w-0 sm:col-span-2">
                  {/* Every courier the quote priced, cheapest first. QuickShipper returns
                      several — Georgian Post, Wolt, Glovo — at different prices and speeds,
                      and which one is worth it is the shopper's call, not ours. Hidden when
                      the quote returned only one, since that is not a choice. */}
                  {/* While the quote is in flight the row below is either empty or still
                      showing the last address's couriers, so the shopper gets no sign that
                      anything is happening — the list simply appears, seconds later. Skeleton
                      rows the same height as the real ones keep the form from jumping when
                      they arrive. */}
                  {!isPickup && quoting ? (
                    <div className="mt-2 grid gap-2" aria-live="polite">
                      <p className="flex items-center gap-1.5 text-xs opacity-60">
                        <Loader2 size={12} className="animate-spin" aria-hidden />
                        {t("checkout.calculatingDelivery")}
                      </p>
                      {[0, 1, 2].map((i) => (
                        <div
                          key={i}
                          aria-hidden
                          className="h-[42px] animate-pulse rounded-md border border-black/10 bg-black/[0.04]"
                        />
                      ))}
                    </div>
                  ) : !isPickup && shipping.status === "unavailable" ? (
                    /* No courier would price this address. Left unexplained, the shopper sees
                       a form with no delivery line and no way forward — and QuickShipper
                       refusing an address is not rare: a new building, a village, or the
                       service being briefly down. So say what happened, offer the retry, and
                       point at collection, which is the one route always open. */
                    <div
                      className="mt-2 rounded-md border px-3 py-3 text-xs leading-relaxed"
                      style={{
                        borderColor: "color-mix(in oklab, var(--color-brand-maroon) 30%, transparent)",
                        background: "color-mix(in oklab, var(--color-brand-maroon) 7%, transparent)",
                      }}
                      aria-live="polite"
                    >
                      <p className="mb-1 font-medium">{t("checkout.noCourierTitle")}</p>
                      <p className="opacity-80">
                        {pickup ? t("checkout.noCourierDesc") : t("checkout.noCourierDescNoPickup")}
                      </p>
                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setQuoteAttempt((n) => n + 1)}
                          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-black/20 bg-white/70 px-3 py-1.5 font-medium transition-colors hover:border-black/40"
                        >
                          <RefreshCw size={13} aria-hidden />
                          {t("checkout.retryQuote")}
                        </button>
                        {pickup ? (
                          <button
                            type="button"
                            onClick={() => setIsPickup(true)}
                            className="cursor-pointer font-medium underline underline-offset-4 opacity-80 hover:opacity-100"
                          >
                            {t("checkout.pickupAtStore")}
                          </button>
                        ) : (
                          <a
                            href={`https://wa.me/${getWhatsAppNumber()}`}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="font-medium underline underline-offset-4 opacity-80 hover:opacity-100"
                          >
                            {t("checkout.noCourierWrite")}
                          </a>
                        )}
                      </div>
                    </div>
                  ) : !isPickup && couriers.length > 0 ? (
                    <div className="mt-2 grid grid-cols-1 gap-2">
                      {!shopOpen ? (
                        <p className="text-xs leading-relaxed opacity-70">{t("checkout.nightCouriersNote")}</p>
                      ) : null}
                      {/* One courier is not a choice, so it is shown as a statement rather
                          than a radio — but it is shown. Hiding it left this section blank
                          while the summary beside it named a courier and charged for it. */}
                      {couriers.map((c) => {
                        const only = couriers.length === 1;
                        const selected = chosenCourier
                          ? chosenCourier.key === c.key
                          : c.key === `${priced?.courierId ?? ""}:${priced?.feeId ?? ""}`;
                        return (
                          <label
                            key={c.key}
                            className={cn(
                              "flex items-center justify-between gap-3 rounded-md border bg-white/60 px-3 py-2 text-sm transition-colors",
                              only
                                ? "border-black/15"
                                : selected
                                  ? "cursor-pointer border-[var(--color-brand-ink)]"
                                  : "cursor-pointer border-black/15 hover:border-black/30",
                            )}
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              {only ? (
                                <Truck size={15} className="flex-shrink-0 opacity-50" aria-hidden />
                              ) : (
                                <input
                                  type="radio"
                                  name="courier"
                                  className="accent-[var(--color-brand-ink)]"
                                  checked={selected}
                                  onChange={() => setCourierKey(c.key)}
                                />
                              )}
                              {c.logoUrl ? (
                                // Courier logos come from QuickShipper's own CDN, so plain
                                // <img>: next/image would need every host allow-listed and a
                                // new courier would silently render nothing.
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={c.logoUrl}
                                  alt=""
                                  width={20}
                                  height={20}
                                  className="h-5 w-5 flex-shrink-0 rounded object-contain"
                                />
                              ) : null}
                              <span className="min-w-0 [overflow-wrap:anywhere]">
                                {c.name}
                                {c.speed ? <span className="opacity-60"> · {courierTime(c.speed, locale)}</span> : null}
                              </span>
                            </span>
                            <span className="flex-shrink-0 tabular-nums">
                              {formatPrice(
                                { amount: c.price.toFixed(2), currencyCode: cart.subtotal.currencyCode },
                                locale,
                              )}
                            </span>
                          </label>
                        );
                      })}
                    </div>
                  ) : null}

                  {/* Everything the shopper needs to actually turn up — shown only once they
                      have chosen collection, so it isn't noise for everyone else. */}
                  {isPickup && pickup ? (
                    <div className="mt-3 rounded-md border border-[var(--color-brand-ink)]/20 bg-white px-4 py-3.5 text-sm shadow-sm">
                      <p className="mb-2.5 text-xs font-medium tracking-[0.12em] uppercase text-[var(--color-brand-maroon)]">
                        {t("checkout.pickupDetails")}
                      </p>
                      {/* The address is a way into the map, and says so: a bare line of text beside
                          an icon reads as information, and nobody taps information. One tap opens
                          Google Maps on the spot (the Maps app on a phone), ready for directions. */}
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(pickupMapsQuery)}`}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="flex flex-col gap-3 rounded-md border border-[var(--color-brand-maroon)]/30 bg-[var(--color-brand-maroon)]/5 px-3 py-3 text-[15px] sm:flex-row sm:items-center sm:gap-2.5 sm:py-2.5 leading-snug font-medium transition-colors hover:bg-[var(--color-brand-maroon)]/10 focus-visible:ring-2 focus-visible:ring-[var(--color-brand-maroon)] focus-visible:outline-none"
                      >
                        <span className="flex min-w-0 flex-1 items-start gap-2.5">
                          <MapPin size={18} className="mt-px flex-shrink-0 text-[var(--color-brand-maroon)]" aria-hidden />
                          <span className="min-w-0">{pickupLabel}</span>
                        </span>
                        <span className="inline-flex min-h-11 flex-shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--color-brand-maroon)] px-4 py-2 text-sm font-semibold text-[var(--color-brand-cream)]">
                          <Navigation size={16} aria-hidden />
                          {t("checkout.openInMaps")}
                        </span>
                      </a>
                      {/* Who to ask for, on the same line as the number to ask on. */}
                      {pickup.contact_name || pickup.phone ? (
                        <p className="mt-2.5 flex items-center gap-2.5 text-[15px] leading-snug">
                          <Phone size={18} className="flex-shrink-0 text-[var(--color-brand-maroon)]" />
                          <span>
                            {pickup.contact_name ? nameInScript(pickup.contact_name, locale) : null}
                            {pickup.contact_name && pickup.phone ? " · " : null}
                            {pickup.phone ? (
                              <a href={`tel:${pickup.phone.replace(/[^\d+]/g, "")}`} className="tabular-nums underline-offset-2 hover:underline">
                                {pickup.phone}
                              </a>
                            ) : null}
                          </span>
                        </p>
                      ) : null}
                      {pickup.extra_instructions ? (
                        <p className="mt-2.5 border-t border-black/10 pt-2.5 text-[13px] leading-snug opacity-75">{pickup.extra_instructions}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Collapsed by default. It is optional, five rows tall, and sat between the
                  delivery choice and the payment methods — on a phone that is a screenful of
                  nothing between the two decisions that matter. Opens on demand, and stays
                  open when it already holds text so a restored draft is never hidden. */}
              <div className="sm:col-span-2">
                {noteOpen || notesValue ? (
                  <Field label={t("checkout.notes")} error={errors.notes?.message}>
                    <div className="relative">
                      {/* Fixed size: the drag handle moved the layout under the shopper's thumb. */}
                      <textarea
                        className={cn(inputCls, "h-24 resize-none pr-10")}
                        autoFocus
                        {...register("notes")}
                      />
                      {/* Closing clears the note too, so a hidden field never holds text. */}
                      <button
                        type="button"
                        aria-label={t("checkout.closeNote")}
                        onClick={() => {
                          setValue("notes", "");
                          setNoteOpen(false);
                        }}
                        className="absolute top-2 right-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full opacity-60 transition-colors hover:bg-black/5 hover:opacity-100"
                      >
                        <X size={15} aria-hidden />
                      </button>
                    </div>
                  </Field>
                ) : (
                  <button
                    type="button"
                    onClick={() => setNoteOpen(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 text-xs underline-offset-2 opacity-80 hover:underline hover:opacity-100"
                  >
                    <Plus size={13} aria-hidden />
                    {t("checkout.addNote")}
                  </button>
                )}
              </div>
            </div>
          </fieldset>

          {/* Inline "Continue to payment" on mobile step 1. The aside (which holds the
              other copy of this CTA) stacks below the form on mobile — surfacing a
              button right under the shipping fields saves the user a long scroll. */}
          {step === 1 ? (
            <div className="mb-3 flex items-baseline justify-between border-t border-black/10 pt-3 sm:hidden">
              <span className="text-sm opacity-70">
                {t("cart.total")}
                {!isPickup && !priced ? ` · ${t("checkout.withoutDelivery")}` : ""}
              </span>
              <span className="font-display text-xl tabular-nums">{formatPrice(displayTotal, locale)}</span>
            </div>
          ) : null}
          {step === 1 ? (
            <button
              type="button"
              onClick={advanceToPayment}
              className="btn-primary mb-8 w-full sm:hidden"
            >
              {t("checkout.continueToPayment")}
              <ArrowRight size={16} />
            </button>
          ) : null}

          <fieldset className={cn("min-w-0", step === 1 && "hidden sm:block")}>
            <legend className="font-display mb-4 text-xl">{t("checkout.paymentMethod")}</legend>
            <div className="space-y-3">
              {/* The banks side by side as two cards, on a phone and on a desktop alike. */}
              <div className={cn("grid gap-3", cards.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
              {cards.map((c) => (
                <PaymentOption
                  key={c.method}
                  tile={cards.length > 1}
                  active={paymentMethod === c.method}
                  onSelect={() => setValue("paymentMethod", c.method)}
                  icon={c.method === "bog_card" ? <BankLogo bank="bog" size={26} /> : c.method === "tbc_card" ? <BankLogo bank="tbc" size={26} /> : <CreditCard size={20} />}
                  title={t(c.title)}
                  // A named bank is the title and its card marks sit under it; only the generic
                  // "card" option, which names no bank, still needs a sentence.
                  desc={c.method === "bog_card" || c.method === "tbc_card" ? undefined : t(c.desc)}
                  extra={
                    c.method === "bog_card" || c.method === "tbc_card" ? (
                      <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 sm:mt-1.5 sm:justify-start">
                        <CardBrandLogos size="sm" />
                        {c.method === "tbc_card"
                          ? WALLET_BADGES.map((b) => (
                              <span
                                key={b.key}
                                className="flex h-6 w-12 items-center justify-center rounded-[4px] bg-white px-1 ring-1 ring-black/10"
                              >
                                <Image src={b.src} alt={b.alt} width={60} height={24} className="max-h-full w-auto object-contain" />
                              </span>
                            ))
                          : null}
                      </div>
                    ) : undefined
                  }
                />
              ))}
              </div>
              {showBankTransfer ? (
                <PaymentOption
                  active={paymentMethod === "bank_transfer"}
                  onSelect={() => setValue("paymentMethod", "bank_transfer")}
                  icon={<Banknote size={20} />}
                  title={t("checkout.bankTransfer")}
                  desc={t("checkout.bankTransferDesc")}
                />
              ) : null}
              {showCashOnDelivery ? (
                <PaymentOption
                  active={paymentMethod === "cod"}
                  onSelect={() => setValue("paymentMethod", "cod")}
                  icon={<Wallet size={20} />}
                  title={t("checkout.cod")}
                  desc={t("checkout.codDesc")}
                />
              ) : null}
            </div>
          </fieldset>
        </div>

        {/* `rounded-md`, the same radius as the fields and the button inside it — square
            corners around rounded controls read as two different kits. */}
        {/* On a phone the bag is shown on the payment step only. The first step is the delivery
            details; the summary there repeated what the shopper has just seen in the cart. */}
        <aside className={cn("h-fit rounded-md border border-black/10 p-5 lg:sticky lg:top-20", step === 1 && "hidden sm:block")}>
          <h2 className="font-display mb-4 text-lg">{t("nav.cart")}</h2>
          <ul className="space-y-3 border-b border-black/10 pb-4">
            {cart.lines.map((l) => (
              <li key={l.variantId} className="flex gap-3">
                <div className="relative aspect-[4/5] w-12 flex-shrink-0 overflow-hidden rounded-[var(--radius-sm)] border border-[var(--border-card)] bg-white">
                  <Image
                    src={safeImageSrc(l.image.url)}
                    alt={l.image.altText}
                    fill
                    sizes="48px"
                    placeholder="blur"
                    blurDataURL={BLUR_DATA_URL}
                    className="object-contain"
                  />
                </div>
                <div className="flex flex-1 flex-col gap-1">
                  <span className="line-clamp-2 text-sm leading-snug">{l.productTitle}</span>
                  {l.variantTitle && l.variantTitle !== "Default Title" ? (
                    <span className="text-xs opacity-65">{l.variantTitle}</span>
                  ) : null}
                  {/* A stepper, not a count. EchoDesk refuses an order that asks for more
                      than it has, and the message it comes back with — "only 1 left, reduce
                      the quantity" — was an instruction this page gave no way to follow: the
                      only control here was a bin. */}
                  <div className="flex w-fit items-center rounded-md border border-black/15">
                    <button
                      type="button"
                      aria-label={t("nav.decreaseQuantity")}
                      disabled={l.quantity <= 1}
                      onClick={() => cart.updateQuantity(l.variantId, l.quantity - 1)}
                      className="flex h-8 cursor-pointer items-center justify-center px-2.5 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Minus size={12} aria-hidden />
                    </button>
                    <span className="min-w-[1.5rem] text-center text-xs tabular-nums">
                      {l.quantity}
                    </span>
                    <button
                      type="button"
                      aria-label={t("nav.increaseQuantity")}
                      disabled={isAtStockLimit(l.quantity, l.maxQuantity)}
                      onClick={() => cart.updateQuantity(l.variantId, l.quantity + 1)}
                      className="flex h-8 cursor-pointer items-center justify-center px-2.5 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <Plus size={12} aria-hidden />
                    </button>
                  </div>
                </div>
                <div className="flex flex-shrink-0 items-start gap-2">
                  <span className="text-sm tabular-nums">
                    {formatPrice(
                      {
                        amount: (Number.parseFloat(l.unitPrice.amount) * l.quantity).toFixed(2),
                        currencyCode: l.unitPrice.currencyCode,
                      },
                      locale,
                    )}
                  </span>
                  {/* Same control as the cart page. Reaching checkout and finding something
                      you no longer want shouldn't mean navigating back to drop it — that's a
                      trip out of the funnel, and some shoppers just abandon instead. */}
                  <button
                    type="button"
                    onClick={() => cart.removeLine(l.variantId)}
                    aria-label={t("cart.remove")}
                    className="-mt-2 -mr-2 flex h-10 w-10 cursor-pointer items-center justify-center rounded-full opacity-70 transition hover:bg-black/5 hover:opacity-100"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <CouponField />
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="opacity-70">{t("cart.subtotal")}</span>
            <span className="tabular-nums">{formatPrice(cart.subtotal, locale)}</span>
          </div>
          {cart.coupon && Number.parseFloat(cart.discount.amount) > 0 ? (
            <div
              className="mt-1 flex items-center justify-between text-sm"
              style={{ color: "var(--color-brand-maroon)" }}
            >
              <span className="opacity-80">
                {t("cart.discount")} · {cart.coupon.code}
              </span>
              <span className="tabular-nums">−{formatPrice(cart.discount, locale)}</span>
            </div>
          ) : null}
          {/* Only shown when delivery is actually priced. With no courier and no configured
              method there is nothing to say, and a "Delivery ₾0" row would imply a choice
              the shop hasn't made. */}
          {isPickup ? (
            <div className="mt-1 flex items-center justify-between text-sm">
              <span className="opacity-70">{t("checkout.pickupAtStore")}</span>
              <span className="tabular-nums">{t("checkout.deliveryFree")}</span>
            </div>
          ) : quoting ? (
            /* The total below is about to move. Saying so beats letting it change under the
               shopper's eyes with no warning. */
            <div className="mt-1 flex items-center justify-between text-sm" aria-live="polite">
              <span className="opacity-70">{t("checkout.delivery")}</span>
              <Loader2 size={13} className="animate-spin opacity-50" aria-hidden />
            </div>
          ) : priced ? (
            <div className="mt-1 flex items-center justify-between text-sm">
              <span className="opacity-70">
                {t("checkout.delivery")}
                {chosenCourier?.name ?? priced.label ? ` · ${chosenCourier?.name ?? priced.label}` : ""}
              </span>
              <span className="tabular-nums">
                {/* `shippingAmount`, not the quote's default — the line and the total have to
                    agree about what the chosen courier costs. */}
                {shippingAmount > 0
                  ? formatPrice(
                      { amount: shippingAmount.toFixed(2), currencyCode: cart.total.currencyCode },
                      locale,
                    )
                  : t("checkout.deliveryFree")}
              </span>
            </div>
          ) : !isPickup && (shipping.status === "needsLocation" || shipping.status === "unavailable") ? (
            /* Delivery can't be priced yet. Said here, next to the total it affects, rather
               than left for the shopper to discover when the order is refused.

               Two states, two voices. `unavailable` is a dead end — the shop cannot deliver
               there — and earns the maroon. `needsLocation` only means "not finished yet",
               and it shows on arrival, before the shopper has done anything at all: in
               maroon that read as a mistake they had already made. Neutral until they try
               to submit, at which point `submitError` says it in the louder voice. */
            <p
              className="mt-1 text-xs"
              style={
                shipping.status === "unavailable"
                  ? { color: "var(--color-brand-maroon)" }
                  : { opacity: 0.7 }
              }
            >
              {shipping.status === "needsLocation"
                ? t("checkout.errors.deliveryNeedsLocation")
                : t("checkout.errors.deliveryUnavailable")}
            </p>
          ) : !isPickup ? (
            /* Courier delivery not priced yet and nothing to report: say when the price comes,
               so a total with no delivery in it is not read as the final one. */
            <div className="mt-1 flex items-center justify-between text-sm">
              <span className="opacity-70">{t("checkout.delivery")}</span>
              <span className="text-xs opacity-70">{t("checkout.deliveryAfterAddress")}</span>
            </div>
          ) : null}
          <div className="mt-3 flex items-center justify-between border-t border-black/10 pt-3">
            <span className="font-medium">{t("cart.total")}</span>
            <span className="font-display text-xl tabular-nums">
              {formatPrice(displayTotal, locale)}
            </span>
          </div>
          {submitError ? (
            <div
              role="alert"
              aria-live="polite"
              className="mt-4 flex items-start gap-2 rounded-md px-3 py-2.5 text-xs"
              style={{
                background: "color-mix(in oklab, var(--color-brand-maroon) 10%, transparent)",
                color: "var(--color-brand-maroon-3)",
                border: "1px solid color-mix(in oklab, var(--color-brand-maroon) 30%, transparent)",
              }}
            >
              <AlertCircle size={14} className="mt-0.5 flex-shrink-0" />
              <span className="flex flex-col items-start gap-1.5">
                <span>{submitError}</span>
                {/* An out, not just a refusal. Delivery here is priced by courier quote
                    alone — the tenant configures no flat method — so an address the courier
                    can't price, or a map that won't load, leaves the shopper staring at a
                    form they cannot submit. Collection is the one route still open, and it
                    is one tap rather than a scroll back up to find the radio. */}
                {pickup && !isPickup && deliveryBlocked ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsPickup(true);
                      setSubmitError(null);
                    }}
                    className="cursor-pointer font-medium underline underline-offset-4"
                  >
                    {t("checkout.pickupAtStore")}
                  </button>
                ) : null}
              </span>
            </div>
          ) : null}
          {/* Data disclosure, immediately above the action it describes.

              This is the point of collection, so this is where the shopper has to be told who
              receives their address and phone. We are the controller, and a policy page they
              never opened does not discharge that. Hidden on mobile step 1 along with the
              submit button, so it always sits directly above whichever button actually places
              the order.

              Deliberately two separate things: the paragraph is notice (no tick — these
              transfers are how a delivery happens at all), the checkbox is consent (optional,
              unticked, and not wired into validation). Collapsing them into one "I agree"
              would make the delivery itself look optional and the marketing look compulsory. */}

          {/* Mobile step 1: "Continue to payment" advances to step 2 (no submission). */}
          <button
            type="button"
            onClick={advanceToPayment}
            className={cn(
              "btn-primary mt-5 w-full",
              step === 1 ? "sm:hidden" : "hidden",
            )}
          >
            {t("checkout.continueToPayment")}
            <ArrowRight size={16} />
          </button>

          {/* Mobile step 2 + desktop: real submit. */}
          <button
            type="submit"
            disabled={paused || submitting || (!isPickup && waitingForQuote)}
            onClick={(e) => {
              // Bank transfer is arranged in chat, so nothing is submitted. Caught here
              // rather than inside `onSubmit` so the shopper isn't first made to satisfy a
              // form whose values are never sent anywhere.
              if (watch("paymentMethod") === "bank_transfer") {
                e.preventDefault();
                setClarifyOpen(true);
              }
            }}
            className={cn(
              "btn-primary mt-5 w-full",
              (submitting || paused) && "opacity-60",
              step === 1 && "hidden sm:inline-flex",
            )}
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                {t("common.loading")}
              </>
            ) : (
              t("checkout.placeOrder")
            )}
          </button>

          <PaymentTrust cards={cards} />

          <div className="mt-4 flex justify-center">
            <HowItWorksButton />
          </div>

          {/* The notice sits last, below the price and the button: it is long, and beside the
              total it read as the main thing on the page. The consent tick stays above the
              button, since it has to be given before submitting. The notice itself is not a
              consent, only the disclosure of who receives the data, so being below the button
              does not change what it says. Hidden on mobile step 1 with the submit button. */}
          <div className={cn("mt-6 border-t border-black/10 pt-4", step === 1 && "hidden sm:block")}>
            <p className="text-xs leading-relaxed opacity-65">
              {t.rich("checkout.dataNotice", {
                terms: (chunks) => (
                  <Link href="/terms" className="underline underline-offset-2">
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link href="/privacy" className="underline underline-offset-2">
                    {chunks}
                  </Link>
                ),
              })}
            </p>
          </div>
        </aside>
      </form>

      <ClarifyDetailsModal open={clarifyOpen} onClose={() => setClarifyOpen(false)} />
    </div>
  );
}

const inputCls =
  "w-full rounded-md border border-black/15 bg-white/60 px-3 py-2.5 text-sm focus:border-[var(--color-brand-ink)] focus:outline-none";

function Field({
  label,
  error,
  className,
  required = false,
  children,
  ref,
}: {
  label: string;
  error?: string;
  className?: string;
  /** So a failed submit can scroll the offending field into view. React 19 takes `ref`
      as an ordinary prop — no forwardRef needed. */
  ref?: React.Ref<HTMLLabelElement>;
  /** Draws the maroon asterisk. Pair it with `aria-required` on the control itself —
      the asterisk is `aria-hidden`, so on its own it tells assistive tech nothing. */
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label ref={ref} data-invalid={!!error} className={cn("block", className)}>
      {/* Sentence-case 13px form label — the editorial `label-eyebrow` (11px tracked uppercase)
          looks great as a section eyebrow but is hard to scan on a mobile form. Keep the
          eyebrow style for section headings; forms get this calmer treatment. */}
      <span className="mb-1.5 block text-[13px] font-medium text-[var(--color-brand-ink)]">
        {label}
        {required ? (
          <span aria-hidden="true" className="ml-0.5 text-[var(--color-brand-maroon)]">
            *
          </span>
        ) : null}
      </span>
      {children}
      {error ? <span className="mt-1 block text-xs text-[var(--color-brand-maroon)]">{error}</span> : null}
    </label>
  );
}

/**
 * Trust strip under the Place Order button. Card-brand pills only render when at least one
 * card processor is enabled — otherwise BOG/TBC/Visa/Mastercard would be misleading next to a
 * bank-transfer-only flow. The shield + "Secure checkout" line always renders.
 */
function PaymentTrust({ cards }: { cards: CardOption[] }) {
  const t = useTranslations("product");
  // The banks actually on offer, from the same options the shopper picks between — so the
  // strip can't advertise a bank the shop has switched off. None when cards are off: Visa and
  // Mastercard logos under a bank-transfer-only button would promise a method the shop can't take.
  const cardMethods: Bank[] = cards.flatMap((c) =>
    !c.provider ? [] : c.method === "bog_card" ? (["bog"] as const) : (["tbc"] as const),
  );

  return (
    <div className="mt-3 space-y-1.5">
      {cards.length > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-1.5">
          <CardBrandLogos size="sm" />
          {cardMethods.map((bank) => (
            <span
              key={bank}
              className="flex h-6 w-10 items-center justify-center rounded-[4px] bg-white ring-1 ring-black/10"
            >
              <BankLogo bank={bank} size={20} />
            </span>
          ))}
        </div>
      ) : null}
      <div className="flex items-center justify-center gap-1.5 text-xs opacity-60">
        <ShieldCheck size={12} />
        <span>{t("secureCheckout")}</span>
      </div>
    </div>
  );
}

function StepBadge({
  num,
  state,
}: {
  num: number;
  state: "active" | "done" | "future";
}) {
  return (
    <span
      className={cn(
        "flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-xs font-medium tabular-nums",
        state === "active" &&
          "bg-[var(--color-brand-maroon)] text-[var(--color-brand-cream)]",
        state === "done" &&
          "border border-[var(--color-brand-maroon)] text-[var(--color-brand-maroon)]",
        state === "future" &&
          "border border-black/20 text-[var(--color-brand-ink)] opacity-60",
      )}
      aria-hidden="true"
    >
      {state === "done" ? <Check size={12} strokeWidth={2.5} /> : num}
    </span>
  );
}

/** Wallets TBC's payment page offers on top of cards. */
const WALLET_BADGES: Badge[] = [
  { key: "apple-pay", src: "/brand/apple-pay.png", alt: "Apple Pay" },
  { key: "google-pay", src: "/brand/google-pay.png", alt: "Google Pay" },
];

type Badge = { key: string; src: string; alt: string };

function PaymentOption({
  active,
  onSelect,
  icon,
  title,
  desc,
  extra,
  tile = false,
  /** Rendered but not selectable — a method the shop has announced and not yet connected. */
  comingSoonLabel,
}: {
  active: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
  title: string;
  desc?: string;
  /** Anything shown under the title — the card marks and wallets the method accepts. */
  extra?: React.ReactNode;
  /** Stacked as a card (icon above the text) on a phone, so two can share a row. */
  tile?: boolean;
  comingSoonLabel?: string;
}) {
  const disabled = Boolean(comingSoonLabel);
  return (
    <button
      type="button"
      onClick={disabled ? undefined : onSelect}
      disabled={disabled}
      className={cn(
        "relative flex w-full items-start gap-3 rounded-md border bg-white/60 p-4 text-left transition-colors",
        // As a card on a phone: everything centred, a bigger logo, room around it.
        tile && "flex-col items-center gap-2.5 p-3.5 text-center sm:flex-row sm:items-start sm:gap-3 sm:p-4 sm:text-left",
        disabled
          ? "cursor-not-allowed border-black/10 opacity-55"
          : active
            ? "border-[var(--color-brand-ink)] ring-1 ring-[var(--color-brand-ink)]"
            : "border-black/15 hover:border-black/40",
      )}
    >
      {/* A clear "this one" mark, so the choice reads at a glance without comparing borders. */}
      {active && !disabled ? (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-brand-ink)] text-[var(--color-brand-cream)]"
        >
          <Check size={12} strokeWidth={3} />
        </span>
      ) : null}
      <span
        className={cn(
          "flex flex-shrink-0 items-center justify-center rounded-full",
          tile ? "h-12 w-12 sm:h-9 sm:w-9" : "h-9 w-9",
        )}
        style={{ background: "var(--color-brand-cream-2)" }}
      >
        {icon}
      </span>
      <div className={cn("min-w-0", tile && "w-full sm:w-auto")}>
        <p className={cn("flex items-center gap-2 text-sm font-medium", tile && "justify-center text-[13px] leading-snug sm:justify-start sm:text-sm")}>
          {title}
          {comingSoonLabel ? (
            <span
              className="rounded-full px-2 py-0.5 text-xs font-medium tracking-[0.08em] uppercase"
              style={{
                background: "color-mix(in oklab, var(--color-brand-maroon) 12%, transparent)",
                color: "var(--color-brand-maroon)",
              }}
            >
              {comingSoonLabel}
            </span>
          ) : null}
        </p>
        {desc ? <p className="text-xs opacity-70">{desc}</p> : null}
        {extra}
      </div>
    </button>
  );
}
