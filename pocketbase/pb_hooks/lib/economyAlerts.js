const THRESHOLDS = {
  potential: "weekly_potential_alert_dollars",
  earned: "weekly_earned_alert_dollars",
  screen: "weekly_screen_alert_minutes",
};

function weekBounds(household, now) {
  const { wallUtc, instantUtc } = require(__hooks + "/lib/calendar.js");
  const monday = wallUtc(household, now);
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
  const end = new Date(monday);
  end.setUTCDate(end.getUTCDate() + 7);
  const pbDate = (date) => instantUtc(household, date).toISOString().replace("T", " ");
  return { week: monday.toISOString().slice(0, 10), start: pbDate(monday), end: pbDate(end) };
}

function activeRecurring(chore) {
  return chore.getBool("active") && chore.getString("type") === "recurring";
}

function activeAssignment(assignment) {
  const status = assignment.getString("status");
  return status !== "approved" && status !== "closed";
}

function potentialBucks(app, household, kid) {
  // Mirrors weeklyPotential/occurrencesPerWeek in shared/overview.ts.
  const { normalizePay } = require(__hooks + "/lib/chorePay.js");
  const assigned = app.findRecordsByFilter("assignments",
    "child = {:child} && chore.household = {:household} && chore.active = true && chore.type = 'recurring'" +
    " && time_offer_bonus_minutes = 0 && status != 'approved' && status != 'closed'", "", 0, 0, { child: kid.id, household: household.id });
  const choreIds = new Set(assigned.map((row) => row.getString("chore")));
  if (!choreIds.size) return 0;
  // Sum in the same order as listChores, which feeds both Overviews.
  const chores = app.findRecordsByFilter("chores", "household = {:household} && active = true && type = 'recurring'",
    "name,id", 0, 0, { household: household.id });
  let bucks = 0;
  for (const chore of chores) {
    if (!choreIds.has(chore.id)) continue;
    const cadence = chore.getString("cadence");
    const days = cadence === "weekly" ? 7 : cadence === "monthly" ? 30 : 1;
    const limit = chore.getFloat("max_per_period");
    const perWeek = Number.isInteger(limit) && limit > 0 ? Math.min(7 / days, limit * 7 / days) : 7 / days;
    bucks += perWeek * normalizePay(chore).bucks;
  }
  return Math.round(bucks);
}

function earnedBucks(app, range, child) {
  const rows = app.findRecordsByFilter("currency_transactions",
    "user = {:child} && type = 'earn' && amount > 0 && created >= {:start} && created < {:end}", "", 0, 0,
    { child, start: range.start, end: range.end });
  // Keep rounding error from accumulating over many fractional awards.
  let total = 0;
  let rounding = 0;
  for (const row of rows) {
    const amount = row.getFloat("amount") - rounding;
    const sum = total + amount;
    rounding = (sum - total) - amount;
    total = sum;
  }
  return total;
}

function screenMinutes(app, range, child) {
  const params = { child, start: range.start, end: range.end };
  const earned = app.findRecordsByFilter("time_ledger",
    "child = {:child} && kind = 'earn' && minutes > 0 && created >= {:start} && created < {:end}", "", 0, 0, params);
  // A debit is written in the approval transaction with a server timestamp.
  // Use it to date paid purchases even when an older client leaves resolved_at blank.
  const bought = app.findRecordsByFilter("currency_transactions",
    "user = {:child} && type = 'spend' && amount < 0 && created >= {:start} && created < {:end}" +
    " && related_spend_request.child = {:child} && related_spend_request.status = 'approved'" +
    " && related_spend_request.screen_minutes > 0",
    "", 0, 0, params);
  const purchaseIds = new Set(bought.map((row) => row.getString("related_spend_request")));
  let total = earned.reduce((minutes, row) => minutes + row.getInt("minutes"), 0);
  for (const id of purchaseIds) total += app.findRecordById("spend_requests", id).getInt("screen_minutes");
  return total;
}

function aboveLimit(kind, value, limit) {
  if (kind === "screen") return value > limit;
  // Ignore representational noise at equality without rounding to cents.
  return value - limit > Math.max(value, limit) * Number.EPSILON * 2;
}

function alertText(kind, name, value, limit) {
  if (kind === "screen") {
    return ["Weekly screen minutes above limit", `${name} bought or earned ${value} screen minutes this week (limit ${limit}).`];
  }
  const centsMatch = value.toFixed(2) === limit.toFixed(2);
  const dollars = (n) => `$${centsMatch ? Number(n.toPrecision(16)).toString() : n.toFixed(2)}`;
  const amount = dollars(value);
  const ceiling = dollars(limit);
  if (kind === "potential") {
    return ["Weekly potential dollars above limit", `${name} could earn ${amount} per week from assigned recurring chores (limit ${ceiling}).`];
  }
  return ["Weekly earned dollars above limit", `${name} earned ${amount} from chores this week (limit ${ceiling}).`];
}

