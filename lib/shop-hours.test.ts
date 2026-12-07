import { describe, expect, it } from "vitest";
import { isOpenNow, shopHour } from "./shop-hours";

// Tbilisi is UTC+4, so 10:00 there is 06:00Z.
const at = (iso: string) => new Date(iso);

describe("shop hours (Tbilisi time)", () => {
  it("reads the hour in Tbilisi, not UTC", () => {
    expect(shopHour(at("2026-12-07T06:00:00Z"))).toBe(10);
    expect(shopHour(at("2026-12-07T20:00:00Z"))).toBe(0);
  });

  it("is closed just before 10:00", () => {
    expect(isOpenNow(at("2026-12-07T05:59:00Z"))).toBe(false); // 09:59
  });

  it("opens at 10:00", () => {
    expect(isOpenNow(at("2026-12-07T06:00:00Z"))).toBe(true);
  });

  it("is open until 23:59", () => {
    expect(isOpenNow(at("2026-12-07T19:59:00Z"))).toBe(true); // 23:59
  });

  it("closes at midnight and stays closed overnight", () => {
    expect(isOpenNow(at("2026-12-07T20:00:00Z"))).toBe(false); // 00:00
    expect(isOpenNow(at("2026-12-07T23:30:00Z"))).toBe(false); // 03:30
  });
});
