function distinct(rows, key) {
  const seen = new Set();
  return rows.filter((row) => {
    const value = key(row);
    if (!value || seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

function approved(db, child) {
  return db.findRecordsByFilter("assignments", "child = {:child} && status = 'approved'", "approved_at,id", 0, 0, { child });
}

function choreEvidence(db, child, rows) {
  const messages = db.findRecordsByFilter("chore_messages", "child = {:child}", "sequence,id", 0, 0, { child });
  const returned = new Set();
  const interacted = new Set();
  const submissions = new Map();
  for (const row of messages) {
    const kind = row.getString("kind"), id = row.getString("assignment");
    if (kind === "rejected") returned.add(id);
    if (kind === "submitted") submissions.set(id, (submissions.get(id) || 0) + 1);
    if (["rejected", "message", "legacy", "reopened"].includes(kind) || row.getString("body")) interacted.add(id);
  }
  return {
    approved: rows,
    explorer: distinct(rows, (row) => row.getString("chore")),
    race: rows.filter((row) => row.getBool("badge_race_win")),
    photo: rows.filter((row) => row.getBool("badge_required_photo")),
    early: distinct(rows.filter((row) => row.getBool("badge_early_bird")), (row) => row.getString("chore")),
    comeback: rows.filter((row) => returned.has(row.id)),
    reliable: rows.filter((row) => submissions.get(row.id) === 1 && !interacted.has(row.id) && !row.getBool("badge_requested_help") && !row.getBool("needs_help") &&
      !["submission_note", "approval_comment", "kid_response", "rejection_message"].some((field) => row.getString(field)) &&
      (!row.getFloat("credit_percent") || row.getFloat("credit_percent") === 100)),
  };
}

function kudosDays(db, child) {
  const calendar = require(__hooks + "/lib/calendar.js");
  const kid = db.findRecordById("users", child);
  const household = db.findRecordById("households", kid.getString("household"));
  const rows = db.findRecordsByFilter("kudos", "child = {:child}", "created,id", 0, 0, { child });
  return distinct(rows, (row) => calendar.day(household, new Date(row.getString("created").replace(" ", "T"))));
}

function time(value) { return Date.parse(value.replace(" ", "T")); }

function earlySubmission(db, row) {
  const chore = db.findRecordById("chores", row.getString("chore"));
  if (chore.getString("type") !== "oneoff" || chore.getString("cadence") || row.getBool("auto_created")) return false;
  const created = time(chore.getString("created"));
  const visible = time(row.getString("created"));
  const elapsed = Date.now() - visible;
  return visible >= created && visible - created <= 3_600_000 && elapsed >= 0 && elapsed <= 3_600_000;
}

function inventions(db, child) {
  return db.findRecordsByFilter("chore_proposals", "child = {:child} && status = 'approved' && added_at != ''", "added_at,id", 0, 0, { child });
}

function purchases(db, child) {
  return db.findRecordsByFilter("spend_requests", "child = {:child} && status = 'approved' && fulfilled_at != ''", "fulfilled_at,id", 0, 0, { child });
}

function awardSpend(db, row) {
  const child = row.getString("child");
  require(__hooks + "/lib/badges.js").recordEarned(db, child, "spend", purchases(db, child).length, 0, "", row.getString("fulfilled_at"));
}

module.exports = { awardSpend, approved, choreEvidence, kudosDays, earlySubmission, inventions, purchases, time };
