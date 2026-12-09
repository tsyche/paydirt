import { describe, expect, it } from "vitest";
import { filterChoresByName } from "./choreFilter";

const chores = [
  { id: "1", name: "Take out trash" },
  { id: "2", name: "Do the dishes" },
  { id: "3", name: "Trash the recycling schedule" },
  { id: "4", name: "Tidy your room" },
];

describe("filterChoresByName", () => {
  it("returns everything for a blank or whitespace query", () => {
    expect(filterChoresByName(chores, "")).toEqual(chores);
    expect(filterChoresByName(chores, "   ")).toEqual(chores);
  });

  it("matches case-insensitively anywhere in the name", () => {
    expect(filterChoresByName(chores, "TRASH").map((c) => c.id)).toEqual(["1", "3"]);
    expect(filterChoresByName(chores, "room").map((c) => c.id)).toEqual(["4"]);
    expect(filterChoresByName(chores, "the di").map((c) => c.id)).toEqual(["2"]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterChoresByName(chores, "vacuum")).toEqual([]);
  });

  it("keeps the original order and object identity", () => {
    const out = filterChoresByName(chores, "t");
    expect(out.map((c) => c.id)).toEqual(["1", "2", "3", "4"]);
    expect(out[0]).toBe(chores[0]);
  });
});
