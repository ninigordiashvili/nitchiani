import { NextResponse } from "next/server";
import { z } from "zod";
import {
  computeTotals,
  computeTotalsWithEchoDesk,
  withShipping,
  type ServerComputedTotals,
} from "@/lib/checkout/totals";
import { sendOrderConfirmation } from "@/lib/email/order-confirmation";
import { addNewsletterContact } from "@/lib/email/newsletter";
import {
  createManualOrder,
  createPendingOrder,
  type ManualOrderInput,
} from "@/lib/shopify/orders";
import { createBogPaymentOrder, isBogConfigured } from "@/lib/payments/bog";
import { createTbcPayment, getClientIp, isTbcConfigured } from "@/lib/payments/tbc";
import {
  createGuestOrder,
  type GuestOrderOutcome,
  toEchoDeskPaymentMethod,
} from "@/lib/echodesk/orders";
import { getStoreConfig, isEchoDeskConfigured } from "@/lib/echodesk/client";
import { parseEchoDeskGid } from "@/lib/echodesk/adapt";
import { envPaymentAvailability, paymentAvailability, providerForMethod } from "@/lib/echodesk/payments";
import type { EchoDeskStoreConfig } from "@/lib/echodesk/types";
import { paymentStep } from "@/lib/checkout/payment-step";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { reportError } from "@/lib/observability";
import { notifyBot } from "@/lib/orders/notify-bot";
import { isOpenNow } from "@/lib/shop-hours";

const lineSchema = z.object({
  variantId: z.string(),
  productHandle: z.string(),
  productTitle: z.string(),
  variantTitle: z.string(),
  unitPrice: z.object({ amount: z.string(), currencyCode: z.string() }),
  quantity: z.number().int().positive(),
});


const bodySchema = z.object({
  firstName: z.string().min(1),
  // Required for the same reason as the client schema: the backend refuses without it.
  lastName: z.string().min(1),
  phone: z.string().min(6),
  // Required: EchoDesk's guest checkout lists `email` among its required fields.
  email: z.string().email(),
  // Required for delivery only — see the refinement at the end of the schema.
  address: z.string().optional(),
  city: z.string().optional(),
  // Latitude/longitude from the address picker. Bounded to real coordinates so a malformed
  // client can't push nonsense into the courier's map link.
  /** The delivery method the shopper chose, when the shop offers more than one. */
  shippingMethodId: z.number().int().positive().nullable().optional(),
  /** Collection at the store rather than delivery: free, and never courier-quoted. */
  pickup: z.boolean().optional(),
  /** Identifies the courier tier chosen from the quote (`provider_id:provider_fee_id`). */
  courierKey: z.string().max(64).nullable().optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  notes: z.string().optional(),
  /**
   * Whether the shopper ticked the optional marketing box at checkout. Never inferred and
   * never defaulted true: it is the record of an affirmative consent, and as the controller we
   * are the one who has to be able to show it was given.
   */
  marketingConsent: z.boolean().optional(),
  paymentMethod: z.enum(["bank_transfer", "cod", "bog_card", "tbc_card"]),
  locale: z.string(),
  lines: z.array(lineSchema).min(1),
  /** Client-supplied subtotal — used only for cross-check against the server-recomputed value. */
  subtotal: z.object({ amount: z.string(), currencyCode: z.string() }),
  /** Optional coupon. Server re-validates against the coupon registry; client `discount` is ignored. */
  couponCode: z.string().nullable().optional(),
}).superRefine((body, ctx) => {
  // A courier needs somewhere to go; a shopper collecting from the store doesn't.
  if (body.pickup) return;
  if ((body.address?.trim().length ?? 0) < 3) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["address"], message: "address required" });
  }
  if (!body.city?.trim()) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["city"], message: "city required" });
  }
});

/**
 * The address a pickup order is booked against. EchoDesk requires one on every order, so a
 * pickup without one borrows the store's own — which is, after all, where the parcel goes.
 */
