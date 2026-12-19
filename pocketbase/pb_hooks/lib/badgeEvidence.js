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

function choreEvidence(rows) {
  return {
    approved: rows,
    explorer: distinct(rows, (row) => row.getString("chore")),
    race: rows.filter((row) => row.getBool("badge_race_win")),
    photo: rows.filter((row) => row.getBool("badge_required_photo")),
  };
}

function kudosDays(db, child) {
  const calendar = require(__hooks + "/lib/calendar.js");
  const kid = db.findRecordById("users", child);
  const household = db.findRecordById("households", kid.getString("household"));
  const rows = db.findRecordsByFilter("kudos", "child = {:child}", "created,id", 0, 0, { child });
  return distinct(rows, (row) => calendar.day(household, new Date(row.getString("created").replace(" ", "T"))));
}

module.exports = { approved, choreEvidence, kudosDays };
