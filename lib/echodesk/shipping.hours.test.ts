import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// A trimmed copy of a real quote: the backend's own default is Georgian Post, and the
// cheapest-first list holds the instant couriers alongside the day-based ones.
const QUOTE = {
  provider_id: 16,
  provider_name: "Georgian Post",
  provider_fee_id: "57",
  price: 8.01,
  options: [
    { provider_id: 16, provider_name: "Georgian Post", provider_fee_id: "57", display_name: "4 working days delivery", price: 8.01 },
    { provider_id: 4, provider_name: "Easy Way", provider_fee_id: "29", display_name: "2 working days delivery", price: 8.71 },
    { provider_id: 5, provider_name: "Deliverers", provider_fee_id: "29", display_name: "Deliver tomorrow 🚚", price: 8.76 },
    { provider_id: 22, provider_name: "Go Delivery", provider_fee_id: "Bike", display_name: "45-60 min. 🛵", price: 13.52 },
    { provider_id: 6, provider_name: "Glovo", provider_fee_id: "ASAP", display_name: "45-60 min delivery ⚡", price: 17.14 },
  ],
};

const INPUT = { items: [{ productId: 1, quantity: 1 }], street: "Rustaveli 10", city: "Tbilisi", lat: 41.69, lng: 44.8 };

async function quoteAt(iso: string, body: unknown = QUOTE) {
  vi.setSystemTime(new Date(iso));
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })));
  vi.stubEnv("NEXT_PUBLIC_ECHODESK_API_URL", "https://example.test");
  vi.resetModules();
  const { quoteGuestShipping } = await import("./shipping");
  return quoteGuestShipping(INPUT);
}

describe("quoteGuestShipping and working hours", () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ["Date"] }));
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("keeps every courier during working hours", async () => {
    const q = await quoteAt("2026-12-07T08:00:00Z"); // 12:00 Tbilisi
    expect(q?.couriers?.map((c) => c.name)).toEqual(["Georgian Post", "Easy Way", "Deliverers", "Go Delivery", "Glovo"]);
  });

  it("leaves out the instant couriers overnight and leads with the cheapest that is left", async () => {
    const q = await quoteAt("2026-12-07T21:00:00Z"); // 01:00 Tbilisi
    expect(q?.couriers?.map((c) => c.name)).toEqual(["Georgian Post", "Easy Way", "Deliverers"]);
    expect(q?.price).toBe(8.01);
    expect(q?.courierId).toBe(16);
  });

  it("does not default to a courier that was cut", async () => {
    const instantDefault = { ...QUOTE, provider_id: 22, provider_name: "Go Delivery", provider_fee_id: "Bike", price: 13.52 };
    const q = await quoteAt("2026-12-07T21:00:00Z", instantDefault);
    expect(q?.courierId).toBe(16);
    expect(q?.label).toBe("Georgian Post");
    expect(q?.price).toBe(8.01);
  });

  it("returns no quote when only instant couriers remain overnight", async () => {
    const onlyInstant = { ...QUOTE, options: QUOTE.options.slice(3) };
    expect(await quoteAt("2026-12-07T21:00:00Z", onlyInstant)).toBeNull();
  });
});
