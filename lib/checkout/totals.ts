import { bundleForCoupon, bundleShortfall } from "@/lib/bundles";
import { parseEchoDeskGid } from "@/lib/echodesk/adapt";
import { lookupProduct } from "@/lib/echodesk/client";
import { discountFor, findCoupon, type Coupon } from "@/lib/cart/coupons";
import { ARIEL_GROUP_CODE, ARIEL_GROUP_DISCOUNT, arielPromoEligibility, isArielGroupCode, isPrivateArielCode, privateArielCode } from "@/lib/echodesk/scoped-promo";
import { classifyPromoMessage, validatePromo } from "@/lib/echodesk/promo";
import { quoteItems, resolveShipping, type ShippingResolution } from "@/lib/echodesk/shipping";
import type { Locale } from "@/lib/i18n/config";

/**
 * Errors are returned as stable keys (e.g. `promoInvalid`), not sentences — the client
 * translates them so a Georgian shopper reads Georgian.
 *
 * Server-authoritative order totals. Never trust client-supplied subtotal/total/discount —
 * a DevTools user can edit the request before it leaves the browser. We recompute everything
 * from the line items + coupon registry. Kept in its own module (not inline in the route) so
 * the money math is unit-testable without spinning up the HTTP handler.
 *
 * All amounts are GEL (the storefront's transaction currency).
 */
export type ServerComputedTotals = {
  subtotal: number;
  discount: number;
  /** Delivery, added after the discount. Zero when the tenant charges none. */
  shipping: number;
  total: number;
  coupon: Coupon | null;
  /** Server-only alias for the merchant coupon, never returned to the client. */
  echoDeskCouponCode?: string;
  /** `shipping_method_id` to send with the order, when a flat method priced it. */
  shippingMethodId: number | null;
  /**
   * The courier tier chosen from a QuickShipper quote, as the order's
   * `quickshipper_provider_*` fields. Null throughout when a flat method priced delivery —
   * the two are alternatives, and sending both would describe an order twice.
   */
  courierName?: string | null;
  courierId?: number | null;
  courierFeeId?: string | null;
  /** GEL, for the chosen tier — what EchoDesk records as the shipping charge. */
  courierPrice?: number | null;
};

/** Minimal shape `computeTotals` needs from a cart line — a superset of the checkout line schema. */
export type TotalsLine = {
  unitPrice: { amount: string };
  quantity: number;
  /** Needed to judge a "buy N of this product" offer. */
  productHandle?: string;
  /** `gid://echodesk/Product/<id>` — the only place the numeric id for a shipping quote lives. */
  variantId?: string;
};

/**
 * Whether a "buy N" offer's condition is met by these lines.
 *
 * Enforced here as well as in the cart because this is where the charge is decided. EchoDesk
 * knows the code but not that it is a three-pack offer — its own rule is a minimum spend at
 * best — so without this the server would grant a discount the cart has already withdrawn,
 * and the shopper would be charged something different from what they were shown.
 */
function bundleConditionMet(lines: TotalsLine[], code: string): boolean {
  const bundle = bundleForCoupon(code);
  if (!bundle) return true;
  const countable = lines.map((l) => ({
    productHandle: l.productHandle ?? "",
    quantity: l.quantity,
  }));
  return bundleShortfall(bundle, countable) === 0;
}

export function computeTotals(
  lines: TotalsLine[],
  couponCode: string | null | undefined,
): { ok: true; totals: ServerComputedTotals } | { ok: false; error: string } {
  const subtotal = lines.reduce(
    (sum, l) => sum + Number.parseFloat(l.unitPrice.amount) * l.quantity,
    0,
  );

  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    return { ok: false, error: "invalidSubtotal" };
  }

  let coupon: Coupon | null = null;
  let discount = 0;
  if (couponCode) {
    coupon = findCoupon(couponCode);
    if (!coupon) {
      return { ok: false, error: "promoInvalid" };
    }
    // `discountFor` returns 0 when the min-subtotal gate fails, and the bundle check does
    // the same when the offer's pack count isn't met. Either way the coupon stays attached
    // to the order for analytics, but the charge is the full subtotal.
    discount = bundleConditionMet(lines, couponCode) ? discountFor(subtotal, coupon) : 0;
  }

  const total = Math.max(0, Math.round((subtotal - discount) * 100) / 100);
  return {
    ok: true,
    totals: { subtotal, discount, shipping: 0, total, coupon, shippingMethodId: null },
  };
}

