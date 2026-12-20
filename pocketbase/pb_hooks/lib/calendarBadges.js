const calendar = require(__hooks + "/lib/calendar.js");
const DAY_MS = 86_400_000;

function timestamp(value) { return Date.parse(value.replace(" ", "T")); }
function dayNumber(day) { return Date.parse(day + "T00:00:00Z") / DAY_MS; }

function householdFor(db, child) {
  const kid = db.findRecordById("users", child);
  return db.findRecordById("households", kid.getString("household"));
}

function activeDueChores(db, child) {
  const rows = db.findRecordsByFilter("assignments", "child = {:child} && status != 'closed' && chore.active = true && (due_at != '' || (chore.type = 'oneoff' && chore.due_at != ''))", "", 0, 0, { child });
  const due = [];
  for (const row of rows) {
    const deadline = timestamp(row.getString("due_at"));
    if (Number.isFinite(deadline)) due.push({ row, deadline });
    else {
      const chore = db.findRecordById("chores", row.getString("chore"));
      const fallback = chore.getString("type") === "oneoff" ? timestamp(chore.getString("due_at")) : NaN;
      if (Number.isFinite(fallback)) due.push({ row, deadline: fallback });
    }
  }
  return due;
}

function snapshotSubmission(db, row) {
  const child = row.getString("child");
  const household = householdFor(db, child);
  const at = timestamp(row.getString("completed_at"));
  if (!Number.isFinite(at)) return;
  const day = calendar.day(household, new Date(at));
  const weekday = new Date(day + "T00:00:00Z").getUTCDay();
  row.set("badge_submission_day", day);
  row.set("badge_weekend_due", (weekday === 6 || weekday === 0) && activeDueChores(db, child)
    .some(({ deadline }) => calendar.day(household, new Date(deadline)) === day));
}

function clearsDueChores(db, assignment, now) {
  const due = activeDueChores(db, assignment.getString("child")).filter(({ deadline }) => deadline <= now);
  return due.some(({ row }) => row.id === assignment.id) &&
    due.every(({ row }) => row.id === assignment.id || row.getString("status") === "approved");
}

// Consume approved chores in approval order. A late approval can connect two
// existing runs, so record every tier first reached by that approval.
function unlocks(db, child, approvals) {
  const household = householdFor(db, child);
  const { milestones } = require(__hooks + "/lib/badges.js");
  const unlocked = new Map();
  const lengths = new Map();
  const weekendDays = new Set();
  let weekends = 0;
  for (const row of approvals) {
    const record = (stat, count) => {
      for (const [threshold, badge] of milestones[stat]) {
        if (count >= threshold && !unlocked.has(badge)) unlocked.set(badge, row);
      }
    };
    if (row.getBool("badge_all_clear")) record("allClear", 1);
    const submitted = timestamp(row.getString("completed_at"));
    if (!Number.isFinite(submitted)) continue;
    const day = row.getString("badge_submission_day") || calendar.day(household, new Date(submitted));
    const ordinal = dayNumber(day);
    if (!lengths.has(ordinal)) {
      const left = lengths.get(ordinal - 1) || 0;
      const right = lengths.get(ordinal + 1) || 0;
      const length = left + 1 + right;
      lengths.set(ordinal, length);
      lengths.set(ordinal - left, length);
      lengths.set(ordinal + right, length);
      record("daily", length);
    }
    if (!row.getBool("badge_weekend_due") || weekendDays.has(ordinal)) continue;
    weekendDays.add(ordinal);
    const weekday = new Date(ordinal * DAY_MS).getUTCDay();
    const otherDay = weekday === 6 ? ordinal + 1 : weekday === 0 ? ordinal - 1 : null;
    if (otherDay !== null && weekendDays.has(otherDay)) record("weekend", ++weekends);
  }
  return unlocked;
}

module.exports = { snapshotSubmission, clearsDueChores, unlocks };