function pickupAddress(
  payload: z.infer<typeof bodySchema>,
  store: EchoDeskStoreConfig["pickup"] | undefined,
): { address: string; city: string } {
  return {
    address: payload.address?.trim() || store?.address?.trim() || "Pickup at store",
    city: payload.city?.trim() || store?.city?.trim() || "Tbilisi",
  };
}

/**
 * Errors are returned as stable keys, not sentences. The client translates them, so a
 * Georgian shopper gets Georgian — and the wording can change without touching the API.
 */
function classifyOrderError(message: string): string {
  if (/cash on delivery|pickup/i.test(message)) return "codPickupOnly";
  // A bank switched off, or its credentials removed, between page load and order.
  if (/payment provider/i.test(message)) return "cardUnavailable";
  if (/promo|coupon|already used|usage limit|code has/i.test(message)) return "promoInvalid";
  if (/stock|unavailable|quantity/i.test(message)) return "outOfStock";
  if (/required|missing/i.test(message)) return "missingDetails";
  console.warn("[api/checkout/initiate] unclassified backend error:", message);
  return "orderFailed";
}

type CheckoutResponse =
  | { orderId: string; trackingToken?: string }
  /** `trackingToken` lets the bag find the order again once the shopper is back from the bank. */
  | { redirectUrl: string; trackingToken?: string }
  | {
      error: string;
      /** Present only for an over-limit line, so the client can name the product and the
       *  number left instead of showing the catch-all message. */
      stock?: { product: string; available: number };
      /** Present when a bag line names a product the shop no longer sells. `product` is
       *  omitted when the id couldn't be matched back to a line. */
      unavailable?: { product?: string };
    };

/** Build the order-creation payload the way `createManualOrder` / `createPendingOrder` expect. */
function buildOrderInput(
  payload: z.infer<typeof bodySchema>,
  totals: ServerComputedTotals,
  store: EchoDeskStoreConfig["pickup"] | undefined,
): ManualOrderInput {
  const { address, city } = payload.pickup
    ? pickupAddress(payload, store)
    : { address: payload.address ?? "", city: payload.city ?? "" };
  return {
    firstName: payload.firstName,
    lastName: payload.lastName,
    phone: payload.phone,
    email: payload.email,
    address,
    city,
    lat: payload.lat,
    lng: payload.lng,
    notes: payload.notes,
    marketingConsent: payload.marketingConsent === true,
    paymentMethod: payload.paymentMethod,
    locale: payload.locale,
    lines: payload.lines,
    subtotal: { amount: totals.subtotal.toFixed(2), currencyCode: payload.subtotal.currencyCode },
    discount:
      totals.discount > 0
        ? { amount: totals.discount.toFixed(2), currencyCode: payload.subtotal.currencyCode }
        : undefined,
    total: { amount: totals.total.toFixed(2), currencyCode: payload.subtotal.currencyCode },
    couponCode: totals.coupon?.code,
    shipping:
      totals.shipping > 0
        ? { amount: totals.shipping.toFixed(2), currencyCode: payload.subtotal.currencyCode }
        : undefined,
    shippingMethodId: totals.shippingMethodId ?? undefined,
    pickup: payload.pickup ?? false,
    // From the server-side pricing, never from the request: the courier the shopper is
    // charged for and the courier the order books have to be the same one.
    courierName: totals.courierName ?? undefined,
    courierId: totals.courierId ?? undefined,
    courierFeeId: totals.courierFeeId ?? undefined,
    courierPrice: totals.courierPrice ?? undefined,
  };
}

