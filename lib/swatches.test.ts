import { describe, expect, it } from "vitest";
import { shadeCode, swatchFor } from "./swatches";

describe("shadeCode", () => {
  it("preserves compound ombre shades",()=>expect(shadeCode("ARIEL_DEEP_WAVE_T18_56C")).toBe("T18/56C"));
  it("takes the part after the last underscore", () => {
    expect(shadeCode("MANASI_HAIR_1B")).toBe("1B");
    expect(shadeCode("MANASI_HAIR_T10/14")).toBe("T10/14");
  });
  it("skips a trailing length suffix", () => {
    expect(shadeCode("MANASI_HAIR_1B_SHORT")).toBe("1B");
  });
  it("has no code for a SKU without an underscore", () => {
    expect(shadeCode("DURAG")).toBeNull();
    expect(shadeCode(undefined)).toBeNull();
  });
});

describe("swatchFor", () => {
  it("knows shades in both languages and leaves unknown ones alone", () => {
    expect(swatchFor("შავი")).toBe(swatchFor("Black"));
    expect(swatchFor("ფერი T18/56C")).toBeNull();
  });
});

describe("satinSwatch", () => {
  it("covers every shade the satin products carry, in both languages", async () => {
    const { satinSwatch, isSatinType } = await import("./swatches");
    const names = [
      "შავი", "წითელი", "მუქი წითელი / ბორდოსფერი", "მუქი ლურჯი", "ელექტრიკი ლურჯი", "ყავისფერი",
      "ვარდისფერი", "თეთრი", "ნაცრისფერი", "მწვანე", "იასამნისფერი", "ოქროსფერი",
      "Natural Black", "Red", "Dark Red / Burgundy", "Dark Blue", "Electric Blue", "Brown", "Pink",
      "White", "Grey", "Green", "Purple", "Gold",
    ];
    for (const n of names) expect(satinSwatch(n), n).toContain("linear-gradient");
    expect(satinSwatch("Rainbow")).toBeNull();
    expect(satinSwatch("Dark Blue")).not.toBe(satinSwatch("Electric Blue"));
    expect(isSatinType("durags")).toBe(true);
    expect(isSatinType("hair-extensions")).toBe(false);
  });
});
