import { describe, expect, it } from "vitest";
import { assignState } from "./assignState";

const kid = new Set(["kid"]);

describe("assignState", () => {
  it.each([
    ["nothing", {}, "none", false],
    ["a first pick", { picked: kid }, "none", true],
    ["a standing assignment", { standing: kid }, "standing", true],
    ["a pick on a standing kid", { standing: kid, picked: kid }, "adding", true],
    ["a standing kid at the limit", { standing: kid, atLimit: kid }, "at-limit", true],
    ["a finished one-off at the limit", { atLimit: kid }, "at-limit", false],
    ["a pick on an at-limit kid", { atLimit: kid, picked: kid }, "adding", true],
    ["an open occurrence, whatever else is true", { open: kid, standing: kid, atLimit: kid, picked: kid }, "open", true],
  ])("reads %s", (_name, from, state, ticked) => {
    expect(assignState("kid", from)).toEqual({ state, ticked });
  });

  it("ignores other kids and accepts the kidsAtLimit map", () => {
    expect(assignState("kid", { open: new Set(["other"]), atLimit: new Map([["kid", 1]]) }).state).toBe("at-limit");
  });
});