export async function POST(req: Request): Promise<NextResponse<CheckoutResponse>> {
  // Rate limit BEFORE any work — this endpoint creates real Shopify orders, so an unthrottled
  // caller could flood the admin with junk. 8 orders/minute/IP is generous for a real shopper
  // (including payment retries) but caps automated abuse.
  const rl = rateLimit(`checkout:${clientIp(req)}`, { limit: 8, windowMs: 60_000 });
  if (!rl.ok) {
    return NextResponse.json(
      { error: "rateLimited" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfter) } },
    );
  }

  // Orders are taken 10:00-24:00 Tbilisi time. Enforced here, not only on the form: a page left
  // open overnight, or a request that never touched the form, must not create an order.
  if (!isOpenNow()) {
    return NextResponse.json({ error: "outsideHours" }, { status: 403 });
  }

  let payload: z.infer<typeof bodySchema>;
  try {
    payload = bodySchema.parse(await req.json());
  } catch (err) {
    // A zod dump is neither translatable nor readable; the client form validates first, so
    // reaching here means a hand-rolled request.
    console.warn("[api/checkout/initiate] payload rejected:", err);
    return NextResponse.json({ error: "invalidRequest" }, { status: 400 });
  }

  // Asked of the tenant, not of an env var. The checkout page reads the same source, so the
  // server can't refuse a method the site is offering — which is exactly what happened while
  // this mirrored NEXT_PUBLIC_COD_ENABLED and EchoDesk said the opposite.
  const storeConfig = isEchoDeskConfigured ? await getStoreConfig() : null;
  const availability = isEchoDeskConfigured
    ? paymentAvailability(storeConfig)
    : envPaymentAvailability();
  // The bank the shopper chose has to be one the shop can charge through right now. Checked
  // here rather than left to EchoDesk so a stale page can't have a TBC order quietly charged
  // through BOG.
  const isCard = payload.paymentMethod === "bog_card" || payload.paymentMethod === "tbc_card";
  const card = isCard ? providerForMethod(payload.paymentMethod, availability.providers) : null;
  if (isEchoDeskConfigured && isCard && !card) {
    return NextResponse.json({ error: "cardUnavailable" }, { status: 400 });
  }
  if (payload.paymentMethod === "cod" && !availability.cashOnDelivery) {
    return NextResponse.json(
      { error: "codUnavailable" },
      { status: 400 },
    );
  }

  // Server-side total computation. Recompute subtotal from the line items and validate the
  // coupon against the registry — never trust the client's `subtotal` / `discount` numbers.
  // When EchoDesk owns the order it also owns the discount — see computeTotalsWithEchoDesk.
  const totalsResult = isEchoDeskConfigured
    ? await computeTotalsWithEchoDesk(payload.lines, payload.couponCode)
    : computeTotals(payload.lines, payload.couponCode);
  if (!totalsResult.ok) {
    return NextResponse.json({ error: totalsResult.error }, { status: 400 });
  }
  // Delivery is priced here, never taken from the request — the client shows an estimate, the
  // server decides the charge. A pin makes it a live courier quote; without one it falls back
  // to the tenant's flat method, and to nothing when neither is configured.
  // Collection costs nothing and needs no quote, so it skips pricing entirely — asking a
  // courier what it would charge to deliver an order nobody is delivering can only produce
  // a wrong number or a spurious "we need your location".
  const shipped = payload.pickup
    ? ({ totals: { ...totalsResult.totals, shipping: 0, shippingMethodId: null }, reason: null } as const)
    : await withShipping(
    totalsResult.totals,
    payload.locale === "en" ? "en" : "ka",
    { street: payload.address ?? "", city: payload.city ?? "", lat: payload.lat, lng: payload.lng },
    payload.lines,
    payload.shippingMethodId ?? null,
    payload.courierKey ?? null,
  );
  // Delivery couldn't be priced. Refuse rather than charge nothing — the shop prices by
  // courier quote, so an unpriceable order is one we'd ship for free by accident.
  if (!shipped.totals) {
    return NextResponse.json(
      { error: shipped.reason === "needsLocation" ? "deliveryNeedsLocation" : "deliveryUnavailable" },
      { status: 400 },
    );
  }
  const totals = shipped.totals;

  // Cross-check the client's subtotal against ours — a small drift means catalog prices
  // changed since the cart was loaded, which is worth surfacing so the user can re-confirm.
  // Tolerance of 0.01 GEL absorbs floating-point rounding without letting real mismatches slip.
  const clientSubtotal = Number.parseFloat(payload.subtotal.amount);
  if (!Number.isFinite(clientSubtotal) || Math.abs(clientSubtotal - totals.subtotal) > 0.01) {
    console.warn(
      "[api/checkout/initiate] subtotal mismatch — client:",
      clientSubtotal,
      "server:",
      totals.subtotal,
    );
    return NextResponse.json(
      { error: "cartChanged" },
      { status: 409 },
    );
  }

  const orderInput = { ...buildOrderInput(payload, totals, storeConfig?.pickup), paymentProvider: card?.provider };

  // A ticked marketing box is acted on here, before the payment branches, so it is recorded
  // once no matter which of them runs — a card order leaves the site at the next line and
  // never comes back through this handler.
  //
  // Resend's audience is what makes the consent durable and dated: the order body carries a
  // `marketing_consent` flag for the back office, but we don't own EchoDesk's schema and an
  // unknown field there may simply be dropped. We are the controller, so showing that a
  // consent was actually given is our burden, and it needs somewhere we read and control.
  // Fire-and-forget: a marketing signup must never cost somebody their order.
  if (payload.marketingConsent === true) {
    void addNewsletterContact({
      email: payload.email,
      firstName: payload.firstName,
      locale: payload.locale === "ka" ? "ka" : "en",
    }).catch((err) => {
      reportError(err, { op: "marketingConsentAtCheckout" });
    });
  }

  // EchoDesk owns orders once it's configured. It brokers card payments itself, so the
  // BOG/TBC branches below are bypassed entirely — the tenant decides which providers are
  // live and hands back a `payment_url` when one applies.
  if (isEchoDeskConfigured) {
    return handleEchoDeskOrder(orderInput, totals);
  }

  if (payload.paymentMethod === "bog_card") {
    return handleBogCard(orderInput, totals, req);
  }
  if (payload.paymentMethod === "tbc_card") {
    return handleTbcCard(orderInput, totals, req);
  }

  // bank_transfer / cod — manual flow, order created in pending state, customer follow-up by hand.
  const orderId = await createManualOrder(orderInput).catch((err) => {
    reportError(err, { op: "createManualOrder", paymentMethod: payload.paymentMethod, total: totals.total });
    return null;
  });
  const finalOrderId = orderId ?? `LOCAL-${Date.now()}`;

  // Fire-and-forget the confirmation email. We `void` it so an email-provider hiccup never
  // blocks the checkout response — the order is real in Shopify either way, and the email
  // module returns false instead of throwing when the API key isn't configured.
  void sendOrderConfirmation({ ...orderInput, orderId: finalOrderId }).catch((err) => {
    reportError(err, { op: "sendOrderConfirmation", orderId: finalOrderId });
  });

  return NextResponse.json({ orderId: finalOrderId });
}

