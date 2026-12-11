migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const read = "@request.auth.id = child || (@request.auth.role = 'parent' && @request.auth.household = child.household)";
  const collection = new Collection({
    type: "base",
    name: "earned_badges",
    listRule: read,
    viewRule: read,
    fields: [
      { name: "child", type: "relation", required: true, maxSelect: 1, collectionId: users.id, cascadeDelete: true },
      { name: "badge", type: "text", required: true },
      { name: "earned_at", type: "date" },
      { name: "reward", type: "number" },
      { name: "currency", type: "text" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_earned_badges_child_badge ON earned_badges (child, badge)"],
  });
  app.save(collection);
  const kids = app.findRecordsByFilter("users", "role = 'child'", "", 0, 0, {});
  for (const kid of kids) {
    const child = kid.id;
    const household = app.findRecordById("households", kid.getString("household"));
    const approvals = app.findRecordsByFilter("assignments", "child = {:child} && status = 'approved'", "approved_at", 50, 0, { child });
    const goals = app.findRecordsByFilter("savings_goals", "child = {:child} && achieved = true", "achieved_at", 3, 0, { child });
    const ledger = app.findRecordsByFilter("currency_transactions", "user = {:child}", "created,id", 0, 0, { child });
    const balanceDates = {};
    let balance = 0;
    for (const entry of ledger) {
      balance += entry.getFloat("amount");
      for (const threshold of [100, 500]) {
        if (balance >= threshold && !balanceDates[threshold]) balanceDates[threshold] = entry.getString("created");
      }
    }
    const known = [
      ["first_chore", approvals.length >= 1, approvals[0]?.getString("approved_at")],
      ["ten_chores", approvals.length >= 10, approvals[9]?.getString("approved_at")],
      ["fifty_chores", approvals.length >= 50, approvals[49]?.getString("approved_at")], ["first_goal", goals.length >= 1, goals[0]?.getString("achieved_at")],
      ["three_goals", goals.length >= 3, goals[2]?.getString("achieved_at")],
      ["century", !!balanceDates[100] || kid.getFloat("balance") >= 100, balanceDates[100]],
      ["half_k", !!balanceDates[500] || kid.getFloat("balance") >= 500, balanceDates[500]],
    ];
    for (const days of [3, 7, 14, 30]) {
      const award = ledger.find((row) => row.getString("reason").startsWith(`Streak bonus: ${days} days`));
      known.push([`streak_${days}`, !!award || kid.getInt("streak_count") >= days, award?.getString("created"), award?.getFloat("amount")]);
    }
    for (const [badge, earned, date, reward] of known) {
      if (!earned) continue;
      const row = new Record(collection);
      row.set("child", child);
      row.set("badge", badge);
      if (date) row.set("earned_at", date);
      if (reward) {
        row.set("reward", reward);
        row.set("currency", household.getString("currency_name") || "Grit");
      }
      app.save(row);
    }
  }
}, (app) => app.delete(app.findCollectionByNameOrId("earned_badges")));
