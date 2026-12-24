import { describe, expect, it } from "vitest";
import { nameInScript } from "./person-name";

describe("nameInScript", () => {
  it("writes a Latin name in Georgian on the Georgian site", () => {
    expect(nameInScript("Nini", "ka")).toBe("ნინი");
  });
  it("writes a Georgian name in Latin on the English site", () => {
    expect(nameInScript("ნინი", "en")).toBe("Nini");
  });
  it("leaves a name already in the right script alone", () => {
    expect(nameInScript("ნინი", "ka")).toBe("ნინი");
    expect(nameInScript("Nini", "en")).toBe("Nini");
  });
});
