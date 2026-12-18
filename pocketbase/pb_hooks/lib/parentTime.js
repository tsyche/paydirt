function requireTimeAccess(app, auth, child) {
  if (!auth || auth.getString("role") !== "parent") throw new ForbiddenError("Only parents can adjust screen time.");
  if (child.getString("role") !== "child" || child.getString("household") !== auth.getString("household")) {
    throw new ForbiddenError("Choose a child in your household.");
  }
  const household = app.findRecordById("households", child.getString("household"));
  if (household.getStringSlice("direct_time_bonus_excluded").includes(auth.id)) {
    throw new ForbiddenError("Direct screen-time adjustments are disabled for your account.");
  }
}

function validateGrantMinutes(minutes) {
  if (!Number.isInteger(minutes) || minutes < 5 || minutes > 120 || minutes % 5 !== 0) {
    throw new BadRequestError("Screen time must be 5–120 minutes in five-minute steps.");
  }
}

function prepareGrant(app, record, parent, reason) {
  record.set("assignment", "");
  record.set("redemption", "");
  record.set("grant_dispatch_started", false);
  record.set("given_by", parent);
  record.set("description", reason || "Parent bonus time");
  require(__hooks + "/lib/familylink.js").prepare(record, app);
}

module.exports = { requireTimeAccess, validateGrantMinutes, prepareGrant };
