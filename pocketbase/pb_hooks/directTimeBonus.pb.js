/// <reference path="../pb_data/types.d.ts" />
onRecordCreateRequest((e) => {
  const r = e.record;
  if (!e.auth || e.auth.getString("role") !== "parent") throw new ForbiddenError("Only parents can give bonus time.");
  const time = require(__hooks + "/lib/parentTime.js");
  const child = e.app.findRecordById("users", r.getString("child"));
  time.requireTimeAccess(e.app, e.auth, child);
  time.validateGrantMinutes(r.getFloat("minutes"));
  if (!/^[a-zA-Z0-9_-]{10,100}$/.test(r.getString("request_key"))) throw new BadRequestError("A request key is required.");
  const reason = r.getString("description").trim();
  if (reason.length > 500) throw new BadRequestError("Reason must be 500 characters or fewer.");
  r.set("related_kudos", "");
  time.prepareGrant(e.app, r, e.auth.id, reason);
  e.next();
}, "time_grants");

onRecordAfterCreateSuccess((e) => {
  const fl = require(__hooks + "/lib/familylink.js");
  if (e.record.getString("grant_status") === "queued") {
    try { fl.publish(e.app, e.record); } catch (_) {
      e.app.logger().error("Bonus time publication deferred to cron", "grant", e.record.id);
    }
  } else fl.notifyManual(e.app, e.record);
  if (!e.record.getString("redemption") && !e.record.getString("assignment") && !e.record.getString("related_kudos")) require(__hooks + "/lib/ntfy.js").notifyUser(e.app, e.record.getString("child"),
    "Bonus time! 📱", e.record.getInt("minutes") + " minutes: " + e.record.getString("description"), "time_bonus");
  e.next();
}, "time_grants");
