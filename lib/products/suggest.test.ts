import { describe, expect, it } from "vitest";
import { suggestQuery } from "./suggest";

const p = (title: string, searchText = "") => ({ title, searchText, variants: [] }) as never;
const catalogue = [p("ატლასის ბონეტი — ყავისფერი", "satin bonnet ბონეტ"), p("ღრმა ტალღოვანი თმა", "deep wave braiding hair")];

describe("suggestQuery", () => {
  it("fixes a one-letter slip", () => {
    expect(suggestQuery(catalogue, "ბონეთი")).toBe("ბონეტი");
    expect(suggestQuery(catalogue, "bonet")).toBe("bonnet");
  });
  it("fixes the word that is wrong and keeps the rest", () => {
    expect(suggestQuery(catalogue, "ატლასის ყავისფრი")).toBe("ატლასის ყავისფერი");
  });
  it("treats two swapped letters as one slip", () => {
    expect(suggestQuery(catalogue, "ბონეთი")).toBe("ბონეტი");
    expect(suggestQuery(catalogue, "ტალღოვნაი")).toBe("ტალღოვანი");
  });
  it("reads Latin letters typed on the wrong keyboard layout", () => {
    // "ბონეტები" typed with the keyboard still on English: b-o-n-e-t-e-b-i.
    expect(suggestQuery(catalogue, "bonetebi")).toBe("ბონეტები");
  });
  it("offers nothing when the query is already fine or too far off", () => {
    expect(suggestQuery(catalogue, "ბონეტი")).toBeNull();
    expect(suggestQuery(catalogue, "xylophone")).toBeNull();
  });
});
