function saveGoal(e) {
  const goal = e.record;
  if (!goal.getBool("achieved") || goal.original().getBool("achieved")) {
    e.next();
    return;
  }
  const app = e.app;
  app.runInTransaction((tx) => {
    e.app = tx;
    try {
      e.next();
      const child = goal.getString("child");
      const rows = tx.findRecordsByFilter("savings_goals", "child = {:child} && achieved = true", "", 11, 0, { child });
      require(__hooks + "/lib/badges.js").recordEarned(tx, child, "goals", rows.length, 0, "", goal.getString("achieved_at") || undefined);
    } finally { e.app = app; }
  });
}

module.exports = { saveGoal };