/**
 * Totals when EchoDesk owns the catalog.
 *
 * Identical to `computeTotals` for the subtotal — that's still recomputed from the line items
 * and never taken from the client — but the discount comes from EchoDesk rather than the local
 * registry, because EchoDesk's guest checkout applies `promo_code` itself and charges the
 * total it computes. Discounting from two different rule sets would show the shopper one price
 * and take another.
 *
 * A validation failure (network, 5xx) refuses the order instead of falling back to full price:
 * silently dropping a discount the shopper was promised is a worse outcome than asking them to
 * try again.
 */
/**
 * Re-reads each line's price from EchoDesk.
 *
 * A cart line keeps the price it was added at, in localStorage, for as long as the shopper
 * keeps the bag — and nothing ever re-priced it. The route's "has the cart changed?" check
 * compared the client's subtotal against a subtotal computed from the client's own line
 * prices, so it could only ever catch a browser contradicting itself. Raise a price in
 * EchoDesk and a week-old bag would show the old total while EchoDesk charged the new one:
 * the shopper sees one number on the card page and another on their statement.
 *
 * A line whose product can't be read is left alone — stock and availability are EchoDesk's
 * call at order time, and refusing to price an order because a lookup timed out would turn a
 * network blip into a lost sale.
 */
export async function repriceLines(lines: TotalsLine[]): Promise<TotalsLine[]> {
  const ids = new Set<number>();
  for (const line of lines) {
    const ref = line.variantId ? parseEchoDeskGid(line.variantId) : null;
    if (ref?.productId) ids.add(ref.productId);
  }
  if (ids.size === 0) return lines;

  const found = new Map(
    await Promise.all(
      [...ids].map(async (id) => [id, await lookupProduct(id).catch(() => null)] as const),
    ),
  );

  return lines.map((line) => {
    const ref = line.variantId ? parseEchoDeskGid(line.variantId) : null;
    const product = ref?.productId ? found.get(ref.productId) : null;
    if (!product || product === "missing") return line;
    const variant =
      ref?.kind === "variant" ? product.variants?.find((v) => v.id === ref.id) : undefined;
    const live = Number.parseFloat(variant?.price ?? product.price ?? "");
    if (!Number.isFinite(live) || live <= 0) return line;
    return { ...line, unitPrice: { amount: live.toFixed(2) } };
  });
}

export async function computeTotalsWithEchoDesk(
  rawLines: TotalsLine[],
  couponCode: string | null | undefined,
): Promise<{ ok: true; totals: ServerComputedTotals } | { ok: false; error: string }> {
  // Today's prices, not the ones the browser has been carrying around. The route compares the
  // subtotal that comes out of this against the client's and asks the shopper to re-confirm
  // when they disagree.
  const lines = await repriceLines(rawLines);
  const base = computeTotals(lines, null);
  if (!base.ok) return base;

  const code = couponCode?.trim();
  if (!code) return base;

  if (isPrivateArielCode(code)) return { ok: false, error: "promoInvalid" };
  const scoped = isArielGroupCode(code);
  let backendCode = code;
  if (scoped) {
    const eligibility = await arielPromoEligibility(lines);
    if (eligibility === "ineligible") return { ok: false, error: "promoArielOnly" };
    const privateCode = privateArielCode();
    if (eligibility !== "valid" || !privateCode) return { ok: false, error: "promoUnavailable" };
    backendCode = privateCode;
  }
  const result = await validatePromo(backendCode, base.totals.subtotal);
  if (!result) {
    return { ok: false, error: "promoUnavailable" };
  }
  if (!result.valid) {
    // Classified, not passed through: the backend writes English and the client translates.
    const reason = classifyPromoMessage(result.message);
    return { ok: false, error: reason === "minimum" ? "promoMinimum" : "promoInvalid" };
  }

  if (scoped && result.discountAmount !== ARIEL_GROUP_DISCOUNT) return { ok: false, error: "promoUnavailable" };
  const discount = bundleConditionMet(lines, code)
    ? Math.min(result.discountAmount ?? 0, base.totals.subtotal)
    : 0;
  const total = Math.max(0, Math.round((base.totals.subtotal - discount) * 100) / 100);
  return {
    ok: true,
    totals: {
      subtotal: base.totals.subtotal,
      discount,
      shipping: 0,
      total,
      // The registry entry is only used for display/analytics; the money came from EchoDesk.
      coupon: findCoupon(code) ?? { code: scoped ? ARIEL_GROUP_CODE : code.toUpperCase(), type: "amount", value: discount },
      ...(scoped ? { echoDeskCouponCode: backendCode } : {}),
      shippingMethodId: null,
    },
  };
}

