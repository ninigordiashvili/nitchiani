"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ImageRef, Money } from "../shopify/types";
import { type Coupon, type CouponError, discountFor, findCoupon } from "./coupons";
import { clampToStock } from "./stock";
import { hasArielGroupVariant, isArielGroupCode } from "@/lib/cart/scoped-promo";
import { replaceCartLine, type CartLineOption } from "./replace-line";
import { bundleForCoupon, bundleShortfall } from "../bundles";
import { checkPromoAction } from "@/app/actions/promo";
import { checkCartLinesAction, paymentStateAction } from "@/app/actions/cart";
import { forgetPendingPayment, loadPendingPayment } from "./pending-payment";
import { isCouponUsed, markCouponUsed } from "./used-coupons";
import { markSoldOut } from "./sold-out";
import { CURRENCY, trackEvent } from "../analytics/ga";
import type { PromoReason } from "@/lib/echodesk/promo";

// Bump the version when image hosts or line shape change, so stale localStorage entries
// don't crash the cart UI on the next visit.
//   v1 → Unsplash URLs (broken hostnames)
//   v2 → picsum + local images
//   v3 → variant titles changed (no longer always "One Size") — old variantIds may be stale
//   v4 → catalog moved to EchoDesk. Lines saved before that carry sample-catalog ids
//        (gid://nitchiani/...), which guest checkout refuses outright — so a returning
//        shopper with an old bag could not place an order at all, and the error told them
//        nothing. Dropping those lines is the only recovery that leaves them able to buy.
// v5: lines now carry the stock ceiling they were added under. A v4 line has none, so it
//     would keep its unchecked quantity forever — including bags already holding more than
//     the shop can ship, which is exactly the state this change exists to prevent. Those
//     bags fail at checkout with a message that doesn't say which item is the problem, so
//     clearing them is what leaves the shopper able to buy.
const STORAGE_KEY = "nitchiani:cart:v5";
const LEGACY_STORAGE_KEYS = [
  "nitchiani:cart:v1",
  "nitchiani:cart:v2",
  "nitchiani:cart:v3",
  "nitchiani:cart:v4",
];
// Coupons are validated by EchoDesk now, and the old registry's codes (WELCOME10, …) are not
// in it — a saved one would be rejected at checkout, so old entries go with the cart.
const COUPON_STORAGE_KEY = "nitchiani:cart:coupon:v2";
const LEGACY_COUPON_KEYS = ["nitchiani:cart:coupon:v1"];

export type LocalCartLine = {
  variantId: string;
  productHandle: string;
  productTitle: string;
  variantTitle: string;
  hasOptions?: boolean;
  image: ImageRef;
  unitPrice: Money;
  quantity: number;
  /**
   * Units the shop can ship, captured when the line was added. `undefined` means the backend
   * doesn't track stock for it. Stored on the line because the cart page's stepper has only
   * the line to work from — it never sees the product.
   */
  maxQuantity?: number;
};

type CartState = {
  lines: LocalCartLine[];
  totalQuantity: number;
  /** Pre-discount sum of line items. Always in GEL (transaction currency). */
  subtotal: Money;
  coupon: Coupon | null;
  /** GEL amount removed by the applied coupon. Zero if no coupon or min not met. */
  discount: Money;
  /** Post-discount total. Equal to `subtotal` when no coupon is applied. */
  total: Money;
  /** Last attempted-apply error, cleared by a successful apply or remove. */
  couponError: CouponError | null;
  /** Backend explanation for a rejected code, when there is one. */
  /** Why the last code was rejected, as a translatable key — never backend prose. */
  couponReason: PromoReason | null;
  /** Threshold behind a `minimum` rejection, when known. */
  couponMinSubtotal: number | null;
  /** Units still needed for a "buy N" offer; 0 when met, null when the code has no such rule. */
  couponShortfall: number | null;
  /** Names of lines dropped on load because the shop no longer sells them. */
  removedUnavailable: string[];
  /** Names of lines dropped on load because they had sold out. */
  removedSoldOut: string[];
};

