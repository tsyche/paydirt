import type { StreakHistoryEntry } from "./types";

// Badge shelf — the playful layer over the ledger. Pure computation so both
// apps (and tests) agree on what a kid has earned. Numbers come from history,
// streaks, goals, and balance; nothing here mutates state.

export interface BadgeStats {
  /** Approved chores (all-time count from history). */
  approvedCount: number;
  /** Consecutive earn-days. */
  streakDays: number;
  /** Savings goals achieved. */
  goalsAchieved: number;
  /** Current parentBucks balance. */
  balance: number;
}

export interface EarnedBadge {
  badge: string;
  earned_at: string;
  reward: number;
  currency: string;
  reward_minutes?: number;
}

export interface Badge {
  id: string;
  icon: string;
  label: string;
  tileLabel?: string;
  tierCount?: number;
  earned: boolean;
  description: string;
  earnedAt?: string;
  streakDays?: number;
  reward?: string;
  bonus?: { grit?: number; minutes?: number };
  /** Progress toward the next tier, e.g. "3/10" — null when earned or no cap. */
  progress: string | null;
}

interface BadgeDef {
  id: string;
  icon: string;
  label: string;
  tileLabel?: string;
  /** Earned when the tracked value reaches this. */
  threshold: number;
  stat?: keyof BadgeStats;
  description?: string;
}

