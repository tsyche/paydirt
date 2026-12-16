// Streak helpers. NOT auto-loaded (filename isn't *.pb.js); require() this
// from inside hook/cron handlers — PocketBase runs each handler in an
// isolated VM, so file-scope functions in a .pb.js are not visible there.
//
// computeStreakFromDays and getMilestoneBonus below mirror
// packages/shared/src/streaks.ts, which is the tested source of truth
// (vitest + a fake clock). PocketBase's embedded Goja runtime can't import
// that package — require() here only resolves local .js files, no
// node_modules/TS/ESM support — so this is a hand-ported, behavior-identical
// mirror. Keep the two in sync if the streak rules ever change.

// Milestone day-counts → bonus amount. Granted once per milestone per streak.
const STREAK_MILESTONES = { 3: 5, 7: 15, 14: 40, 30: 100 };
function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

// The cursor uses UTC fields to represent a household calendar date. A streak
// ending yesterday stays active while the child still has today to submit.
function computeStreakFromDays(now, days) {
  const cursor = new Date(now.getTime());
  if (!days[dateKey(cursor)]) {
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  let streak = 0;
  while (days[dateKey(cursor)]) {
    streak++;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return streak;
}

// Approval makes a chore eligible. Its submission determines the streak day.
function getStreakRange(app, childId) {
  const calendar = require(__hooks + "/lib/calendar.js");
  const child = app.findRecordById("users", childId);
  const household = app.findRecordById("households", child.getString("household"));
  const params = { c: childId };
  const grit = app.findRecordsByFilter("currency_transactions", "user = {:c} && type = 'earn'", "-created", 200, 0, params);
  const time = app.findRecordsByFilter("time_ledger", "child = {:c} && kind = 'earn'", "-created", 200, 0, params);
  const legacy = app.findRecordsByFilter("time_grants", "child = {:c} && assignment != '' && redemption = ''", "-created", 200, 0, params);
  const earnings = [
    ...grit.map((row) => [row, row.getString("related_assignment")]),
    ...[...time, ...legacy].map((row) => [row, row.getString("assignment")]),
  ];
  const ids = [...new Set(earnings.map(([, id]) => id).filter(Boolean))];
  const submissions = new Map();
  if (ids.length) {
    for (const assignment of app.findRecordsByIds("assignments", ids)) {
      submissions.set(assignment.id, assignment.getString("completed_at"));
    }
  }
  const days = {};
  for (const [row, id] of earnings) {
    const timestamp = submissions.get(id) || row.getString("created");
    days[calendar.day(household, new Date(timestamp.replace(" ", "T")))] = true;
  }
  const end = new Date(calendar.day(household, new Date()) + "T00:00:00Z");
  const length = computeStreakFromDays(end, days);
  if (!length) return null;
  if (!days[dateKey(end)]) end.setUTCDate(end.getUTCDate() - 1);
  const start = new Date(end.getTime());
  start.setUTCDate(start.getUTCDate() - length + 1);
  return { firstDay: dateKey(start), lastDay: dateKey(end), length };
}

function computeStreak(app, childId) {
  return getStreakRange(app, childId)?.length || 0;
}

function recordStreak(app, child, range, bonus, currency) {
  if (!range) return;
  app.runInTransaction((tx) => {
    const [existing] = tx.findRecordsByFilter("streak_history", "child = {:child} && first_day = {:first}", "", 1, 0, { child, first: range.firstDay });
    if (existing && existing.getInt("days") >= range.length && !bonus) return;
    const row = existing || new Record(tx.findCollectionByNameOrId("streak_history"));
    row.set("child", child);
    row.set("first_day", range.firstDay);
    if (!existing || row.getInt("days") < range.length) {
      row.set("last_day", range.lastDay);
      row.set("days", range.length);
    }
    if (bonus) {
      const rewards = JSON.parse(row.getString("milestones") || "null") || {};
      rewards[range.length] = { amount: bonus, currency };
      row.set("milestones", JSON.stringify(rewards));
    }
    tx.save(row);
  });
}

// Pure: the bonus to grant when a streak refresh crosses a milestone, or
// undefined when nothing should fire. `milestones` is the already
// override-resolved day → bonus map (per-household overrides are a
// PocketBase record lookup and stay in lib/balanceReactions.js). See
// packages/shared/src/streaks.ts#getMilestoneBonus.
function getMilestoneBonus(streak, prevStreak, milestones) {
  if (streak <= prevStreak) return undefined;
  return milestones[streak] || undefined;
}

module.exports = { STREAK_MILESTONES, computeStreak, computeStreakFromDays, getMilestoneBonus, getStreakRange, recordStreak };
