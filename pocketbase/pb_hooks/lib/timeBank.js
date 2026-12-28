// Held earnings never become delivery rows until explicitly reserved.
function rows(app, child) {
  return app.findRecordsByFilter("time_ledger", "child = {:child}", "created,id", 0, 0, { child });
}
function available(app, child) {
  return rows(app, child).reduce((total, row) => {
    const kind = row.getString("kind");
    return total + (kind === "earn" || kind === "badge" || kind === "release" ? row.getInt("minutes") : (kind === "reserve" || kind === "deduct") ? -row.getInt("minutes") : 0);
  }, 0);
}
function entry(app, child, kind, minutes, key, assignment, redemption, cappedMinutes = 0, reason = "") {
  const row = new Record(app.findCollectionByNameOrId("time_ledger"));
  row.set("child", child); row.set("kind", kind); row.set("minutes", minutes);
  if (cappedMinutes) row.set("capped_minutes", cappedMinutes);
  row.set("event_key", key); row.set("assignment", assignment || ""); row.set("redemption", redemption || "");
  if (reason) row.set("reason", reason);
  app.save(row);
  return row;
}
function redeem(app, child, minutes, key, allowQueue, assignment) {
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 120 || minutes % 15) throw new BadRequestError("Use 15–60 minutes in 15-minute steps.");
  if (!/^[a-zA-Z0-9_-]{10,100}$/.test(key)) throw new BadRequestError("A request key is required.");
  // Honor old larger requests on retry; apply the new cap only to new debits.
  const existing = app.findRecordsByFilter("time_redemptions", "child = {:child} && request_key = {:key}", "", 1, 0, { child, key });
  if (existing.length) {
    if (existing[0].getInt("minutes") !== minutes) throw new BadRequestError("This request key was already used for another amount.");
    return existing[0];
  }
  if (minutes > 60) throw new BadRequestError("Use up to 60 minutes at a time in 15-minute steps.");
  if (available(app, child) < minutes) throw new BadRequestError("Not enough saved minutes.");
  const kid = app.findRecordById("users", child);
  const household = app.findRecordById("households", kid.getString("household"));
  if (!allowQueue && !require(__hooks + "/lib/grantWindows.js").windowState(household, new Date(), kid).open) {
    throw new BadRequestError("Outside allowed hours. Confirm queueing for the next allowed window.", {
      allow_queue: new ValidationError("queue_required", "Confirm queueing first."),
    });
  }
  const redemption = new Record(app.findCollectionByNameOrId("time_redemptions"));
  redemption.set("child", child); redemption.set("minutes", minutes); redemption.set("request_key", key);
  app.save(redemption);
  entry(app, child, "reserve", minutes, "reserve:" + redemption.id, "", redemption.id);
  const grant = new Record(app.findCollectionByNameOrId("time_grants"));
  grant.set("assignment", assignment || "");
  grant.set("child", child); grant.set("minutes", minutes); grant.set("redemption", redemption.id);
  grant.set("description", "Saved time: " + minutes + " min");
  require(__hooks + "/lib/familylink.js").prepare(grant, app);
  app.save(grant);
  return redemption;
}
function creditRoom(app, child) {
  const kid = app.findRecordById("users", child);
  const household = app.findRecordById("households", kid.getString("household"));
  // Matches timeBankCapMinutes and timeBankOccupiedMinutes in shared/timeBank.ts.
  const limit = household.getInt("time_bank_cap_minutes") || 1440;
  // Undelivered reservations can still be returned. Only delivery frees capacity.
  const occupied = rows(app, child).reduce((total, row) => {
    const kind = row.getString("kind");
    return total + ((kind === "earn" || kind === "badge") ? row.getInt("minutes") : (kind === "redeem" || kind === "deduct") ? -row.getInt("minutes") : 0);
  }, 0);
  return Math.max(0, limit - Math.max(0, occupied));
}
function award(app, assignment) {
  const chore = app.findRecordById("chores", assignment.getString("chore"));
  const pay = require(__hooks + "/lib/chorePay.js").assignmentPay(assignment, chore, assignment.getFloat("credit_percent") || 100);
  if (!pay.minutes) return;
  const child = assignment.getString("child");
  const credited = Math.min(pay.minutes, creditRoom(app, child));
  // A zero-credit earn still records approval for streaks and retry safety.
  entry(app, child, "earn", credited, "earn:" + assignment.id, assignment.id, "", pay.minutes - credited);
  // Use now follows the one-hour cap; keep excess and sub-15 remainders saved.
  const now = Math.min(60, Math.floor(credited / 15) * 15);
  if (!assignment.getInt("time_offer_bonus_minutes") && assignment.getString("time_choice") === "use" && now) {
    redeem(app, child, now, "assignment_" + assignment.id, true, assignment.id);
  }
}
module.exports = { available, creditRoom, entry, redeem, award };
