function saveGoalTarget(e, original) {
  const goal = e.record;
  if (original && goal.getString("child") !== original.getString("child")) {
    throw new BadRequestError("A savings goal cannot move to another kid.");
  }

  const body = e.requestInfo().body;
  const explicit = body.goal_unit !== undefined || body.goal_amount !== undefined;
  const preview = goal.getFloat("target");
  if (original && !explicit && preview === original.getFloat("target")) {
    goal.set("target_dollars", original.getString("target_dollars"));
    goal.set("target_goods_rate", original.getFloat("target_goods_rate"));
    goal.set("achieved", original.getBool("achieved"));
    goal.set("achieved_at", original.getString("achieved_at"));
    return;
  }

  const kid = e.app.findRecordById("users", goal.getString("child"));
  if (kid.getString("role") !== "child") throw new BadRequestError("Choose a kid for the goal.");
  const household = e.app.findRecordById("households", kid.getString("household"));
  const kidRate = kid.getFloat("goods_rate");
  const rate = kidRate > 0 ? kidRate : household.getFloat("goods_rate");
  const unit = explicit ? body.goal_unit : "grit";
  const amount = explicit ? body.goal_amount : preview;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || (unit !== "grit" && unit !== "dollars")) {
    throw new BadRequestError("Enter a positive goal target.");
  }

  // Keep explicit conversion in sync with packages/shared/src/goalTarget.ts.
  const cents = Math.round(amount * 100);
  if (unit === "dollars" && (!(rate > 0) || !Number.isSafeInteger(cents) || Math.abs(amount * 100 - cents) > 0.000001)) {
    throw new BadRequestError("Enter a dollar amount in cents with a conversion rate set.");
  }
  const grit = unit === "dollars" ? cents * rate / 100 : amount;
  const target = explicit ? Math.max(1, Math.ceil(grit - 1e-9)) : grit;
  if (!Number.isFinite(target) || target > Number.MAX_SAFE_INTEGER) throw new BadRequestError("This goal target is too large.");
  const dollarValue = unit === "dollars" ? cents / 100 : target / rate;
  const dollars = rate > 0 && Number.isSafeInteger(Math.round(dollarValue * 100)) ? dollarValue.toFixed(2) : "";
  if (explicit && (preview !== target || goal.getString("target_dollars") !== dollars)) {
    throw new BadRequestError("The conversion rate changed. Refresh and preview the goal again.");
  }
  goal.set("target", target);
  goal.set("target_dollars", dollars);
  goal.set("target_goods_rate", dollars ? rate : 0);
  const achieved = !!original && kid.getFloat("balance") >= target;
  goal.set("achieved", achieved);
  goal.set("achieved_at", achieved ? original.getString("achieved_at") || new Date().toISOString() : "");
}

// Mirrors goalProgressTarget in packages/shared/src/goalTarget.ts.
function goalProgressTarget(goal, rate) {
  const dollars = goal.getString("target_dollars");
  const saved = goal.getFloat("target");
  if (!dollars || !(rate > 0) || rate === goal.getFloat("target_goods_rate")) return saved;
  const grit = Math.round(Number(dollars) * 100) * rate / 100;
  const target = Math.max(1, Math.ceil(grit - 1e-9));
  return Number.isSafeInteger(target) ? target : saved;
}

// Mirrors goalTargetLabel in packages/shared/src/goalTarget.ts.
function goalTargetLabel(goal, target, currency, rate) {
  const grit = target + " " + currency;
  const dollars = goal.getString("target_dollars");
  if (dollars) return grit + " · $" + dollars;
  const estimate = rate > 0 ? target / rate : null;
  return estimate !== null && Number.isFinite(estimate)
    ? grit + " · about $" + estimate.toFixed(2) + " at the current rate"
    : grit + " · Dollar target unavailable";
}

module.exports = { saveGoalTarget, goalProgressTarget, goalTargetLabel };