const DEFS: BadgeDef[] = [
  { id: "first_chore", icon: "🌟", label: "First chore", threshold: 1, stat: "approvedCount" },
  { id: "ten_chores", icon: "💪", label: "10 chores", tileLabel: "Chores", threshold: 10, stat: "approvedCount" },
  { id: "fifty_chores", icon: "🏆", label: "50 chores", tileLabel: "Chores", threshold: 50, stat: "approvedCount" },
  { id: "hundred_chores", icon: "🏅", label: "100 chores", tileLabel: "Chores", threshold: 100, stat: "approvedCount" },
  { id: "250_chores", icon: "🏅", label: "250 chores", tileLabel: "Chores", threshold: 250, stat: "approvedCount" },
  { id: "500_chores", icon: "🏅", label: "500 chores", tileLabel: "Chores", threshold: 500, stat: "approvedCount" },
  { id: "1000_chores", icon: "🏅", label: "1,000 chores", tileLabel: "Chores", threshold: 1000, stat: "approvedCount" },
  { id: "streak_3", icon: "🔥", label: "3-day streak", threshold: 3, stat: "streakDays" },
  { id: "streak_7", icon: "⚡", label: "7-day streak", threshold: 7, stat: "streakDays" },
  { id: "streak_14", icon: "🌠", label: "14-day streak", threshold: 14, stat: "streakDays" },
  { id: "streak_30", icon: "🚀", label: "30-day streak", threshold: 30, stat: "streakDays" },
  { id: "first_goal", icon: "🎯", label: "First goal", threshold: 1, stat: "goalsAchieved" },
  { id: "three_goals", icon: "🏅", label: "3 goals", threshold: 3, stat: "goalsAchieved" },
  { id: "five_goals", icon: "🏅", label: "5 goals", threshold: 5, stat: "goalsAchieved" },
  { id: "ten_goals", icon: "🏅", label: "10 goals", threshold: 10, stat: "goalsAchieved" },
  { id: "chore_explorer", icon: "🧭", label: "Chore Explorer", threshold: 5, description: "Get 5 distinct chores approved." },
  { id: "race_winner_3", icon: "🥇", label: "Race Winner", tileLabel: "Race Winner", threshold: 3, description: "Win 3 chore races." },
  { id: "race_winner_10", icon: "🥇", label: "Race Winner: 10 wins", tileLabel: "Race Winner", threshold: 10, description: "Win 10 chore races." },
  { id: "photo_proven_10", icon: "📸", label: "Photo Proven", tileLabel: "Photo Proven", threshold: 10, description: "Get 10 chores approved with required photo proof." },
  { id: "photo_proven_50", icon: "📸", label: "Photo Proven: 50 chores", tileLabel: "Photo Proven", threshold: 50, description: "Get 50 chores approved with required photo proof." },
  { id: "kudos_collector_3", icon: "⭐", label: "Kudos Collector", threshold: 3, description: "Receive Kudos on 3 separate days." },
  { id: "kudos_collector_10", icon: "⭐", label: "Kudos Collector: 10 days", threshold: 10, description: "Receive Kudos on 10 separate days." },
  { id: "reliable_finisher", icon: "✅", label: "Reliable Finisher", threshold: 10, description: "Get 10 chores approved in full on the first submission without a conversation." },
  { id: "comeback_kid_3", icon: "🔄", label: "Comeback Kid", tileLabel: "Comeback Kid", threshold: 3, description: "Get 3 returned chores approved after resubmitting." },
  { id: "comeback_kid_10", icon: "🔄", label: "Comeback Kid: 10 chores", tileLabel: "Comeback Kid", threshold: 10, description: "Get 10 returned chores approved after resubmitting." },
  { id: "chore_inventor_3", icon: "💡", label: "Chore Inventor", tileLabel: "Chore Inventor", threshold: 3, description: "Suggest 3 new chores that a parent adds." },
  { id: "chore_inventor_10", icon: "💡", label: "Chore Inventor: 10 ideas", tileLabel: "Chore Inventor", threshold: 10, description: "Suggest 10 new chores that a parent adds." },
  { id: "early_bird", icon: "🐦", label: "Early Bird", threshold: 5, description: "Submit 5 newly added one-time chores within an hour of assignment and get them approved." },
  { id: "first_spend_5", icon: "🛍️", label: "First Spend: 5 purchases", threshold: 5, description: "Have 5 approved purchases delivered." },
  { id: "first_spend_10", icon: "🛍️", label: "First Spend: 10 purchases", threshold: 10, description: "Have 10 approved purchases delivered." },
  { id: "daily_doer_3", icon: "📅", label: "Daily Doer: 3 days", threshold: 3, description: "Submit an approved chore on 3 consecutive days." },
  { id: "daily_doer_7", icon: "📅", label: "Daily Doer: 7 days", threshold: 7, description: "Submit an approved chore on 7 consecutive days." },
  { id: "daily_doer_14", icon: "📅", label: "Daily Doer: 14 days", threshold: 14, description: "Submit an approved chore on 14 consecutive days." },
  { id: "daily_doer_30", icon: "📅", label: "Daily Doer: 30 days", threshold: 30, description: "Submit an approved chore on 30 consecutive days." },
  { id: "rising_chore_streak_3", icon: "📈", label: "Rising Chore Streak: 3 days", threshold: 3, description: "Build a 3-day run. Start with at least one approved chore, then beat the previous day’s count each day." },
  { id: "rising_chore_streak_7", icon: "📈", label: "Rising Chore Streak: 7 days", threshold: 7, description: "Build a 7-day run. Start with at least one approved chore, then beat the previous day’s count each day." },
  { id: "rising_chore_streak_14", icon: "📈", label: "Rising Chore Streak: 14 days", threshold: 14, description: "Build a 14-day run. Start with at least one approved chore, then beat the previous day’s count each day." },
  { id: "rising_chore_streak_30", icon: "📈", label: "Rising Chore Streak: 30 days", threshold: 30, description: "Build a 30-day run. Start with at least one approved chore, then beat the previous day’s count each day." },
  { id: "weekend_warrior", icon: "🛠️", label: "Weekend Warrior", threshold: 4, description: "On both days of 4 weekends, have a chore due and submit a chore that gets approved." },
  { id: "all_clear", icon: "✨", label: "All Clear", threshold: 1, description: "Get every active chore currently due for you approved." },
  { id: "century", icon: "💰", label: "100 in the bank", threshold: 100, stat: "balance" },
  { id: "half_k", icon: "💎", label: "500 in the bank", threshold: 500, stat: "balance" },
];