type CartActions = {
  /**
   * Adds to the bag and returns how many units actually went in — 0 when the bag already
   * holds all the stock there is. Callers confirm to the shopper only when it's above 0.
   */
  addLine: (line: Omit<LocalCartLine, "quantity"> & { quantity?: number }) => number;
  /** Units of this variant the bag can still take: Infinity when stock isn't tracked. */
  canAdd: (variantId: string, maxQuantity: number | undefined) => number;
  updateQuantity: (variantId: string, quantity: number) => void;
  removeLine: (variantId: string) => void;
  replaceLine: (variantId: string, option: CartLineOption) => boolean;
  clear: () => void;
  applyCoupon: (code: string) => Promise<boolean>;
  removeCoupon: () => void;
  clearCouponError: () => void;
  dismissRemovedUnavailable: () => void;
  /** Stable, so holding it does not re-render a component when the drawer opens. */
  setOpen: (open: boolean) => void;
};

const CartContext = createContext<(CartState & CartActions) | null>(null);
/**
 * Whether the drawer is open, on its own channel. It used to ride in the main context, so every
 * component that read the cart — each product card's add button among them — re-rendered when
 * the drawer opened or closed, and opening it on a long page felt like the page reloading.
 * Only the drawer, and what has to close when it opens, read this.
 */
const CartOpenContext = createContext<boolean>(false);

