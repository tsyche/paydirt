const MINIMUM = 100;
const WAIT_MS = 14 * 86_400_000;
const dateFields = ["badge_started_at", "badge_ready_at", "badge_qualified_at"];
const fields = ["badge_saved_grit", ...dateFields];
const time = (value) => Date.parse(value.replace(" ", "T"));

function protectRequest(e) {
  const original = e.record.original();
  for (const field of fields) e.record.set(field, original.get(field));
  e.next();
}

function readyDate(goal) {
  const start = time(goal.getString("badge_started_at"));
  const target = goal.getFloat("target");
  goal.set("badge_ready_at", Number.isFinite(start) && target >= MINIMUM && goal.getFloat("badge_saved_grit") >= target
    ? new Date(start + WAIT_MS).toISOString() : "");
}

function createGoal(e) {
  const goal = e.record;
  goal.set("badge_saved_grit", 0);
  for (const field of dateFields) goal.set(field, "");
  if (goal.getFloat("target") >= MINIMUM) goal.set("badge_started_at", new Date().toISOString());
  e.next();
}

function saveGoal(e) {
  const goal = e.record;
  const app = e.app;
  app.runInTransaction((tx) => {
    const current = tx.findRecordById("savings_goals", goal.id);
    for (const field of fields) {
      if (goal.getString(field) === goal.original().getString(field)) goal.set(field, current.get(field));
    }
    const target = goal.getFloat("target");
    const previous = current.getFloat("target");
    if (!goal.getString("badge_qualified_at")) {
      if (target < MINIMUM) {
        goal.set("badge_started_at", "");
        goal.set("badge_saved_grit", 0);
      } else if (!goal.getString("badge_started_at") || target < previous) {
        goal.set("badge_started_at", new Date().toISOString());
      }
      readyDate(goal);
    }
    e.app = tx;
    try { e.next(); } finally { e.app = app; }
  });
}

function completions(db, child) {
  return db.findRecordsByFilter("goal_badge_completions", "child = {:child}", "qualified_at,id", 11, 0, { child });
}

function qualify(db, child, now) {
  const kid = db.findRecordById("users", child);
  const due = db.findRecordsByFilter("savings_goals",
    "child = {:child} && badge_qualified_at = '' && badge_ready_at != '' && badge_ready_at <= {:at}",
    "badge_ready_at,created,id", 0, 0, { child, at: now.toISOString().replace("T", " ") });
  for (const goal of due) {
    if (kid.getFloat("balance") < goal.getFloat("target")) continue;
    const completion = new Record(db.findCollectionByNameOrId("goal_badge_completions"));
    completion.set("goal_key", goal.id);
    completion.set("child", child);
    completion.set("qualified_at", now.toISOString());
    db.save(completion);
    goal.set("badge_qualified_at", now.toISOString());
    db.save(goal);
    require(__hooks + "/lib/badges.js").recordEarned(db, child, "goals", completions(db, child).length, 0, "", now.toISOString());
  }
}

function onCredit(db, credit, kid) {
  const assignment = credit.getString("related_assignment");
  if (kid.getString("role") !== "child" || !assignment) return;
  const child = kid.id;
  const amount = credit.getFloat("amount");
  const type = credit.getString("type");
  const params = { child, assignment, id: credit.id };
  if (type === "earn" && amount > 0) {
    const [prior] = db.findRecordsByFilter("currency_transactions",
      "user = {:child} && related_assignment = {:assignment} && id != {:id} && type = 'earn'", "", 1, 0, params);
    if (!prior) {
      const [goal] = db.findRecordsByFilter("savings_goals",
        "child = {:child} && target >= 100 && badge_started_at != '' && badge_qualified_at = '' && badge_ready_at = ''",
        "badge_started_at,created,id", 1, 0, { child });
      if (goal) {
        const before = goal.getFloat("badge_saved_grit");
        const saved = Math.min(goal.getFloat("target"), Math.round((before + amount) * 100) / 100);
        goal.set("badge_saved_grit", saved);
        db.save(goal);
        credit.set("badge_goal_key", goal.id);
        credit.set("badge_goal_amount", Math.round((saved - before) * 100) / 100);
        db.save(credit);
      }
    }
    qualify(db, child, new Date());
  } else if (type === "manual_adjustment" && amount < 0 && credit.getString("reason").startsWith("Reversal: ")) {
    const [previousReversal] = db.findRecordsByFilter("currency_transactions",
      "user = {:child} && related_assignment = {:assignment} && id != {:id} && type = 'manual_adjustment' && amount < 0", "", 1, 0, params);
    if (previousReversal) return;
    const [original] = db.findRecordsByFilter("currency_transactions",
      "user = {:child} && related_assignment = {:assignment} && id != {:id} && type = 'earn' && badge_goal_key != ''", "", 1, 0, params);
    if (!original) return;
    const [goal] = db.findRecordsByFilter("savings_goals", "id = {:id} && child = {:child} && badge_qualified_at = ''", "", 1, 0,
      { id: original.getString("badge_goal_key"), child });
    if (goal) {
      const saved = Math.max(0, Math.round((goal.getFloat("badge_saved_grit") - original.getFloat("badge_goal_amount")) * 100) / 100);
      goal.set("badge_saved_grit", saved);
      db.save(goal);
    }
  }
}

function tick(app, now) {
  const due = app.findRecordsByFilter("savings_goals", "badge_qualified_at = '' && badge_ready_at != '' && badge_ready_at <= {:at}",
    "", 0, 0, { at: now.toISOString().replace("T", " ") });
  for (const child of new Set(due.map((goal) => goal.getString("child")))) {
    app.runInTransaction((db) => qualify(db, child, now));
  }
}

module.exports = { protectRequest, createGoal, saveGoal, completions, onCredit, tick };
