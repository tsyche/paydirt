// Match the thresholds in packages/shared/src/badges.ts.
const milestones = {
  balance: [[100, "century"], [500, "half_k"]],
  approved: [[1, "first_chore"], [10, "ten_chores"], [50, "fifty_chores"]],
  goals: [[1, "first_goal"], [3, "three_goals"]],
  streak: [[3, "streak_3"], [7, "streak_7"], [14, "streak_14"], [30, "streak_30"]],
};

function recordEarned(app, child, stat, value, reward = 0, currency = "") {
  const eligible = milestones[stat].filter(([threshold]) => value >= threshold);
  if (eligible.length === 0) return;
  app.runInTransaction((tx) => {
    const existing = tx.findRecordsByFilter("earned_badges", "child = {:child}", "", 0, 0, { child });
    const earned = new Set(existing.map((row) => row.getString("badge")));
    const collection = tx.findCollectionByNameOrId("earned_badges");
    for (const [threshold, badge] of eligible) {
      if (earned.has(badge)) continue;
      const row = new Record(collection);
      row.set("child", child);
      row.set("badge", badge);
      row.set("earned_at", new Date().toISOString());
      if (threshold === value && reward > 0) {
        row.set("reward", reward);
        row.set("currency", currency);
      }
      tx.save(row);
    }
  });
}

module.exports = { recordEarned };
