/**
 * A planned pause in taking orders (the owner is away).
 *
 * The window is written with an explicit +04:00 offset — Tbilisi has no daylight saving — so it
 * means the same instant on the server, in the shopper's browser and in tests. Orders stop at
 * the first instant of `CLOSED_FROM` and resume at `REOPENS`; nothing needs switching back.
 *
 * To plan another pause, change the three dates and the wording in `closure.*` (both locales).
 * Once the window is in the past the whole feature is silent.
 */
export const ANNOUNCE_FROM = "2026-12-29T00:00:00+04:00";
export const CLOSED_FROM = "2026-12-30T00:00:00+04:00";
export const REOPENS = "2027-01-02T00:00:00+04:00";

const at = (iso: string) => Date.parse(iso);

/** Orders are refused: from the first instant of the window until it reopens. */
export function isStoreClosed(now: Date = new Date()): boolean {
  const t = now.getTime();
  return t >= at(CLOSED_FROM) && t < at(REOPENS);
}

/** The notice is up: the day before the pause, and for as long as it lasts. */
export function isClosureAnnounced(now: Date = new Date()): boolean {
  const t = now.getTime();
  return t >= at(ANNOUNCE_FROM) && t < at(REOPENS);
}
