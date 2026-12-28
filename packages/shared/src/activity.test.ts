import { afterEach, describe, expect, it } from "vitest";
import { activityQueryRange, activityRange, bucketByDay, streakPeak, summarizeMonthActivity } from "./activity";
import { setHouseholdTimeZone } from "./dates";

const a = (d?: string) => ({ approved_at: d });

describe("streakPeak", () => {
  it("returns 0 with no approved dates", () => {
    expect(streakPeak([])).toBe(0);
    expect(streakPeak([a(undefined), a("")])).toBe(0);
  });
  it("finds the longest consecutive run, ignoring duplicates and order", () => {
    const list = [a("2026-10-05 08:00:00"), a("2026-10-03 09:00:00"), a("2026-10-04 10:00:00"), a("2026-10-04 11:00:00"), a("2026-10-09 07:00:00"), a("2026-10-10 07:00:00")];
    expect(streakPeak(list)).toBe(3);
  });
  it("counts a gap day as a break", () => {
    expect(streakPeak([a("2026-10-01"), a("2026-10-03")])).toBe(1);
  });
});

describe("summarizeMonthActivity", () => {
  it("splits earned and spent and counts chores", () => {
    const r = summarizeMonthActivity([{ amount: 10 }, { amount: -4 }, { amount: 5 }, { amount: -1 }], [a("2026-10-01"), a("2026-10-02")]);
    expect(r).toEqual({ chores: 2, earned: 15, spent: 5, peak: 2 });
  });
  it("is all zeros for an empty month", () => {
    expect(summarizeMonthActivity([], [])).toEqual({ chores: 0, earned: 0, spent: 0, peak: 0 });
  });
});

describe("activity calendar", () => {
  afterEach(() => setHouseholdTimeZone());

  it("uses household days through DST and bounds the month and 52-week windows", () => {
    setHouseholdTimeZone("America/Los_Angeles");
    const now = new Date("2026-11-03T07:30:00Z");
    const month = activityRange(true, now);
    expect(month).toEqual({ start: "2026-11-01", end: "2026-11-03" });
    const days = bucketByDay([
      { id: "first", child: "one", approved_at: "2026-11-02 07:59:59.000Z" },
      { id: "second", child: "two", approved_at: "2026-11-02 08:00:00.000Z" },
      { id: "outside", child: "one", approved_at: "2026-11-03 08:00:00.000Z" },
    ], [], month);
    expect(days.map(({ date, chores }) => [date, chores])).toEqual([["2026-11-01", 1], ["2026-11-02", 1]]);
    expect(bucketByDay([], [], activityRange(false, now))).toHaveLength(364);
  });

  it("fills empty days and sets levels by count while showing only posted assignment Grit", () => {
    const range = { start: "2026-12-20", end: "2026-12-25" };
    const assignments = [1, 2, 3, 5].flatMap((count, day) =>
      Array.from({ length: count }, (_, index) => ({
        id: `${day}-${index}`, child: "kid", approved_at: `2026-12-${day + 21} 18:00:00.000Z`,
      })),
    );
    const days = bucketByDay(assignments, [
      { related_assignment: "0-0", user: "kid", amount: 100 },
      { related_assignment: "0-0", user: "kid", amount: -100 },
      { related_assignment: "0-0", user: "kid", amount: 42.25 },
      { related_assignment: "0-0", user: "sibling", amount: 900 },
      { user: "kid", amount: 5 },
    ], range);
    expect(days.map(({ chores, intensity, grit }) => [chores, intensity, grit])).toEqual([
      [0, 0, 0], [1, 1, 42.25], [2, 2, 0], [3, 3, 0], [5, 4, 0],
    ]);
  });

  it("queries a day whose local midnight was skipped and buckets only that day", () => {
    setHouseholdTimeZone("America/Santiago");
    const range = { start: "2026-09-06", end: "2026-09-07" };
    expect(activityQueryRange(range)).toEqual({
      start: new Date("2026-09-05T00:00:00Z"), end: new Date("2026-09-08T00:00:00Z"),
    });
    const day = bucketByDay([
      { id: "before", child: "kid", approved_at: "2026-09-06 03:59:59.000Z" },
      { id: "after", child: "kid", approved_at: "2026-09-06 04:00:00.000Z" },
    ], [], range);
    expect(day).toEqual([{ date: "2026-09-06", chores: 1, intensity: 1, grit: 0 }]);
  });
});
