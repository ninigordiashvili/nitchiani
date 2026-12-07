/**
 * When the shop takes orders: every day from 10:00 until midnight, Tbilisi time.
 *
 * One definition, read by both the checkout form (which says so and holds the button) and the
 * order route (which is the real gate — a page left open overnight, or a hand-rolled request,
 * never meets the form). Tbilisi is UTC+4 all year, but the zone is named rather than the
 * offset so this stays right if that ever changes.
 *
 * Browsing and filling the bag are never restricted; only creating an order is.
 */
export const SHOP_TIME_ZONE = "Asia/Tbilisi";
export const OPEN_HOUR = 10;
/** Exclusive: 24 means open through 23:59, closed from 00:00. */
export const CLOSE_HOUR = 24;

/** The hour (0-23) on the clock in Tbilisi at `now`. */
export function shopHour(now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: SHOP_TIME_ZONE,
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  return Number(parts.find((p) => p.type === "hour")?.value ?? "0");
}

export function isOpenNow(now: Date = new Date()): boolean {
  const h = shopHour(now);
  return h >= OPEN_HOUR && h < CLOSE_HOUR;
}
