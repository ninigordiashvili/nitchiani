import { describe, expect, it } from "vitest";
import { courierOffered, isInstantCourier, isOpenNow, shopHour } from "./shop-hours";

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

describe("which couriers are offered", () => {
  const speeds = {
    glovo: "45-60 min delivery ⚡",
    wolt: "45-60 min. 🚀",
    goTruck: "45-90 min. 🚚",
    deliverers: "Deliver tomorrow 🚚",
    easyWay: "2 working days delivery",
    post: "4 working days delivery",
  };

  it("reads minutes and hours as instant, days as not", () => {
    expect(isInstantCourier(speeds.glovo)).toBe(true);
    expect(isInstantCourier(speeds.wolt)).toBe(true);
    expect(isInstantCourier(speeds.goTruck)).toBe(true);
    expect(isInstantCourier(speeds.deliverers)).toBe(false);
    expect(isInstantCourier(speeds.easyWay)).toBe(false);
    expect(isInstantCourier(speeds.post)).toBe(false);
    expect(isInstantCourier(null)).toBe(false);
  });

  it("offers every courier during working hours", () => {
    const noon = at("2026-12-07T08:00:00Z"); // 12:00 in Tbilisi
    for (const s of Object.values(speeds)) expect(courierOffered(s, noon)).toBe(true);
  });

  it("drops only the instant couriers overnight", () => {
    const night = at("2026-12-07T21:00:00Z"); // 01:00 in Tbilisi
    expect(courierOffered(speeds.glovo, night)).toBe(false);
    expect(courierOffered(speeds.wolt, night)).toBe(false);
    expect(courierOffered(speeds.goTruck, night)).toBe(false);
    expect(courierOffered(speeds.deliverers, night)).toBe(true);
    expect(courierOffered(speeds.easyWay, night)).toBe(true);
    expect(courierOffered(speeds.post, night)).toBe(true);
  });
});
