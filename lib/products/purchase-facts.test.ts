import { describe, expect, it } from "vitest";
import { purchaseFacts } from "./purchase-facts";

describe("purchase facts", () => {
  const product = { attributes: [
    { key: "weight", name: "Weight", unit: "g", values: ["300 g", "200 g"] },
    { key: "length", name: "Length", unit: "cm", values: ["61 cm", "41 cm"] },
    { key: "texture", name: "Texture", values: ["Deep Wave"] },
    { key: "color", name: "Color", values: ["Brown"] },
  ] };
  it("uses selected length and weight with units and does not make up pack quantity", () => {
    expect(purchaseFacts(product, { selectedOptions: [{ name: "Length", value: "41" }, { name: "Weight", value: "200 g" }] })).toEqual([
      { key: "length", label: "Length", value: "41 cm" },
      { key: "weight", label: "Weight", value: "200 g" },
      { key: "texture", label: "Texture", value: "Deep Wave" },
    ]);
  });
  it("shows only known facts, including explicit package count", () => {
    expect(purchaseFacts({ attributes: [{ key: "pack_count", name: "Pieces per pack", values: ["3"] }] })).toEqual([{ key: "pack-count", label: "Pieces per pack", value: "3" }]);
    expect(purchaseFacts({})).toEqual([]);
  });
});
