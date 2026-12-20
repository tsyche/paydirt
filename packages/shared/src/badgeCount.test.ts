import { expect, it } from "vitest";
import { computeBadges, countEarnedBadges } from "./badges";

const stats = { approvedCount: 10, streakDays: 0, goalsAchieved: 0, balance: 0 };

it("counts earned catalog badges plus one Great work badge when kudos exist", () => {
  const badges = computeBadges(stats);
  expect(countEarnedBadges(badges, 0)).toBe(2);
  expect(countEarnedBadges(badges, 5)).toBe(3);
});

it("counts badges earned from stored rows even when current stats no longer qualify", () => {
  const badges = computeBadges({ ...stats, approvedCount: 0 }, [{ badge: "race_winner_3", earned_at: "2026-01-01", reward: 0, currency: "Grit" }]);
  expect(countEarnedBadges(badges, 0)).toBe(1);
});
