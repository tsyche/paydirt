const { milestones, expansionBadges, payoutSpec, postReward } = require(__hooks + "/lib/badges.js");
const { creditRoom: gritRoom } = require(__hooks + "/lib/gritBankCap.js");
const { creditRoom: minuteRoom } = require(__hooks + "/lib/timeBank.js");

function timestamp(value) {
  return typeof value === "string" ? Date.parse(value.replace(" ", "T")) : NaN;
}

function historicalDates(tx, child) {
  const approvals = tx.findRecordsByFilter("assignments", "child = {:child} && status = 'approved'", "approved_at,id", 1000, 0, { child });
  const goals = tx.findRecordsByFilter("savings_goals", "child = {:child} && achieved = true", "achieved_at,id", 10, 0, { child });
  const dates = {
    first_chore: approvals[0]?.getString("approved_at"),
    ten_chores: approvals[9]?.getString("approved_at"),
    fifty_chores: approvals[49]?.getString("approved_at"),
    hundred_chores: approvals[99]?.getString("approved_at"),
    "250_chores": approvals[249]?.getString("approved_at"),
    "500_chores": approvals[499]?.getString("approved_at"),
    "1000_chores": approvals[999]?.getString("approved_at"),
    five_goals: goals[4]?.getString("achieved_at"),
    ten_goals: goals[9]?.getString("achieved_at"),
    first_goal: goals[0]?.getString("achieved_at"),
    three_goals: goals[2]?.getString("achieved_at"),
  };
  const evidence = require(__hooks + "/lib/badgeEvidence.js");
  const allApprovals = evidence.approved(tx, child);
  const { approved: _, ...chores } = evidence.choreEvidence(tx, child, allApprovals);
  const calendar = require(__hooks + "/lib/calendarBadges.js");
  for (const [badge, row] of calendar.unlocks(tx, child, allApprovals)) dates[badge] = row.getString("approved_at");
  const groups = { ...chores, kudos: evidence.kudosDays(tx, child), inventor: evidence.inventions(tx, child), spend: evidence.purchases(tx, child) };
  const dateFields = { kudos: "created", inventor: "added_at", spend: "fulfilled_at" };
  for (const [stat, rows] of Object.entries(groups)) {
    for (const [threshold, badge] of milestones[stat]) {
      dates[badge] = rows[threshold - 1]?.getString(dateFields[stat] || "approved_at");
    }
  }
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

function discover(app) {
  const kids = app.findRecordsByFilter("users", "role = 'child'", "created,id", 0, 0);
  const entries = [];
  for (const kid of kids) {
    const child = kid.id;
    const { dates } = historicalDates(app, child);
    const earned = new Set(app.findRecordsByFilter("earned_badges", "child = {:child}", "", 0, 0, { child })
      .map((row) => row.getString("badge")));
    for (const badge of expansionBadges) {
      if (dates[badge] && !earned.has(badge)) entries.push({ child, badge, earned_at: dates[badge] });
    }
  }
  return { mode: "discover", entries };
}

function repair(app, { mode, entries }) {
  if (mode === "discover") return discover(app);
  if (!["preview", "apply"].includes(mode) || !Array.isArray(entries) || !entries.length || entries.length > 100) {
    throw new BadRequestError("Supply preview or apply mode and 1–100 reviewed first-unlock entries.");
  }
  const results = [];
  app.runInTransaction((tx) => {
    const kids = new Map();
    const seen = new Set();
    const pending = [];
    for (const { child, badge, earned_at: earnedAt } of entries) {
      const spec = payoutSpec(badge) || (["chore_explorer", "kudos_collector_3"].includes(badge) ? { unit: "badge", amount: 0 } : null);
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
      const [gritCredit] = (spec.unit === "grit" || spec.unit === "both")
        ? tx.findRecordsByFilter("currency_transactions", "user = {:child} && badge_key = {:badge}", "", 1, 0, params) : [];
      const [timeCredit] = (spec.unit === "minutes" || spec.unit === "both")
        ? tx.findRecordsByFilter("time_ledger", "child = {:child} && event_key = {:key}", "", 1, 0, params) : [];
      const prior = gritCredit || timeCredit;
      const [existing] = tx.findRecordsByFilter("earned_badges", "child = {:child} && badge = {:badge}", "", 1, 0, params);
      const savedDate = timestamp(existing?.getString("earned_at"));
      if (spec.unit === "badge" && savedDate === date) {
        results.push({ child, badge, earned_at: earnedAt, unit: spec.unit, amount: 0, status: "already posted" });
        continue;
      }
      if (prior) {
        if (savedDate !== date || (spec.unit === "both" && !(gritCredit && timeCredit))) throw new BadRequestError("Existing payout has a different earned date for " + key);
        results.push({ child, badge, earned_at: earnedAt, unit: spec.unit, status: "already posted",
          amount: prior.getFloat(gritCredit ? "amount" : "minutes"),
          ...(spec.unit === "both" ? { minutes: timeCredit.getInt("minutes") } : {}), posted_at: prior.getString("created") });
        continue;
      }
      const candidates = [savedDate, timestamp(room.dates[badge])].filter(Number.isFinite);
      if (date !== Math.min(...candidates) || existing?.getFloat("reward") || existing?.getInt("reward_minutes")) {
        throw new BadRequestError("Manual review required for " + key);
      }
      const grit = spec.unit === "grit" || spec.unit === "both" ? spec.amount : 0;
      const minutes = spec.unit === "minutes" ? spec.amount : (spec.minutes || 0);
      if (grit - room.grit > 1e-9 || minutes > room.minutes) throw new BadRequestError("Current bank cap cannot fit the full repair for " + key);
      room.grit -= grit;
      room.minutes -= minutes;
      const result = { child, badge, earned_at: earnedAt, unit: spec.unit, amount: spec.amount,
        ...(spec.unit === "both" ? { minutes } : {}), status: "fits" };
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
      if (result.amount) {
        const credit = postReward(tx, row, true);
        result.posted_at = credit.getString("created");
      } else {
        tx.save(row);
      }
      result.status = "posted";
    }
  });
  return { mode, entries: results };
}

module.exports = { repair };
