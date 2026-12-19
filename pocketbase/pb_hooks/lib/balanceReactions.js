// Balance-driven reactions to a new ledger entry: savings goals, bank-threshold
// prompts, and streak bonuses. NOT auto-loaded (filename isn't *.pb.js);
// currency.pb.js calls runBalanceReactions() right after it updates the cached
// balance. Calling it from there (instead of a separate hook file) is what
// guarantees the balance is current: PocketBase gave no stable order between
// two hook files, and a stale read silently skipped goal/threshold/streak checks.

function runBalanceReactions(app, record) {
  const { notifyUser, notifyParents } = require(`${__hooks}/lib/ntfy.js`);
  const amount = record.getFloat("amount");
  const child = app.findRecordById("users", record.getString("user"));
  if (child.getString("role") !== "child") return;
  const balance = child.getFloat("balance"); // already updated by currency.pb.js
  const prevBalance = balance - amount;
  const household = app.findRecordById("households", child.getString("household"));
  const currency = household.getString("currency_name") || "Grit";

  // ── savings goals: mark achieved + celebrate when the target is crossed ────
  if (amount > 0) {
    const { goalProgressTarget, goalTargetLabel } = require(`${__hooks}/lib/goalTargets.js`);
    const kidRate = child.getFloat("goods_rate");
    const rate = kidRate > 0 ? kidRate : household.getFloat("goods_rate");
    const goals = app
      .findRecordsByFilter("savings_goals", "child = {:c} && achieved = false", "", 0, 0, { c: child.id })
      .filter((g) => goalProgressTarget(g, rate) <= balance);
    for (const goal of goals) {
      // A badge credit can trigger another balance reaction and achieve this goal.
      const g = app.findRecordById("savings_goals", goal.id);
      if (g.getBool("achieved")) continue;
      g.set("achieved", true);
      g.set("achieved_at", new Date().toISOString());
      app.save(g);
      const goalName = g.getString("name") + " (" + goalTargetLabel(g, goalProgressTarget(g, rate), currency, rate) + ")";
      notifyUser(app, child.id, "Goal reached! 🎯", goalName);
      notifyParents(
        app,
        household.id,
        "Savings goal reached",
        child.getString("display_name") + " hit their goal: " + goalName,
      );
    }

    // Auto-save: notify kid of the slice allocated to goals with a percent set.
    const autoGoals = app.findRecordsByFilter(
      "savings_goals",
      "child = {:c} && achieved = false && auto_save_percent > 0",
      "",
      0,
      0,
      { c: child.id },
    );
    for (const g of autoGoals) {
      const pct = g.getFloat("auto_save_percent");
      const slice = Math.round(amount * pct / 100 * 100) / 100;
      if (slice > 0) {
        notifyUser(
          app,
          child.id,
          "Auto-saved to " + g.getString("name") + " 🐷",
          slice + " " + currency + " (" + pct + "%) set aside this earn. Goal: " +
            goalTargetLabel(g, goalProgressTarget(g, rate), currency, rate),
        );
      }
    }
  }

  // ── bank threshold: one nudge when the balance crosses it upward ───────────
  const threshold = household.getFloat("bank_threshold");
  if (threshold > 0 && prevBalance < threshold && balance >= threshold) {
    notifyUser(
      app,
      child.id,
      "You hit " + threshold + " " + currency + "! 💰",
      "Time to treat yourself — ask to spend it!",
    );
  }

  // ── streak bonuses: only chore earnings count toward streaks ───────────────
  if (record.getString("type") === "earn") refreshStreak(app, child, household);
}

// Recompute the kid's streak and grant any milestone bonus. Called after an
// earn row, and directly for chores paid only in screen time (no earn row).
function refreshStreak(app, child, household) {
  const { notifyUser } = require(`${__hooks}/lib/ntfy.js`);
  const { STREAK_MILESTONES, getStreakRange, getMilestoneBonus, recordStreak } = require(`${__hooks}/lib/streaks.js`);
  const currency = household.getString("currency_name") || "Grit";
  const { recordEarned } = require(`${__hooks}/lib/badges.js`);
  const milestones = {};
  for (const [days, fallback] of Object.entries(STREAK_MILESTONES)) {
    const override = household.getFloat(`streak_bonus_${days}`);
    milestones[days] = override > 0 ? override : fallback;
  }
  let streak = 0;
  let bonus;
  app.runInTransaction((db) => {
    const current = db.findRecordById("users", child.id);
    const range = getStreakRange(db, child.id);
    streak = range?.length || 0;
    const previous = current.getFloat("streak_count");
    if (streak !== previous) {
      current.set("streak_count", streak);
      db.save(current);
    }
    bonus = getMilestoneBonus(streak, previous, milestones);
    if (bonus) {
      const tx = new Record(db.findCollectionByNameOrId("currency_transactions"));
      tx.set("user", child.id);
      tx.set("amount", bonus);
      tx.set("type", "manual_adjustment");
      tx.set("reason", "Streak bonus: " + streak + " days in a row! 🔥");
      db.save(tx);
      bonus = tx.getFloat("amount");
    }
    recordEarned(db, child.id, "streak", streak, bonus, currency);
    recordStreak(db, child.id, range, bonus, currency);
  });
  if (bonus) {
    notifyUser(app, child.id, `${streak}-day streak! 🔥`, `+${bonus} ${currency} bonus — keep it going!`);
  }
}

module.exports = { runBalanceReactions, refreshStreak };
