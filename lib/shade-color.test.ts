import { describe, expect, it } from "vitest";
import { shadeColor } from "./shade-color";

describe("shadeColor", () => {
  it("fills a single colour flat", () => {
    expect(shadeColor("შავი")).toBe("#111111");
    expect(shadeColor("მუქი ყავისფერი")).toBe("#3b2314");
    expect(shadeColor("წითური")).toBe(shadeColor("წითელი"));
  });
  it("splits a two-colour name into halves", () => {
    expect(shadeColor("ცისფერი&შავი")).toContain("#6fb8e8 0%, #6fb8e8 50%, #111111 50%");
    expect(shadeColor("ნაცრისფერ-თეთრი")).toContain("#9a9a9a");
  });
  it("makes ombré a gradient, ignoring a trailing shade code", () => {
    expect(shadeColor("ომბრე ქერა · T4/56A")).toBe(shadeColor("ომბრე ქერა"));
    expect(shadeColor("ომბრე ქერა")).toContain("#d9b36b");
    expect(shadeColor("ომბრე (შავ-კარამელისფერი)")).toContain("#c68e4e");
  });
  it("uses the bright version for electric shades", () => {
    expect(shadeColor("ელექტრიკი ლურჯი")).toBe("#1f4fff");
  });
  it("gives an unreadable name a neutral fill, not a wrong guess", () => {
    expect(shadeColor("ფერი LINEN59")).toBe("#d8c9b0");
  });
});
