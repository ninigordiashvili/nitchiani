import { describe, expect, it } from "vitest";
import { isClosureAnnounced, isStoreClosed } from "./store-closure";

const d = (s: string) => new Date(s);

describe("store closure", () => {
  it("takes orders until the last minute of 29 December, Tbilisi time", () => {
    expect(isStoreClosed(d("2026-12-29T23:59:59+04:00"))).toBe(false);
  });
  it("is closed from the first instant of 30 December through 1 January", () => {
    expect(isStoreClosed(d("2026-12-30T00:00:00+04:00"))).toBe(true);
    expect(isStoreClosed(d("2026-12-31T12:00:00+04:00"))).toBe(true);
    expect(isStoreClosed(d("2027-01-01T23:59:59+04:00"))).toBe(true);
  });
  it("reopens at the start of 2 January", () => {
    expect(isStoreClosed(d("2027-01-02T00:00:00+04:00"))).toBe(false);
  });
  it("announces the day before and stops after reopening", () => {
    expect(isClosureAnnounced(d("2026-12-28T23:59:59+04:00"))).toBe(false);
    expect(isClosureAnnounced(d("2026-12-29T00:00:00+04:00"))).toBe(true);
    expect(isClosureAnnounced(d("2027-01-02T00:00:00+04:00"))).toBe(false);
  });
});
