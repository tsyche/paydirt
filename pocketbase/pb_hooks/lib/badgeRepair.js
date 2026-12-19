const { payoutSpec, postReward } = require(__hooks + "/lib/badges.js");
const { creditRoom: gritRoom } = require(__hooks + "/lib/gritBankCap.js");
const { creditRoom: minuteRoom } = require(__hooks + "/lib/timeBank.js");

function timestamp(value) {
  return typeof value === "string" ? Date.parse(value.replace(" ", "T")) : NaN;
}

function historicalDates(tx, child) {
  const approvals = tx.findRecordsByFilter("assignments", "child = {:child} && status = 'approved'", "approved_at,id", 50, 0, { child });
  const goals = tx.findRecordsByFilter("savings_goals", "child = {:child} && achieved = true", "achieved_at,id", 3, 0, { child });
  const dates = {
    first_chore: approvals[0]?.getString("approved_at"),
    ten_chores: approvals[9]?.getString("approved_at"),
    fifty_chores: approvals[49]?.getString("approved_at"),
    first_goal: goals[0]?.getString("achieved_at"),
    three_goals: goals[2]?.getString("achieved_at"),
  };
  const ledger = tx.findRecordsByFilter("currency_transactions", "user = {:child}", "created,id", 0, 0, { child });
  let historicalBalance = 0;
  let balance = 0;
  for (const entry of ledger) {
    const amount = entry.getFloat("amount");
    balance += amount;
    if (entry.getBool("badge_backfill")) continue;
    historicalBalance += amount;
    if (!dates.century && historicalBalance >= 100 - 1e-9) dates.century = entry.getString("created");
    if (!dates.half_k && historicalBalance >= 500 - 1e-9) dates.half_k = entry.getString("created");
  }
  return { dates, balance };
}

function repair(app, { mode, entries }) {
  if (!["preview", "apply"].includes(mode) || !Array.isArray(entries) || !entries.length || entries.length > 100) {
    throw new BadRequestError("Supply preview or apply mode and 1–100 reviewed first-unlock entries.");
  }
  const results = [];
  app.runInTransaction((tx) => {
    const kids = new Map();
    const seen = new Set();
    const pending = [];
    for (const { child, badge, earned_at: earnedAt } of entries) {
      const spec = payoutSpec(badge);
      const date = timestamp(earnedAt);
      const key = `${child}:${badge}`;
      if (!spec || typeof child !== "string" || !Number.isFinite(date) || date > Date.now() || seen.has(key)) {
        throw new BadRequestError("Each entry must identify a unique first-unlock badge and a reviewed historical timestamp.");
      }
      seen.add(key);
      if (!kids.has(child)) {
        const kid = tx.findRecordById("users", child);
        if (kid.getString("role") !== "child") throw new BadRequestError("Badge recipient must be a child.");
        const { dates, balance } = historicalDates(tx, child);
        if (Math.abs(balance - kid.getFloat("balance")) >= 1e-7) throw new BadRequestError("Grit ledger and cached balance differ for " + child);
        kids.set(child, { dates, grit: gritRoom(tx, kid), minutes: minuteRoom(tx, child) });
      }
      const room = kids.get(child);
      const params = { child, badge, key: "badge:" + key };
      const [prior] = spec.unit === "grit"
        ? tx.findRecordsByFilter("currency_transactions", "user = {:child} && badge_key = {:badge}", "", 1, 0, params)
        : tx.findRecordsByFilter("time_ledger", "child = {:child} && event_key = {:key}", "", 1, 0, params);
      const [existing] = tx.findRecordsByFilter("earned_badges", "child = {:child} && badge = {:badge}", "", 1, 0, params);
      const savedDate = timestamp(existing?.getString("earned_at"));
      if (prior) {
        if (savedDate !== date) throw new BadRequestError("Existing payout has a different earned date for " + key);
        results.push({ child, badge, earned_at: earnedAt, unit: spec.unit, status: "already posted",
          amount: prior.getFloat(spec.unit === "grit" ? "amount" : "minutes"), posted_at: prior.getString("created") });
        continue;
      }
      const candidates = [savedDate, timestamp(room.dates[badge])].filter(Number.isFinite);
      if (date !== Math.min(...candidates) || existing?.getFloat("reward") || existing?.getInt("reward_minutes")) {
        throw new BadRequestError("Manual review required for " + key);
      }
      if (spec.amount - room[spec.unit] > 1e-9) throw new BadRequestError("Current bank cap cannot fit the full repair for " + key);
      room[spec.unit] -= spec.amount;
      const result = { child, badge, earned_at: earnedAt, unit: spec.unit, amount: spec.amount, status: "fits" };
      results.push(result);
      pending.push({ existing, result });
    }
    if (mode === "preview") return;
    const collection = tx.findCollectionByNameOrId("earned_badges");
    for (const { existing, result } of pending) {
      const row = existing || new Record(collection);
      row.set("child", result.child);
      row.set("badge", result.badge);
      row.set("earned_at", result.earned_at);
      const credit = postReward(tx, row, true);
      result.status = "posted";
      result.posted_at = credit.getString("created");
    }
  });
  return { mode, entries: results };
}

module.exports = { repair };
