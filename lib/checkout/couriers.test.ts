import { expect, it } from "vitest";
import { courierTime } from "./couriers";

it("keeps delivery times and ranges intact in the courier row", () => {
  expect(courierTime("1-2 working days", "ka")).toBe("1–2 სამუშაო დღე");
  expect(courierTime("45-60 min.", "ka")).toBe("45–60 წუთი");
  expect(courierTime("Deliver tomorrow", "ka")).toBe("ხვალ");
  expect(courierTime("45-60 min.", "en")).toBe("45-60 min.");
});
