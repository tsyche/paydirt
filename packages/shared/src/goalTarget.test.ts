import { describe, expect, it } from "vitest";
import { goalTargetLabel, goalTargetToGrit } from "./goalTarget";

describe("goalTargetToGrit", () => {
  it("passes Grit through as whole Grit, rounding up", () => {
    expect(goalTargetToGrit(40, "grit", 0)).toBe(40);
    expect(goalTargetToGrit(40.2, "grit", 0)).toBe(41);
  });
  it("converts dollars at the kid's rate and never undershoots", () => {
    expect(goalTargetToGrit(20, "dollars", 88)).toBe(1760);
    expect(goalTargetToGrit(12.5, "dollars", 3)).toBe(38); // 37.5 → 38
  });
  it("rejects bad input and dollars without a rate", () => {
    expect(goalTargetToGrit(10, "dollars", 0)).toBeNaN();
    expect(goalTargetToGrit(1.234, "dollars", 88)).toBeNaN();
    expect(goalTargetToGrit(0, "grit", 0)).toBeNaN();
    expect(goalTargetToGrit(-5, "dollars", 88)).toBeNaN();
  });
});

describe("goalTargetLabel", () => {
  it("shows a current-rate estimate for a Grit-only goal", () => {
    expect(goalTargetLabel(5000, "", "Grit", 88)).toBe("5000 Grit · about $56.82 at the current rate");
    expect(goalTargetLabel(5000, undefined, "Grit", 100)).toBe("5000 Grit · about $50.00 at the current rate");
  });

  it("preserves a locked dollar target and reports unavailable without a rate", () => {
    expect(goalTargetLabel(1000, "10.00", "Grit", 100)).toBe("1000 Grit · $10.00");
    expect(goalTargetLabel(5000, "", "Grit", 0)).toBe("5000 Grit · Dollar target unavailable");
  });
});