const BONUSES: Record<string, Badge["bonus"]> = {
  first_chore: { grit: 5 }, ten_chores: { grit: 10 }, fifty_chores: { grit: 25 },
  first_goal: { grit: 10 }, three_goals: { grit: 25 },
  hundred_chores: { grit: 50 }, "250_chores": { grit: 100 }, "500_chores": { grit: 200 }, "1000_chores": { grit: 400 },
  five_goals: { grit: 50 }, ten_goals: { grit: 100 },
  race_winner_3: { grit: 50 }, race_winner_10: { grit: 100 },
  photo_proven_10: { grit: 25 }, photo_proven_50: { grit: 50 }, kudos_collector_10: { grit: 100 },
  reliable_finisher: { grit: 50 }, comeback_kid_3: { grit: 25 }, comeback_kid_10: { grit: 75 },
  chore_inventor_3: { grit: 25 }, chore_inventor_10: { grit: 100, minutes: 60 }, early_bird: { grit: 25, minutes: 30 },
  first_spend_5: { grit: 25 }, first_spend_10: { grit: 50 },
  daily_doer_3: { minutes: 15 }, daily_doer_7: { minutes: 30 },
  daily_doer_14: { minutes: 60 }, daily_doer_30: { minutes: 120 },
  rising_chore_streak_3: { grit: 50 }, rising_chore_streak_7: { grit: 250 },
  rising_chore_streak_14: { grit: 1000 }, rising_chore_streak_30: { grit: 2500 },
  weekend_warrior: { grit: 50, minutes: 60 }, all_clear: { grit: 1000, minutes: 120 },
  century: { minutes: 30 }, half_k: { minutes: 30 },
};

/**
 * Compute the full badge shelf for a kid. Unearned badges carry progress
 * (current/threshold) so the UI can show how close they are; earned ones
 * drop progress to null.
 */
export function computeBadges(stats: BadgeStats, history: EarnedBadge[] = []): Badge[] {
  return DEFS.map((def) => {
    const value = def.stat ? stats[def.stat] : 0;
    const record = history.find((row) => row.badge === def.id);
    const earned = !!record || value >= def.threshold;
    const requirement = def.description ?? (def.stat ? {
      approvedCount: `Get ${def.threshold} ${def.threshold === 1 ? "chore" : "chores"} approved.`,
      streakDays: `Submit a chore on ${def.threshold} consecutive days and have those chores approved.`,
      goalsAchieved: `Qualify ${def.threshold} savings ${def.threshold === 1 ? "goal" : "goals"}. Each needs a target of at least 100 Grit, new chore earnings to cover it, and 14 days.`,
      balance: `Build your balance to ${def.threshold}.`,
    }[def.stat] : "");
    return {
      id: def.id,
      icon: def.icon,
      label: def.label,
      ...(def.tileLabel ? { tileLabel: def.tileLabel, tierCount: def.threshold } : {}),
      earned,
      description: requirement,
      earnedAt: record?.earned_at,
      streakDays: def.stat === "streakDays" ? def.threshold : undefined,
      bonus: BONUSES[def.id],
      reward: record ? [record.reward > 0 && `${record.reward} ${record.currency}`,
        record.reward_minutes && `${record.reward_minutes} saved minutes`].filter(Boolean).join(" + ") || undefined : undefined,
      progress: earned || !def.stat ? null : `${def.stat === "balance" ? Math.floor(value) : value}/${def.threshold}`,
    };
  });
}

/** Earned-badge total shown on every surface: catalog badges plus the one "Great work" kudos badge. */
export function countEarnedBadges(badges: Badge[], kudosCount: number): number {
  return badges.filter((b) => b.earned).length + (kudosCount > 0 ? 1 : 0);
}

/** Badges earned so far (for counters / shelves that only show wins). */
export function earnedBadges(stats: BadgeStats): Badge[] {
  return computeBadges(stats).filter((b) => b.earned);
}

/**
 * Whether a balance change should fire the count-up + celebration. The parent
 * calm-mode dial silences playful extras; a decrease (deduction, spend) never
 * celebrates. Initial load (prev === null) is not a change either.
 */
export function shouldCelebrate(prev: number | null, next: number, calmMode: boolean): boolean {
  if (calmMode) return false;
  if (prev === null) return false;
  return next > prev;
}

/** A streak can reach each threshold once, even as that streak grows. */
export function streakBadgeUnlocks(history: Pick<StreakHistoryEntry, "id" | "first_day" | "days" | "milestones">[], threshold: number) {
  return history.filter((row) => row.days >= threshold).map((row) => {
    const date = new Date(`${row.first_day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + threshold - 1);
    return { id: row.id, day: date.toISOString().slice(0, 10), reward: row.milestones?.[threshold] };
  });
}
