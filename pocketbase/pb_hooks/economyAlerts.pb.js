/// <reference path="../pb_data/types.d.ts" />

onRecordAfterCreateSuccess((e) => {
  if (!e.record.getBool("auto_created") && e.record.getInt("time_offer_bonus_minutes") === 0) {
    try {
      const { activeAssignment, activeRecurring, evaluate } = require(__hooks + "/lib/economyAlerts.js");
      const chore = e.app.findRecordById("chores", e.record.getString("chore"));
      if (activeAssignment(e.record) && activeRecurring(chore)) {
        evaluate(e.app, chore.getString("household"), new Set([e.record.getString("child")]), ["potential"]);
      }
    } catch (err) { e.app.logger().error("Weekly economy alert check failed", "error", String(err)); }
  }
  e.next();
}, "assignments");

onRecordAfterUpdateSuccess((e) => {
  try {
    const { activeAssignment, activeRecurring, evaluate } = require(__hooks + "/lib/economyAlerts.js");
    const current = e.record;
    const prev = current.original();
    const child = current.getString("child");
    const kinds = [];
    if (current.getString("status") === "approved" && prev.getString("status") !== "approved") {
      kinds.push("earned", "screen");
    }
    if (current.getInt("time_offer_bonus_minutes") === 0 && activeAssignment(current) &&
        (!activeAssignment(prev) || child !== prev.getString("child"))) {
      const chore = e.app.findRecordById("chores", current.getString("chore"));
      if (activeRecurring(chore)) kinds.push("potential");
    }
    if (kinds.length) {
      const chore = e.app.findRecordById("chores", current.getString("chore"));
      evaluate(e.app, chore.getString("household"), new Set([child]), kinds);
    }
  } catch (err) { e.app.logger().error("Weekly economy alert check failed", "error", String(err)); }
  e.next();
}, "assignments");

onRecordAfterUpdateSuccess((e) => {
  try {
    const { activeRecurring, evaluate } = require(__hooks + "/lib/economyAlerts.js");
    const chore = e.record;
    const before = chore.original();
    if (activeRecurring(chore) && ["type", "active", "cadence", "reward", "pay_mode", "max_per_period"]
      .some((field) => chore.getString(field) !== before.getString(field))) {
      const rows = e.app.findRecordsByFilter("assignments",
        "chore = {:chore} && time_offer_bonus_minutes = 0 && status != 'approved' && status != 'closed'", "", 0, 0, { chore: chore.id });
      const children = new Set(rows.map((row) => row.getString("child")));
      if (children.size) evaluate(e.app, chore.getString("household"), children, ["potential"]);
    }
  } catch (err) { e.app.logger().error("Weekly economy alert check failed", "error", String(err)); }
  e.next();
}, "chores");

onRecordAfterUpdateSuccess((e) => {
  const row = e.record;
  if (row.getInt("screen_minutes") > 0 && row.getString("status") === "approved" &&
      row.original().getString("status") !== "approved") {
    try {
      const kid = e.app.findRecordById("users", row.getString("child"));
      require(__hooks + "/lib/economyAlerts.js").evaluate(e.app, kid.getString("household"), new Set([kid.id]), ["screen"]);
    } catch (err) { e.app.logger().error("Weekly economy alert check failed", "error", String(err)); }
  }
  e.next();
}, "spend_requests");

onRecordAfterUpdateSuccess((e) => {
  const row = e.record;
  if (row.getFloat("goods_rate") !== row.original().getFloat("goods_rate")) {
    try {
      const { evaluate } = require(__hooks + "/lib/economyAlerts.js");
      if (row.collection().name === "households") {
        const kids = e.app.findRecordsByFilter("users", "household = {:id} && role = 'child' && goods_rate <= 0",
          "", 0, 0, { id: row.id });
        if (kids.length) evaluate(e.app, row.id, new Set(kids.map((kid) => kid.id)), ["potential"]);
      } else if (row.getString("role") === "child") {
        evaluate(e.app, row.getString("household"), new Set([row.id]), ["potential"]);
      }
    } catch (err) { e.app.logger().error("Weekly economy alert check failed", "error", String(err)); }
  }
  e.next();
}, "households", "users");
