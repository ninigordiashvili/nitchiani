/**
 * The shop's working hours: every day from 10:00 until midnight, Tbilisi time.
 *
 * Orders are accepted at any hour. What the hours decide is which couriers are offered: the
 * instant ones (a bike or car within the hour) only collect during working hours, so overnight
 * the quote is cut down to couriers that arrive on a later day — see `courierOffered`.
 * Tbilisi is UTC+4 all year, but the zone is named rather than the offset so this stays right
 * if that ever changes.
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

/**
 * A courier that collects and delivers within the hour, read from its speed label
 * ("45-60 min. 🛵", "45-60 min delivery ⚡"). The quote carries the speed only as text, so this
 * reads the words: minutes or hours is instant, "Deliver tomorrow" and "N working days" are not.
 */
export function isInstantCourier(speed: string | null | undefined): boolean {
  return !!speed && /\bmin(ute)?s?\b|\bhours?\b|\bhrs?\b|წთ|წუთ|საათ/i.test(speed);
}

/** Whether a courier with this speed label is offered at `now`: instant ones only in working hours. */
export function courierOffered(speed: string | null | undefined, now: Date = new Date()): boolean {
  return !isInstantCourier(speed) || isOpenNow(now);
}
