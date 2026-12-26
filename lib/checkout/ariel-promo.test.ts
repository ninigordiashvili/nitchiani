import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { computeTotalsWithEchoDesk, type TotalsLine } from "./totals";
import { checkPromoAction } from "@/app/actions/promo";
import { lookupProduct } from "@/lib/echodesk/client";
import { validatePromo } from "@/lib/echodesk/promo";

vi.mock("@/lib/echodesk/client", () => ({ isEchoDeskConfigured: true, lookupProduct: vi.fn() }));
vi.mock("@/lib/echodesk/promo", async (importOriginal) => ({ ...await importOriginal<object>(), validatePromo: vi.fn() }));
const secret = "TEST_PRIVATE_BACKEND_CODE";
const product = { id: 33, slug: "ariel_deep_wave", name: {en: "Ariel"}, sku: "ARIEL_DEEP_WAVE", price: "72.00", variants: [
  { id: 40, sku: "ARIEL_DEEP_WAVE_1B", quantity: 2, is_active: true },
  { id: 41, sku: "ARIEL_DEEP_WAVE_#6", quantity: 2, is_active: true },
  { id: 42, sku: "ARIEL_DEEP_WAVE_#8", quantity: 2, is_active: true },
  { id: 131, sku: "ARIEL_DEEP_WAVE_4#", quantity: 2, is_active: true },
] };
const line = (variant = 40, parent = 33, quantity = 1): TotalsLine => ({
  variantId: `gid://echodesk/Variant/${variant}?product=${parent}`,
  productHandle: "ariel_deep_wave", unitPrice: { amount: "72.00" }, quantity,
});
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("ARIEL_GROUP_ECHODESK_CODE", secret);
  vi.mocked(lookupProduct).mockImplementation(async (id) => id === 33 ? product : "missing");
  vi.mocked(validatePromo).mockResolvedValue({ valid: true, discountAmount: 8 });
});
afterEach(() => vi.unstubAllEnvs());

describe("Ariel group code checks", () => {
  for (const id of [40, 41, 42]) it(`prices eligible variant ${id} at 64 GEL`, async () => {
    const out = await computeTotalsWithEchoDesk([line(id)], "ariel64");
    expect(out).toMatchObject({ ok: true, totals: { subtotal: 72, discount: 8, total: 64, coupon: { code: "ARIEL64" }, echoDeskCouponCode: secret } });
    expect(validatePromo).toHaveBeenCalledWith(secret, 72);
    expect(await checkPromoAction("ARIEL64", 72, [line(id)])).toEqual({ status: "valid", code: "ARIEL64", discount: 8 });
  });
  for (const bad of [line(131), line(40, 99), {...line(),variantId:"gid://echodesk/Product/33"}]) it("rejects ineligible variants even when product handle is spoofed", async () => {
    expect(await computeTotalsWithEchoDesk([bad], "ARIEL64")).toEqual({ok:false,error:"promoArielOnly"});
    expect(await checkPromoAction("ARIEL64", 72, [bad])).toEqual({status:"invalid",reason:"arielOnly"});
    expect(validatePromo).not.toHaveBeenCalled();
  });
  it("never accepts the private merchant code directly", async () => {
    expect(await checkPromoAction(secret,72,[line()])).toEqual({status:"invalid",reason:"notFound"});
    expect(await computeTotalsWithEchoDesk([line()],secret)).toEqual({ok:false,error:"promoInvalid"});
  });
  it("fails closed when not configured, the backend returns the wrong discount, or current price changed", async () => {
    vi.stubEnv("ARIEL_GROUP_ECHODESK_CODE", "");
    expect(await computeTotalsWithEchoDesk([line()],"ARIEL64")).toEqual({ok:false,error:"promoUnavailable"});
    vi.stubEnv("ARIEL_GROUP_ECHODESK_CODE", secret);
    vi.mocked(validatePromo).mockResolvedValue({valid:true,discountAmount:15});
    expect(await computeTotalsWithEchoDesk([line()],"ARIEL64")).toEqual({ok:false,error:"promoUnavailable"});
    vi.mocked(lookupProduct).mockResolvedValue({...product,price:"74.00"});
    expect(await computeTotalsWithEchoDesk([line()],"ARIEL64")).toEqual({ok:false,error:"promoArielOnly"});
  });
  it("saves 8 GEL once per order; other items are not independently discounted", async () => {
    expect(await computeTotalsWithEchoDesk([line(),line(131)],"ARIEL64")).toMatchObject({ok:true,totals:{subtotal:144,discount:8,total:136}});
    expect(await computeTotalsWithEchoDesk([line(41,33,2)],"ARIEL64")).toMatchObject({ok:true,totals:{subtotal:144,discount:8,total:136}});
  });
  it("leaves an existing unrestricted code unchanged", async () => {
    expect(await computeTotalsWithEchoDesk([line(131)],"INASI")).toMatchObject({ok:true,totals:{discount:8,coupon:{code:"INASI"}}});
    expect(validatePromo).toHaveBeenCalledWith("INASI",72);
  });
});