function alertSource(child, kind, week) {
  return `economy_alerts:${child}:${kind}:${week}`;
}

function evaluate(app, householdId, childIds, kinds, now = new Date()) {
  const { createInboxItem, isQuietHours, pushUserRecord } = require(__hooks + "/lib/ntfy.js");
  const household = app.findRecordById("households", householdId);
  if (household.getBool("paused") || kinds.every((kind) => !(household.getFloat(THRESHOLDS[kind]) > 0))) return;

  const muted = Boolean($os.getenv("NTFY_DISABLED"));
  const queued = Boolean($os.getenv("NTFY_QUEUE_DIR"));
  const messages = [];
  // Claim the alert and write each parent's inbox row atomically. Inbox
  // dismissal and repeated or concurrent requests cannot clear the claim.
  app.runInTransaction((tx) => {
    const hh = tx.findRecordById("households", householdId);
    if (hh.getBool("paused")) return;
    const range = weekBounds(hh, now);
    const kids = tx.findRecordsByFilter("users", "household = {:household} && role = 'child'", "", 0, 0, { household: hh.id });
    const parents = tx.findRecordsByFilter("users", "household = {:household} && role = 'parent'", "", 0, 0, { household: hh.id });
    if (!parents.length) return;
    const deferred = !muted && !queued && !isQuietHours(tx, hh.id);
    for (const kid of kids) {
      if (childIds && !childIds.has(kid.id)) continue;
      const rate = kid.getFloat("goods_rate") > 0 ? kid.getFloat("goods_rate") : hh.getFloat("goods_rate");
      for (const kind of kinds) {
        const limit = hh.getFloat(THRESHOLDS[kind]);
        if (!(limit > 0) || (kind !== "screen" && !(rate > 0))) continue;
        const params = { child: kid.id, week: range.week, kind };
        if (tx.findRecordsByFilter("economy_alert_markers", "child = {:child} && week = {:week} && kind = {:kind}",
          "", 1, 0, params).length) continue;
        const value = kind === "potential" ? potentialBucks(tx, hh, kid) / rate :
          kind === "earned" ? earnedBucks(tx, range, kid.id) / rate : screenMinutes(tx, range, kid.id);
        if (!aboveLimit(kind, value, limit)) continue;

        const marker = new Record(tx.findCollectionByNameOrId("economy_alert_markers"));
        for (const [key, data] of Object.entries(params)) marker.set(key, data);
        marker.set("push_pending", deferred);
        tx.save(marker);
        const [title, body] = alertText(kind, kid.getString("display_name"), value, limit);
        const type = `economy_${kind}_alert`;
        const source = alertSource(kid.id, kind, range.week);
        for (const parent of parents) {
          const inboxId = createInboxItem(tx, parent.id, title, body, type, source);
          if (queued && !muted) messages.push({ parent, inboxId, title, body, type });
        }
      }
    }
  });
  for (const { parent, title, body, type, inboxId } of messages) {
    pushUserRecord(app, parent, title, body, type, inboxId);
  }
}

// Production already queues transport. Without a worker, leave direct HTTP
// to the scheduler so its timeout cannot hold an approval or assignment open.
function pushDeferred(app, household) {
  const { pushUserRecord } = require(__hooks + "/lib/ntfy.js");
  const filter = "push_pending = true && child.household = {:household}";
  const params = { household: household.id };
  if (!app.findRecordsByFilter("economy_alert_markers", filter, "", 1, 0, params).length) return;
  const messages = [];
  app.runInTransaction((tx) => {
    const hh = tx.findRecordById("households", household.id);
    const markers = tx.findRecordsByFilter("economy_alert_markers", filter, "", 0, 0, params);
    for (const marker of markers) {
      marker.set("push_pending", false);
      tx.save(marker);
      if (hh.getBool("paused") || $os.getenv("NTFY_DISABLED")) continue;
      const source = alertSource(marker.getString("child"), marker.getString("kind"), marker.getString("week"));
      const rows = tx.findRecordsByFilter("inbox", "source = {:source} && user.role = 'parent' && user.household = {:household}",
        "", 0, 0, { source, household: hh.id });
      for (const row of rows) messages.push({ parent: tx.findRecordById("users", row.getString("user")), row });
    }
  });
  for (const { parent, row } of messages) {
    pushUserRecord(app, parent, row.getString("title"), row.getString("body"), row.getString("type"), row.id);
  }
}

module.exports = { activeAssignment, activeRecurring, evaluate, pushDeferred };
