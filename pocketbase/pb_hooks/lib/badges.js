// Match the thresholds and catalog rewards in packages/shared/src/badges.ts.
const milestones = {
  balance: [[100, "century"], [500, "half_k"]],
  approved: [[1, "first_chore"], [10, "ten_chores"], [50, "fifty_chores"], [100, "hundred_chores"], [250, "250_chores"], [500, "500_chores"], [1000, "1000_chores"]],
  goals: [[1, "first_goal"], [3, "three_goals"], [5, "five_goals"], [10, "ten_goals"]],
  explorer: [[5, "chore_explorer"]],
  race: [[3, "race_winner_3"], [10, "race_winner_10"]],
  photo: [[10, "photo_proven_10"], [50, "photo_proven_50"]],
  kudos: [[3, "kudos_collector_3"], [10, "kudos_collector_10"]],
  reliable: [[10, "reliable_finisher"]],
  comeback: [[3, "comeback_kid_3"], [10, "comeback_kid_10"]],
  inventor: [[3, "chore_inventor_3"], [10, "chore_inventor_10"]],
  early: [[5, "early_bird"]],
  spend: [[5, "first_spend_5"], [10, "first_spend_10"]],
  daily: [[3, "daily_doer_3"], [7, "daily_doer_7"], [14, "daily_doer_14"], [30, "daily_doer_30"]],
  rising: [[3, "rising_chore_streak_3"], [7, "rising_chore_streak_7"], [14, "rising_chore_streak_14"], [30, "rising_chore_streak_30"]],
  weekend: [[4, "weekend_warrior"]],
  allClear: [[1, "all_clear"]],
  streak: [[3, "streak_3"], [7, "streak_7"], [14, "streak_14"], [30, "streak_30"]],
};
const gritRewards = { first_chore: 5, ten_chores: 10, fifty_chores: 25, first_goal: 10, three_goals: 25 };
const newGritRewards = {
  hundred_chores: 50, "250_chores": 100, "500_chores": 200, "1000_chores": 400,
  five_goals: 50, ten_goals: 100, race_winner_3: 50, race_winner_10: 100,
  reliable_finisher: 50, comeback_kid_3: 25, comeback_kid_10: 75,
  chore_inventor_3: 25, chore_inventor_10: 100, early_bird: 25,
  rising_chore_streak_3: 50, rising_chore_streak_7: 250, rising_chore_streak_14: 1000, rising_chore_streak_30: 2500,
  weekend_warrior: 50, all_clear: 1000,
  first_spend_5: 25, first_spend_10: 50,
  photo_proven_10: 25, photo_proven_50: 50, kudos_collector_10: 100,
};
const timeRewards = {
  century: 30, half_k: 30, chore_inventor_10: 60, early_bird: 30,
  daily_doer_3: 15, daily_doer_7: 30, daily_doer_14: 60, daily_doer_30: 120,
  weekend_warrior: 60, all_clear: 120,
};

function payoutSpec(badge) {
  if (Object.hasOwn(newGritRewards, badge) && Object.hasOwn(timeRewards, badge)) {
    return { unit: "both", amount: newGritRewards[badge], minutes: timeRewards[badge] };
  }
  if (Object.hasOwn(newGritRewards, badge)) return { unit: "grit", amount: newGritRewards[badge] };
  if (Object.hasOwn(gritRewards, badge)) return { unit: "grit", amount: gritRewards[badge] };
  if (Object.hasOwn(timeRewards, badge)) return { unit: "minutes", amount: timeRewards[badge] };
  return null;
}

function postReward(tx, row, backfill = false) {
  const badge = row.getString("badge");
  const spec = payoutSpec(badge);
  const child = row.getString("child");
  const reason = "Badge reward: " + badge;
  let credit;
  if (spec.unit === "minutes" || spec.unit === "both") {
    const bank = require(__hooks + "/lib/timeBank.js");
    const minutes = spec.minutes ?? spec.amount;
    const credited = Math.min(minutes, bank.creditRoom(tx, child));
    credit = bank.entry(tx, child, "badge", credited, `badge:${child}:${badge}`, "", "", minutes - credited, reason);
    row.set("reward_minutes", credited);
  }
  if (spec.unit !== "minutes") {
    const kid = tx.findRecordById("users", child);
    const household = tx.findRecordById("households", kid.getString("household"));
    credit = new Record(tx.findCollectionByNameOrId("currency_transactions"));
    credit.set("user", child);
    credit.set("amount", spec.amount);
    credit.set("type", "manual_adjustment");
    credit.set("reason", reason);
    credit.set("badge_key", badge);
    credit.set("badge_backfill", backfill);
    tx.save(credit);
    row.set("reward", credit.getFloat("amount"));
    row.set("currency", household.getString("currency_name") || "Grit");
  }
  tx.save(row);
  return credit;
}

function recordEarned(app, child, stat, value, reward = 0, currency = "", earnedAt = new Date().toISOString(), onlyBadge = "") {
  const eligible = milestones[stat].filter(([threshold, badge]) => value >= threshold && (!onlyBadge || onlyBadge === badge));
  if (eligible.length === 0) return;
  app.runInTransaction((tx) => {
    const existing = tx.findRecordsByFilter("earned_badges", "child = {:child}", "", 0, 0, { child });
    const earned = new Set(existing.map((row) => row.getString("badge")));
    const collection = tx.findCollectionByNameOrId("earned_badges");
    for (const [threshold, badge] of eligible) {
      // Historical tiers require a reviewed repair. Live events pay only on crossing.
      const reviewHistorical = Object.hasOwn(newGritRewards, badge) || stat === "explorer" || stat === "kudos";
      if (earned.has(badge) || (reviewHistorical && threshold !== value)) continue;
      const row = new Record(collection);
      row.set("child", child);
      row.set("badge", badge);
      row.set("earned_at", earnedAt);
      if (threshold === value && reward > 0) {
        row.set("reward", reward);
        row.set("currency", currency);
      }
      tx.save(row);
      if (payoutSpec(badge)) postReward(tx, row);
    }
  });
}

const calendarStats = ["daily", "rising", "weekend", "allClear"];
const expansionBadges = [...new Set([...Object.keys(newGritRewards), "chore_explorer", "kudos_collector_3",
  ...calendarStats.flatMap((stat) => milestones[stat].map(([, badge]) => badge))])];

function recordCalendarUnlocks(db, child, approvals, current) {
  const dates = require(__hooks + "/lib/calendarBadges.js").unlocks(db, child, approvals);
  for (const stat of calendarStats) {
    for (const [threshold, badge] of milestones[stat]) {
      if (dates.get(badge)?.id === current.id) {
        recordEarned(db, child, stat, threshold, 0, "", current.getString("approved_at") || undefined, badge);
      }
    }
  }
}

module.exports = { milestones, expansionBadges, recordCalendarUnlocks, recordEarned, payoutSpec, postReward };