function computeTotals(lines: LocalCartLine[]): {
  totalQuantity: number;
  subtotal: Money;
} {
  const totalQuantity = lines.reduce((sum, l) => sum + l.quantity, 0);
  const currency = lines[0]?.unitPrice.currencyCode ?? "GEL";
  const amount = lines.reduce(
    (sum, l) => sum + Number.parseFloat(l.unitPrice.amount) * l.quantity,
    0,
  );
  return {
    totalQuantity,
    subtotal: { amount: amount.toFixed(2), currencyCode: currency },
  };
}

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [lines, setLinesState] = useState<LocalCartLine[]>([]);
  /**
   * Mirrors `lines`, but updated synchronously — including for a state update React hasn't
   * flushed yet. `applyCoupon` needs it: the homepage offer adds three packs and applies its
   * code in the same tick, and validating against the pre-add subtotal fails the backend's
   * ₾240 minimum. Reading React state there would always be one update behind.
   */
  const linesRef = useRef<LocalCartLine[]>([]);
  const setLines = useCallback(
    (next: LocalCartLine[] | ((prev: LocalCartLine[]) => LocalCartLine[])) => {
      linesRef.current = typeof next === "function" ? next(linesRef.current) : next;
      setLinesState(linesRef.current);
    },
    [],
  );
  const [couponCode, setCouponCode] = useState<string | null>(null);
  const [couponError, setCouponError] = useState<CouponError | null>(null);
  /** Discount as priced by the backend, when it did the pricing. Null means price locally. */
  const [serverDiscount, setServerDiscount] = useState<number | null>(null);
  /**
   * The coupon the backend approved. Needed because `findCoupon` only knows the local
   * registry: a code EchoDesk accepts but we've never heard of would otherwise leave
   * `coupon` null, and the applied-state chip — the only confirmation the shopper gets —
   * would never render. They'd see the field simply empty itself.
   */
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  /** Why the last code was rejected, as a translatable key. */
  const [couponReason, setCouponReason] = useState<PromoReason | null>(null);
  /** Spend threshold behind a `minimum` rejection, so the UI can name the actual figure. */
  const [couponMinSubtotal, setCouponMinSubtotal] = useState<number | null>(null);
  const [open, setOpen] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [removedUnavailable, setRemovedUnavailable] = useState<string[]>([]);
  const [removedSoldOut, setRemovedSoldOut] = useState<string[]>([]);

  useEffect(() => {
    try {
      // Wipe legacy versions so old image URLs (now banned hosts) can't crash the cart UI.
      for (const key of [...LEGACY_STORAGE_KEYS, ...LEGACY_COUPON_KEYS]) localStorage.removeItem(key);

      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) setLines(JSON.parse(raw) as LocalCartLine[]);

      const savedCoupon = localStorage.getItem(COUPON_STORAGE_KEY);
      // A code spent on a paid order doesn't come back with the bag.
      if (savedCoupon && !isCouponUsed(savedCoupon)) setCouponCode(savedCoupon);
    } catch {
      // ignore corrupted storage
    } finally {
      setHydrated(true);
    }
  }, [setLines]);

  useEffect(() => {
    if (!hydrated) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(lines));
  }, [lines, hydrated]);

  /**
   * Once per visit, ask whether everything in the restored bag is still sold. A product
   * deleted or recreated since it went in keeps its old id here and looks normal, then fails
   * at the very last step of checkout. Dropping it now — and saying so — costs the shopper
   * nothing; finding out after filling in the whole form costs the order.
   */
  useEffect(() => {
    if (!hydrated) return;
    const restored = linesRef.current;
    if (restored.length === 0) return;
    let cancelled = false;
    void checkCartLinesAction(restored.map((l) => l.variantId))
      .then(({ gone, stock }) => {
        if (cancelled) return;
        // Today's limits, for the lines that survive. The bag captured `maxQuantity` when
        // each line was added and never refreshed it, so with one or two units in stock a
        // bag left overnight asked for more than exists — and the only place that was ever
        // said was EchoDesk refusing the whole order at the last step.
        if (stock.length > 0) {
          const limits = new Map(stock.map((s) => [s.variantId, s.available]));
          setLines((prev) =>
            prev.map((l) => {
              const max = limits.get(l.variantId);
              if (max === undefined || max === l.maxQuantity) return l;
              return { ...l, maxQuantity: max, quantity: Math.min(l.quantity, Math.max(1, max)) };
            }),
          );
        }
        if (gone.length === 0) return;
        const reasons = new Map(gone.map((g) => [g.variantId, g.reason]));
        const titlesFor = (reason: string) =>
          linesRef.current.filter((l) => reasons.get(l.variantId) === reason).map((l) => l.productTitle);
        const unavailable = titlesFor("unavailable");
        const soldOut = titlesFor("soldOut");
        setLines((prev) => prev.filter((l) => !reasons.has(l.variantId)));
        if (unavailable.length > 0) setRemovedUnavailable(unavailable);
        if (soldOut.length > 0) {
          setRemovedSoldOut(soldOut);
          // Cards and buy buttons elsewhere show it as sold out straight away, rather than
          // waiting for the listing cache to catch up.
          markSoldOut(
            linesRef.current.filter((l) => reasons.get(l.variantId) === "soldOut").map((l) => l.productHandle),
          );
        }
      })
      // Couldn't check: keep the bag as it is. Checkout still names a gone product if one slips by.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hydrated, setLines]);

  const dismissRemovedUnavailable = useCallback(() => {
    setRemovedUnavailable([]);
    setRemovedSoldOut([]);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    if (couponCode) localStorage.setItem(COUPON_STORAGE_KEY, couponCode);
    else localStorage.removeItem(COUPON_STORAGE_KEY);
  }, [couponCode, hydrated]);

  // Cross-tab sync. `storage` events fire on every tab EXCEPT the one that triggered the
  // change — so when a user adds an item in Tab A, this listener picks it up in Tab B and
  // updates state without a refresh. Same for the coupon code.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.storageArea !== localStorage) return;
      if (e.key === STORAGE_KEY) {
        try {
          const next = e.newValue ? (JSON.parse(e.newValue) as LocalCartLine[]) : [];
          setLines(next);
        } catch {
          // ignore corrupted/foreign payloads
        }
      } else if (e.key === COUPON_STORAGE_KEY) {
        setCouponCode(e.newValue);
        // Clear any stale validation error inherited from this tab; the other tab is now
        // the source of truth on whether a coupon is applied.
        setCouponError(null);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [setLines]);

  const addLine = useCallback(
    (line: Omit<LocalCartLine, "quantity"> & { quantity?: number }) => {
      const qty = line.quantity ?? 1;
      // setLines applies the updater synchronously (see above), so this is set by the time
      // it returns.
      let added = 0;
      setLines((prev) => {
        const idx = prev.findIndex((l) => l.variantId === line.variantId);
        if (idx >= 0) {
          const next = [...prev];
          // Clamp the *total*, not the increment: three taps of + on a product with two in
          // stock must land on two, not six.
          const max = line.maxQuantity ?? next[idx].maxQuantity;
          const quantity = clampToStock(next[idx].quantity + qty, max);
          added = quantity - next[idx].quantity;
          if (added <= 0) return prev;
          next[idx] = { ...next[idx], maxQuantity: max, quantity };
          return next;
        }
        const clamped = clampToStock(qty, line.maxQuantity);
        // Nothing in stock — the line never enters the bag at all, rather than entering at
        // zero and rendering as a phantom row.
        if (clamped === 0) return prev;
        added = clamped;
        return [...prev, { ...line, quantity: clamped }];
      });
      if (added > 0) {
        // One place covers every way into the bag (card +, product page, sticky bar, bundles).
        const price = Number.parseFloat(line.unitPrice.amount);
        trackEvent("add_to_cart", {
          currency: CURRENCY,
          value: price * added,
          items: [
            {
              item_id: line.productHandle,
              item_name: line.productTitle,
              item_variant: line.variantTitle,
              price,
              quantity: added,
            },
          ],
        });
      }
      return added;
      // Deliberately does NOT open the drawer. Interrupting the browse flow to show a
      // cart the user didn't ask for costs more than it confirms; the count badge nudging
      // in the header / bottom nav carries the acknowledgement instead.
    },
    [setLines],
  );

  const canAdd = useCallback(
    (variantId: string, maxQuantity: number | undefined) => {
      if (maxQuantity === undefined || !Number.isFinite(maxQuantity)) return Infinity;
      const inBag = lines.find((l) => l.variantId === variantId)?.quantity ?? 0;
      return Math.max(0, Math.floor(maxQuantity) - inBag);
    },
    [lines],
  );

  const updateQuantity = useCallback((variantId: string, quantity: number) => {
    setLines((prev) =>
      quantity <= 0
        ? prev.filter((l) => l.variantId !== variantId)
        : prev.map((l) =>
            l.variantId === variantId
              ? { ...l, quantity: clampToStock(quantity, l.maxQuantity) }
              : l,
          ),
    );
  }, [setLines]);

  const replaceLine = useCallback((variantId: string, option: CartLineOption) => {
    let changed = false;
    setLines((prev) => {
      const next = replaceCartLine(prev, variantId, option);
      changed = next !== prev;
      return next;
    });
    return changed;
  }, [setLines]);

  const removeLine = useCallback((variantId: string) => {
    setLines((prev) => prev.filter((l) => l.variantId !== variantId));
  }, [setLines]);

  const clear = useCallback(() => {
    setLines([]);
    setCouponCode(null);
    setServerDiscount(null);
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponReason(null);
    // An empty bag is waiting on nothing.
    forgetPendingPayment();
  }, [setLines]);

  /**
   * Back from the bank, on whatever page: if the card order this bag went into has been paid,
   * the bag is done with. A failed or cancelled payment keeps the bag for another try; a
   * pending one, or one we couldn't look up, is left alone until the next visit.
   */
  useEffect(() => {
    if (!hydrated) return;
    const pending = loadPendingPayment();
    if (!pending?.token) return;
    let cancelled = false;
    void paymentStateAction(pending.token)
      .then((state) => {
        if (cancelled) return;
        if (state === "paid") {
          // Paid: the code on that order is spent, and the bag is done with.
          markCouponUsed(pending.coupon);
          clear();
        }
        else if (state === "failed") forgetPendingPayment();
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hydrated, clear]);

  const totals = useMemo(() => computeTotals(lines), [lines]);

  // `findCoupon` returns a reference into the module-level registry, so this stays stable
  // across renders as long as the code does.
  const coupon = appliedCoupon ?? (couponCode ? findCoupon(couponCode) : null);
  const subtotalNum = Number.parseFloat(totals.subtotal.amount);

  /**
   * Units still missing for a "buy N" offer, or null when the code carries no such
   * condition. Recomputed from the lines on every change, which is the point: the backend
   * priced the code once, against the bag as it stood then, and nothing revisited that when
   * a pack was later removed.
   */
  const bundle = coupon ? bundleForCoupon(coupon.code) : null;
  const couponShortfall = bundle ? bundleShortfall(bundle, lines) : null;

  // When the backend priced the code, its number wins. It is the one that will actually be
  // charged, and recomputing locally from a registry the backend doesn't share would let the
  // cart advertise a discount checkout won't honour.
  //
  // Except when the offer's own condition has stopped being met. A frozen server amount kept
  // taking ₾15 off a two-pack bag, so the cart promised a discount the offer doesn't give —
  // and the code stays attached, so putting the third pack back restores it.
  const scopedIneligible = isArielGroupCode(couponCode) && !hasArielGroupVariant(lines);
  const discountAmount =
    scopedIneligible || (couponShortfall && couponShortfall > 0)
      ? 0
      : serverDiscount !== null
        ? Math.min(serverDiscount, subtotalNum)
        : coupon
          ? discountFor(subtotalNum, coupon)
          : 0;
  const totalNum = Math.max(0, subtotalNum - discountAmount);
  const currencyCode = totals.subtotal.currencyCode;

  /**
   * Re-price an applied code whenever the bag's total changes.
   *
   * The backend prices a code against the subtotal it's shown, once. Applied to an empty bag
   * — which is what the welcome popup does on a first visit — that price is ₾0, and it stayed
   * ₾0 after products went in: the bag showed "WELCOME10 −₾0.00" on an ₾80 order. Asking
   * again on every change keeps the discount on screen the one checkout will charge.
   *
   * Debounced, so tapping + several times asks once. A failed request changes nothing.
   */
  useEffect(() => {
    if (!hydrated || !couponCode) return;
    let cancelled = false;
    const id = window.setTimeout(async () => {
      const result = await checkPromoAction(couponCode, subtotalNum, lines.map(({variantId, quantity}) => ({variantId, quantity}))).catch(() => null);
      if (cancelled || !result || result.status === "unavailable") return;
      if (result.status === "valid") {
        setServerDiscount(result.discount);
        setAppliedCoupon({ code: result.code, type: "amount", value: result.discount });
        setCouponError(null);
        setCouponReason(null);
        setCouponMinSubtotal(null);
      } else {
        // No longer applies to this bag (e.g. below a minimum spend): keep the code attached,
        // take nothing off, and say why — adding more puts it back.
        setServerDiscount(0);
        setCouponError(result.reason === "minimum" ? "minimum" : "invalid");
        setCouponReason(result.reason);
        setCouponMinSubtotal(result.minSubtotal ?? null);
      }
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(id);
    };
  }, [hydrated, couponCode, subtotalNum, lines]);

  // Memoised on primitives. Built inline these were fresh objects every render, which put a
  // never-equal value in the context `useMemo` below — so every cart consumer in the tree
  // re-rendered on every provider render.
  const discount: Money = useMemo(
    () => ({ amount: discountAmount.toFixed(2), currencyCode }),
    [discountAmount, currencyCode],
  );
  const total: Money = useMemo(
    () => ({ amount: totalNum.toFixed(2), currencyCode }),
    [totalNum, currencyCode],
  );

  // Asks the server, so the cart gets exactly the answer checkout will give later — a code
  // accepted here and refused at checkout is the worst version of this feature.
  const applyCoupon = useCallback(
    async (code: string) => {
      // Priced against the pending lines, so a code applied in the same tick as an add is
      // checked against the bag the shopper will actually have.
      const pendingSubtotal = linesRef.current.reduce(
        (sum, l) => sum + Number.parseFloat(l.unitPrice.amount) * l.quantity,
        0,
      );
      // Already spent from this browser: refused here rather than at checkout, where the
      // shopper would have filled in the whole form first.
      if (isCouponUsed(code)) {
        setCouponError("invalid");
        setCouponReason("usageLimit");
        setCouponMinSubtotal(null);
        return false;
      }
      const result = await checkPromoAction(code, pendingSubtotal, linesRef.current.map(({variantId, quantity}) => ({variantId, quantity}))).catch(() => null);
      if (!result || result.status === "unavailable") {
        // Couldn't reach the backend — distinct from a bad code, so say so rather than
        // telling someone their valid code is invalid.
        setCouponError("unavailable");
        setCouponReason(null);
        setCouponMinSubtotal(null);
        return false;
      }
      if (result.status === "invalid") {
        setCouponError(result.reason === "minimum" ? "minimum" : "invalid");
        setCouponMinSubtotal(result.minSubtotal ?? null);
        // Keep *why* — minimum spend, expiry, already used. That's the difference between
        // "this code isn't valid" and something the shopper can act on.
        setCouponReason(result.reason);
        return false;
      }
      setCouponCode(result.code);
      setServerDiscount(result.discount);
      // Represent it as a fixed amount: the backend gave us money, not a rule, and inventing
      // a percentage from it would misreport the offer.
      setAppliedCoupon({ code: result.code, type: "amount", value: result.discount });
      setCouponError(null);
      setCouponReason(null);
      setCouponMinSubtotal(null);
      return true;
    },
    [],
  );

  const removeCoupon = useCallback(() => {
    setCouponCode(null);
    setServerDiscount(null);
    setAppliedCoupon(null);
    setCouponError(null);
    setCouponReason(null);
  }, []);

  /**
   * Detach a code whose offer no longer applies — the third pack was removed.
   *
   * The alternative was leaving it attached but inert, which reads as a discount the shop is
   * refusing to honour. Removing it says plainly that the offer has lapsed, and the reason
   * is set so the field can explain rather than the chip just vanishing.
   *
   * Runs on hydration too, so a bag restored from storage can't carry a stale code back.
   */
  useEffect(() => {
    if (!hydrated || couponShortfall === null || couponShortfall <= 0) return;
    setCouponCode(null);
    setServerDiscount(null);
    setAppliedCoupon(null);
    setCouponReason(null);
    setCouponMinSubtotal(null);
    setCouponError("bundleLapsed");
  }, [hydrated, couponShortfall]);

  const clearCouponError = useCallback(() => {
    setCouponError(null);
    setCouponReason(null);
    setCouponMinSubtotal(null);
  }, []);

  const value = useMemo(
    () => ({
      lines,
      ...totals,
      coupon,
      discount,
      total,
      couponError,
      couponReason,
      couponMinSubtotal,
      couponShortfall,
      removedUnavailable,
      removedSoldOut,
      dismissRemovedUnavailable,
      addLine,
      canAdd,
      updateQuantity,
      removeLine,
      replaceLine,
      clear,
      applyCoupon,
      removeCoupon,
      clearCouponError,
      setOpen,
    }),
    [
      lines,
      totals,
      coupon,
      discount,
      total,
      couponError,
      couponReason,
      couponMinSubtotal,
      couponShortfall,
      removedUnavailable,
      removedSoldOut,
      dismissRemovedUnavailable,
      addLine,
      canAdd,
      updateQuantity,
      removeLine,
      replaceLine,
      clear,
      applyCoupon,
      removeCoupon,
      clearCouponError,
    ],
  );

  return (
    <CartContext.Provider value={value}>
      <CartOpenContext.Provider value={open}>{children}</CartOpenContext.Provider>
    </CartContext.Provider>
  );
}

/** Whether the cart drawer is open. Prefer this to `useCart()` when that is all you need. */
export function useCartOpen() {
  return useContext(CartOpenContext);
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used inside <CartProvider>");
  return ctx;
}