async function handleBogCard(
  orderInput: ManualOrderInput,
  totals: ServerComputedTotals,
  req: Request,
): Promise<NextResponse<CheckoutResponse>> {
  if (!isBogConfigured) {
    return NextResponse.json(
      { error: "cardUnavailable" },
      { status: 400 },
    );
  }

  const pending = await createPendingOrder(orderInput).catch((err) => {
    reportError(err, { op: "createPendingOrder", paymentMethod: orderInput.paymentMethod, total: totals.total });
    return null;
  });
  if (!pending) {
    return NextResponse.json(
      { error: "orderFailed" },
      { status: 502 },
    );
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;

  const bog = await createBogPaymentOrder({
    externalOrderId: String(pending.id),
    // Charge the discounted total, not raw subtotal. Critical: the customer expects to pay
    // what the checkout UI showed them, and the discount was applied server-side.
    totalAmount: totals.total,
    currency: orderInput.subtotal.currencyCode,
    basket: orderInput.lines.map((l) => ({
      product_id: l.productHandle,
      description: `${l.productTitle} — ${l.variantTitle}`,
      quantity: l.quantity,
      unit_price: Number.parseFloat(l.unitPrice.amount),
    })),
    buyer: {
      full_name: `${orderInput.firstName} ${orderInput.lastName}`.trim(),
      email: orderInput.email,
      phone: orderInput.phone,
    },
    successUrl: `${origin}/${orderInput.locale}/checkout/success?order=${encodeURIComponent(pending.name)}`,
    failUrl: `${origin}/${orderInput.locale}/checkout/failed?order=${encodeURIComponent(pending.name)}`,
    callbackUrl: `${origin}/api/checkout/webhook`,
    language: orderInput.locale === "en" ? "en" : "ka",
  }).catch((err) => {
    reportError(err, { op: "createBogPaymentOrder", orderId: pending.id, total: totals.total });
    return null;
  });

  if (!bog) {
    return NextResponse.json(
      { error: "paymentSessionFailed" },
      { status: 502 },
    );
  }

  return NextResponse.json({ redirectUrl: bog.redirectUrl });
}

async function handleTbcCard(
  orderInput: ManualOrderInput,
  totals: ServerComputedTotals,
  req: Request,
): Promise<NextResponse<CheckoutResponse>> {
  if (!isTbcConfigured) {
    return NextResponse.json(
      { error: "cardUnavailable" },
      { status: 400 },
    );
  }

  const pending = await createPendingOrder(orderInput).catch((err) => {
    reportError(err, { op: "createPendingOrder", paymentMethod: orderInput.paymentMethod, total: totals.total });
    return null;
  });
  if (!pending) {
    return NextResponse.json(
      { error: "orderFailed" },
      { status: 502 },
    );
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL ?? new URL(req.url).origin;

  const tbc = await createTbcPayment({
    externalOrderId: String(pending.id),
    totalAmount: totals.total,
    currency: orderInput.subtotal.currencyCode,
    // `locale` is what the callback reads to route the customer back into their own language —
    // without it every shopper lands on the Georgian success page.
    returnUrl: `${origin}/api/checkout/tbc/callback?order=${encodeURIComponent(pending.name)}&shopify=${pending.id}&locale=${encodeURIComponent(orderInput.locale)}`,
    callbackUrl: `${origin}/api/checkout/tbc/webhook?shopify=${pending.id}`,
    language: orderInput.locale === "en" ? "EN" : "KA",
    userIpAddress: getClientIp(req),
  }).catch((err) => {
    reportError(err, { op: "createTbcPayment", orderId: pending.id, total: totals.total });
    return null;
  });

  if (!tbc) {
    return NextResponse.json(
      { error: "paymentSessionFailed" },
      { status: 502 },
    );
  }

  return NextResponse.json({ redirectUrl: tbc.redirectUrl });
}

/**
 * Places the order in EchoDesk and routes the shopper accordingly.
 *
 * The response tells us which of two worlds we're in: a `payment_url` means the tenant has a
 * card provider live and the shopper still has to pay; its absence means the order is already
 * booked (cash on delivery / bank transfer) and we can confirm immediately.
 *
 * `public_token` is carried through to the success page so the customer can track the order
 * without an account — it's the credential, so it never appears in a log line.
 */
async function handleEchoDeskOrder(
  orderInput: ManualOrderInput,
  totals: ServerComputedTotals,
): Promise<NextResponse<CheckoutResponse>> {
  // Caught here rather than deep in the client so the shopper gets a useful instruction
  // instead of "could not create order".
  if (!toEchoDeskPaymentMethod(orderInput.paymentMethod)) {
    return NextResponse.json(
      { error: "bankTransferUnavailable" },
      { status: 400 },
    );
  }

  const outcome = await createGuestOrder(orderInput).catch((err) => {
    reportError(err, {
      op: "echodesk.createGuestOrder",
      paymentMethod: orderInput.paymentMethod,
      total: totals.total,
    });
    // Typed as the outcome union so a thrown request narrows the same way a rejected one
    // does — otherwise the `stock` branch below is unreachable to the compiler.
    return {
      ok: false,
      error: `request failed: ${err instanceof Error ? err.message : String(err)}`,
    } as GuestOrderOutcome;
  });

  if (!outcome.ok) {
    // EchoDesk's 4xx text is English prose; classify it so the client can say it in the
    // shopper's own language rather than rendering an English sentence on a Georgian page.
    if (outcome.stock) {
      // The one rejection we can explain precisely. The product name comes from the
      // merchant's own catalogue, and the count is a number — no backend prose reaches
      // the shopper, who reads our sentence in their own language.
      return NextResponse.json(
        { error: "insufficientStock", stock: outcome.stock },
        { status: 400 },
      );
    }
    if (outcome.missingProductId !== undefined) {
      // The bag outlived the product. Name it from the bag itself — the backend only gives
      // an id, and "product 1" means nothing to the shopper.
      const line = orderInput.lines.find(
        (l) => parseEchoDeskGid(l.variantId)?.productId === outcome.missingProductId,
      );
      return NextResponse.json(
        { error: "itemUnavailable", unavailable: { product: line?.productTitle } },
        { status: 400 },
      );
    }
    if (!outcome.error) return NextResponse.json({ error: "orderFailed" }, { status: 502 });
    const key = classifyOrderError(outcome.error);
    // The generic line hides the cause from the shopper and from whoever is helping them over
    // WhatsApp, so an unclassified failure carries a short reason along for the page to show.
    return NextResponse.json(
      key === "orderFailed"
        ? { error: key, detail: outcome.error.slice(0, 160) }
        : { error: key },
      { status: key === "orderFailed" ? 502 : 400 },
    );
  }
  const order = outcome.order;

  // Bookkeeping hook, placed BEFORE the card branch so card orders (the usual case) are included.
  // Fire-and-forget and swallowed: it can never affect the shopper's checkout.
  void notifyBot({ orderNumber: order.orderNumber ?? String(order.id), token: order.publicToken }, orderInput).catch(
    (err) => reportError(err, { op: "notifyBot", orderId: String(order.id) }),
  );

  const step = paymentStep(orderInput.paymentMethod, order.paymentUrl);

  // Card flow: the gateway owns the next step.
  if (step.kind === "redirect") {
    return NextResponse.json({ redirectUrl: step.url, trackingToken: order.publicToken });
  }

  // A card order with no gateway session is unpaid. Reporting it as placed would clear the
  // shopper's cart, send a confirmation email and show a success page for money that never
  // moved — and the shop would find out when the parcel was expected.
  if (step.kind === "failed") {
    reportError(new Error("card order created without a payment url"), {
      op: "echodesk.paymentUrlMissing",
      orderId: String(order.id),
      paymentMethod: orderInput.paymentMethod,
    });
    return NextResponse.json({ error: "paymentSessionFailed" }, { status: 502 });
  }

  const reference = order.orderNumber ?? String(order.id);

  // Fire-and-forget confirmation, same as the manual flow: the order exists in EchoDesk either
  // way, and an email-provider hiccup shouldn't block the response.
  void sendOrderConfirmation({
    ...orderInput,
    orderId: reference,
    trackingToken: order.publicToken,
  }).catch((err) => {
    reportError(err, { op: "sendOrderConfirmation", orderId: reference });
  });

  return NextResponse.json({ orderId: reference, trackingToken: order.publicToken });
}