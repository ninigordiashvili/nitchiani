import { describe, expect, it } from "vitest";
import { shadeCode, swatchFor } from "./swatches";

describe("shadeCode", () => {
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