/**
 * Adds delivery to already-computed totals.
 *
 * Priced here rather than taken from the request: the client shows an estimate, but what the
 * customer is charged has to be decided where they can't edit it. Both ask the same endpoint
 * with the same address moments apart, so they agree in practice.
 *
 * Delivery is added *after* the discount — a coupon takes money off the goods, not off the
 * courier — and a failure to price it charges nothing rather than blocking the order.
 */
export async function withShipping(
  totals: ServerComputedTotals,
  locale: Locale,
  address: { street: string; city: string; lat?: number; lng?: number },
  lines: TotalsLine[],
  /** The method the shopper chose; null lets the shop's default apply. */
  chosenMethodId: number | null = null,
  /** The courier tier the shopper chose; null takes the quote's own default. */
  chosenCourierKey: string | null = null,
): Promise<
  | { totals: ServerComputedTotals; reason: null }
  /** Delivery couldn't be priced; the caller turns this into an error the shopper can act on. */
  | { totals: null; reason: Exclude<ShippingResolution["status"], "priced" | "unpriced"> }
> {
  const items = quoteItems(
    lines.map((l) => ({ variantId: l.variantId ?? "", quantity: l.quantity })),
  );

  const resolution = await resolveShipping(
    locale,
    totals.subtotal,
    { items, street: address.street, city: address.city, lat: address.lat, lng: address.lng },
    chosenMethodId,
  );

  // The shop prices delivery by courier quote alone and this order can't be quoted. Refusing
  // is the point: the alternative is shipping free without meaning to, which nobody notices
  // until the money has gone.
  if (resolution.status !== "priced" && resolution.status !== "unpriced") {
    return { totals: null, reason: resolution.status };
  }
  if (resolution.status === "unpriced") {
    return { totals: { ...totals, shipping: 0, shippingMethodId: null }, reason: null };
  }

  // Price what the shopper actually picked. The quote leads with the cheapest, so charging
  // the top-level number would undercharge anyone who chose a faster courier.
  const picked = chosenCourierKey
    ? resolution.option.couriers?.find((c) => c.key === chosenCourierKey)
    : undefined;
  const option = picked
    ? {
        ...resolution.option,
        price: picked.price,
        label: picked.name,
        courierId: picked.id,
        feeId: picked.feeId,
      }
    : resolution.option;
  const shipping = option.price > 0 ? Math.round(option.price * 100) / 100 : 0;

  // Carried whenever the price came from a courier quote, including a quote that came back
  // free: the parcel still has to be booked with that courier, and dropping the id because
  // the charge was zero leaves the back office guessing who is collecting it.
  const courier =
    option.source === "quote"
      ? {
          courierName: option.label,
          courierId: option.courierId ?? null,
          courierFeeId: option.feeId ?? null,
          courierPrice: shipping,
        }
      : { courierName: null, courierId: null, courierFeeId: null, courierPrice: null };

  return {
    totals: {
      ...totals,
      shipping,
      shippingMethodId: option.methodId,
      ...courier,
      total: Math.round((totals.total + shipping) * 100) / 100,
    },
    reason: null,
  };
}