import { describe, it, expect } from "vitest";
import { computeBadges, earnedBadges, shouldCelebrate, streakBadgeUnlocks } from "./badges";

const EMPTY = { approvedCount: 0, streakDays: 0, goalsAchieved: 0, balance: 0 };

describe("computeBadges", () => {
  it("marks nothing earned on an empty profile", () => {
    const badges = computeBadges(EMPTY);
    expect(badges.length).toBeGreaterThanOrEqual(10);
    for (const b of badges) {
      expect(b.earned).toBe(false);
      if (b.progress !== null) expect(b.progress).toMatch(/^0\/\d+$/);
    }
  });

  it("uses the server record for a race badge and shows its payout", () => {
    const locked = computeBadges(EMPTY).find((badge) => badge.id === "race_winner_10");
    expect(locked).toMatchObject({ earned: false, progress: null, bonus: { grit: 100 } });
    const badge = computeBadges(EMPTY, [{ badge: "race_winner_10", earned_at: "2026-12-19", reward: 100, currency: "Grit" }])
      .find((row) => row.id === "race_winner_10");
    expect(badge).toMatchObject({ earned: true, reward: "100 Grit" });
  });

  it("earns first chore at 1 approved and shows remaining progress", () => {
    const badges = computeBadges({ ...EMPTY, approvedCount: 1 });
    const first = badges.find((b) => b.id === "first_chore")!;
    expect(first.earned).toBe(true);
    expect(first.progress).toBeNull();
    const ten = badges.find((b) => b.id === "ten_chores")!;
    expect(ten.earned).toBe(false);
    expect(ten.progress).toBe("1/10");
  });

  it("earns milestone tiers independently", () => {
    const stats = { approvedCount: 12, streakDays: 7, goalsAchieved: 1, balance: 150 };
    const badges = computeBadges(stats);
    expect(badges.find((b) => b.id === "first_chore")!.earned).toBe(true);
    expect(badges.find((b) => b.id === "ten_chores")!.earned).toBe(true);
    expect(badges.find((b) => b.id === "fifty_chores")!.earned).toBe(false);
    expect(badges.find((b) => b.id === "streak_3")!.earned).toBe(true);
    expect(badges.find((b) => b.id === "streak_7")!.earned).toBe(true);
    expect(badges.find((b) => b.id === "streak_30")!.earned).toBe(false);
    expect(badges.find((b) => b.id === "first_goal")!.earned).toBe(true);
    expect(badges.find((b) => b.id === "century")!.earned).toBe(true);
    expect(badges.find((b) => b.id === "half_k")!.earned).toBe(false);
    expect(badges.find((b) => b.id === "half_k")!.progress).toBe("150/500");
  });

  it("keeps a recorded streak badge and its reward after the streak breaks", () => {
    const earnedAt = "2026-12-11 12:00:00.000Z";
    const badges = computeBadges(EMPTY, [{ badge: "streak_3", earned_at: earnedAt, reward: 5, currency: "Grit" }]);
    expect(badges.find((badge) => badge.id === "streak_3")).toMatchObject({
      earned: true, progress: null, earnedAt, reward: "5 Grit",
    });
    expect(badges.find((badge) => badge.id === "streak_7")?.earned).toBe(false);
  });

  it("earnedBadges filters to wins only", () => {
    const earned = earnedBadges({ approvedCount: 3, streakDays: 3, goalsAchieved: 0, balance: 0 });
    expect(earned.map((b) => b.id).sort()).toEqual(["first_chore", "streak_3"]);
    expect(earned.every((b) => b.earned)).toBe(true);
  });
});

describe("shouldCelebrate", () => {
  it("fires on an increase", () => {
    expect(shouldCelebrate(10, 15, false)).toBe(true);
  });

  it("stays quiet on decrease, no change, or first load", () => {
    expect(shouldCelebrate(15, 10, false)).toBe(false);
    expect(shouldCelebrate(15, 15, false)).toBe(false);
    expect(shouldCelebrate(null, 5, false)).toBe(false);
  });

  it("respects the calm-mode dial", () => {
    expect(shouldCelebrate(10, 15, true)).toBe(false);
  });
});

it("counts each streak once per tier and shows the milestone date and reward", () => {
  const rows = [
    { id: "a", child: "kid", first_day: "2026-12-29", last_day: "2027-01-04", days: 7, milestones: { 3: { amount: 5, currency: "Grit" } } },
    { id: "b", child: "kid", first_day: "2026-12-20", last_day: "2026-12-22", days: 3 },
    { id: "c", child: "kid", first_day: "2026-12-16", last_day: "2026-12-17", days: 2 },
  ];
  expect(streakBadgeUnlocks(rows, 3)).toEqual([
    { id: "a", day: "2026-12-31", reward: { amount: 5, currency: "Grit" } },
    { id: "b", day: "2026-12-22", reward: undefined },
  ]);
  expect(streakBadgeUnlocks(rows, 7).map((row) => row.day)).toEqual(["2027-01-04"]);
});
