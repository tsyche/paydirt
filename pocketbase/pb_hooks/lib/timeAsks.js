const NOTE_MAX = 240;
const COOLDOWN_MS = 60 * 60 * 1000;
const DENIALS = ["Not today", "Try again later", "Screen time is done for today"];
const ASSIGNMENT_FIELDS = [
  "time_offer_bonus_minutes", "time_offer_pay_mode", "time_offer_bucks", "time_offer_normal_minutes",
  "time_offer_awarded_minutes", "time_offer_awarded_at",
];

function timeRange(household, now) {
  const { day } = require(__hooks + "/lib/calendar.js");
  const today = day(household, now);
  const midnight = Date.parse(`${today}T00:00:00Z`);
  // The UTC window covers all household offsets, including skipped local midnights.
  const start = pbDate(new Date(midnight - 86400000));
  const end = pbDate(new Date(midnight + 2 * 86400000));
  return {
    start, end,
    includes: (timestamp) => day(household, new Date(timestamp.replace(" ", "T"))) === today,
  };
}

function pbDate(at) {
  return at.toISOString().replace("T", " ");
}

function parentKid(app, auth, child) {
  requireParent(auth);
  const [kid] = app.findRecordsByFilter("users", "id = {:child} && household = {:household} && role = 'child'", "", 1, 0,
    { child, household: auth.getString("household") });
  if (!kid) throw new NotFoundError("Kid not found in your household.");
  return kid;
}

function requireParent(auth) {
  if (auth.getString("role") !== "parent" || !auth.getString("household")) {
    throw new ForbiddenError("Only parents in a household can manage time offers.");
  }
}

function newAsk(app, kid, origin) {
  const row = new Record(app.findCollectionByNameOrId("time_asks"));
  row.set("household", kid.getString("household"));
  row.set("child", kid.id);
  row.set("origin", origin);
  return row;
}

function notice(app, row, recipient, title, body, type) {
  const ntfy = require(__hooks + "/lib/ntfy.js");
  const inboxId = ntfy.createInboxItem(app, recipient.id, title, body, type, `time_asks:${row.id}`);
  return { recipient, title, body, type, inboxId };
}

function replaceParentAlerts(app, row) {
  const alerts = app.findRecordsByFilter("inbox", "source = {:source} && type = 'time_ask'", "", 0, 0,
    { source: `time_asks:${row.id}` });
  for (const alert of alerts) app.delete(alert);
  return alerts.map((alert) => alert.id);
}

function sendNotices(app, notices, cleared = []) {
  const ntfy = require(__hooks + "/lib/ntfy.js");
  for (const id of cleared) ntfy.cancelQueuedPush(id);
  const exists = (id) => app.findRecordsByFilter("inbox", "id = {:id}", "", 1, 0, { id }).length > 0;
  for (const { recipient, title, body, type, inboxId } of notices) {
    try {
      if (!exists(inboxId)) continue;
      ntfy.pushUserRecord(app, recipient, title, body, type, inboxId);
      if (!exists(inboxId)) ntfy.cancelQueuedPush(inboxId);
    } catch (_) {
      app.logger().error("Time request push failed", "inbox", inboxId);
    }
  }
}

function ask(app, kid, note) {
  if (kid.getString("role") !== "child" || !kid.getString("household")) {
    throw new ForbiddenError("Only kids in a household can ask for more time.");
  }
  if (note !== undefined && typeof note !== "string") throw new BadRequestError("Enter a note or leave it blank.");
  const trimmed = (note || "").trim();
  if (trimmed.length > NOTE_MAX) throw new BadRequestError(`Keep the note to ${NOTE_MAX} characters.`);
  let row;
  const notices = [];
  app.runInTransaction((tx) => {
    const params = { child: kid.id, since: pbDate(new Date(Date.now() - COOLDOWN_MS)) };
    if (tx.findRecordsByFilter("time_asks", "child = {:child} && status = 'pending'", "", 1, 0, params).length) {
      throw new ApiError(409, "A parent still needs to answer your time request.");
    }
    if (tx.findRecordsByFilter("time_asks", "child = {:child} && origin = 'ask' && created > {:since}", "", 1, 0, params).length) {
      throw new ApiError(429, "Wait an hour between time requests.");
    }
    row = newAsk(tx, kid, "ask");
    row.set("status", "pending");
    row.set("note", trimmed);
    tx.save(row);
    const parents = tx.findRecordsByFilter("users", "household = {:household} && role = 'parent'", "", 0, 0,
      { household: kid.getString("household") });
    for (const parent of parents) {
      notices.push(notice(tx, row, parent, "Screen-time request", `${kid.getString("display_name")} asked for more time.`, "time_ask"));
    }
  });
  return { row, notices };
}

function pendingAsk(app, parent, id) {
  requireParent(parent);
  const household = parent.getString("household");
  const [row] = app.findRecordsByFilter("time_asks", "id = {:id} && household = {:household} && child.household = {:household} && child.role = 'child'",
    "", 1, 0, { id, household });
  if (!row) throw new NotFoundError("Time request not found in your household.");
  if (row.getString("status") !== "pending") throw new ApiError(409, "This time request already has an answer.");
  return row;
}

function alreadyAssigned(app, child) {
  const open = app.findRecordsByFilter("assignments",
    "child = {:child} && ((status != 'approved' && status != 'closed') || (chore.type = 'recurring' && time_offer_bonus_minutes = 0 && chore.stopped_kids !~ {:child}))",
    "", 0, 0, { child });
  return new Set(open.map((assignment) => assignment.getString("chore")));
}

function suggestions(app, parent, child) {
  const kid = parentKid(app, parent, child);
  const household = app.findRecordById("households", kid.getString("household"));
  const chores = app.findRecordsByFilter("chores", "household = {:household} && active = true && race = false",
    "name,id", 0, 0, { household: household.id });
  const assigned = alreadyAssigned(app, kid.id);
  const approved = app.findRecordsByFilter("assignments", "chore.household = {:household} && status = 'approved'",
    "approved_at,id", 0, 0, { household: household.id });
  const latest = {};
  for (const row of approved) latest[row.getString("chore")] = row.getString("approved_at");
  const storedRate = household.getFloat("screen_rate");
  const rate = storedRate > 0 ? storedRate : 1;
  const { normalizePay } = require(__hooks + "/lib/chorePay.js");
  const available = chores.filter((chore) => !assigned.has(chore.id));
  return available.sort((a, b) => {
    const aDate = latest[a.id] || "";
    const bDate = latest[b.id] || "";
    return aDate < bDate ? -1 : aDate > bDate ? 1 : 0;
  }).map((chore) => {
    const pay = normalizePay(chore);
    const suggested = Math.max(5, Math.round(pay.bucks / rate / 5) * 5);
    return { id: chore.id, name: chore.getString("name"), minutes: Math.min(suggested, 120), last_approved_at: latest[chore.id] || "" };
  });
}

function createOffer(app, parent, kid, row, choreId, minutes, now) {
  if (!Number.isSafeInteger(minutes) || minutes < 5 || minutes > 120 || minutes % 5) {
    throw new BadRequestError("Choose 5–120 bonus minutes in steps of 5.");
  }
  const [chore] = app.findRecordsByFilter("chores", "id = {:id} && household = {:household} && active = true && race = false",
    "", 1, 0, { id: choreId, household: kid.getString("household") });
  if (!chore) {
    throw new BadRequestError("Choose an active, non-race chore from your household.");
  }
  if (alreadyAssigned(app, kid.id).has(chore.id)) throw new BadRequestError("This kid already has that chore. Choose another.");
  const pay = require(__hooks + "/lib/chorePay.js").normalizePay(chore);
  const assignment = new Record(app.findCollectionByNameOrId("assignments"));
  assignment.set("chore", chore.id);
  assignment.set("child", kid.id);
  assignment.set("status", "assigned");
  assignment.set("time_choice", "bank");
  assignment.set("time_offer_bonus_minutes", minutes);
  assignment.set("time_offer_pay_mode", pay.mode);
  assignment.set("time_offer_bucks", pay.bucks);
  assignment.set("time_offer_normal_minutes", pay.minutes);
  app.save(assignment);
  row.set("assignment", assignment.id);
  row.set("bonus_minutes", minutes);
  row.set("status", "offered");
  row.set("resolved_by", parent.id);
  row.set("resolved_at", pbDate(now));
  app.save(row);
  const alerts = notice(app, row, kid, "Bonus chore offered", `${chore.getString("name")} · +${minutes} bonus min`, "time_offer");
  return { row, notices: [alerts] };
}

function offer(app, parent, askId, choreId, minutes) {
  if (typeof choreId !== "string" || !choreId) throw new BadRequestError("Choose a chore.");
  let result;
  app.runInTransaction((tx) => {
    const row = pendingAsk(tx, parent, askId);
    const kid = parentKid(tx, parent, row.getString("child"));
    result = createOffer(tx, parent, kid, row, choreId, minutes, new Date());
    result.cleared = replaceParentAlerts(tx, row);
  });
  return result;
}

function deny(app, parent, askId, reason) {
  if (!DENIALS.includes(reason)) throw new BadRequestError("Choose a reason for declining.");
  let result;
  app.runInTransaction((tx) => {
    const row = pendingAsk(tx, parent, askId);
    const kid = parentKid(tx, parent, row.getString("child"));
    row.set("status", "denied");
    row.set("denial_reason", reason);
    row.set("resolved_by", parent.id);
    row.set("resolved_at", pbDate(new Date()));
    tx.save(row);
    result = { row, notices: [notice(tx, row, kid, "Time request answered", reason, "time_ask_denied")], cleared: replaceParentAlerts(tx, row) };
  });
  return result;
}

function nudge(app, parent, child, choreId, minutes) {
  if (typeof choreId !== "string" || !choreId || typeof child !== "string" || !child) {
    throw new BadRequestError("Choose a kid and a chore.");
  }
  let result;
  app.runInTransaction((tx) => {
    const kid = parentKid(tx, parent, child);
    const hh = tx.findRecordById("households", parent.getString("household"));
    if (!hh.getBool("time_offer_nudges_enabled")) throw new ForbiddenError("Turn on bonus chore nudges in household settings.");
    const limit = hh.getInt("time_offer_nudge_daily_limit") || 1;
    const now = new Date();
    const range = timeRange(hh, now);
    const recent = tx.findRecordsByFilter("time_asks",
      "child = {:child} && origin = 'nudge' && created >= {:start} && created < {:end}", "", 0, 0,
      { child, start: range.start, end: range.end }).filter((row) => range.includes(row.getString("created")));
    if (recent.length >= limit) throw new ApiError(429, `This kid has reached today's limit of ${limit} bonus chore nudges.`);
    result = createOffer(tx, parent, kid, newAsk(tx, kid, "nudge"), choreId, minutes, now);
  });
  return result;
}

function recordAward(app, assignment, chore) {
  if (assignment.getInt("time_offer_bonus_minutes") <= 0) return;
  const pay = require(__hooks + "/lib/chorePay.js").assignmentPay(assignment, chore, assignment.getFloat("credit_percent") || 100);
  const household = app.findRecordById("households", chore.getString("household"));
  const now = new Date();
  const cap = household.getInt("time_offer_daily_cap_minutes");
  const child = assignment.getString("child");
  const room = require(__hooks + "/lib/timeBank.js").creditRoom(app, child);
  const creditedBonus = Math.min(pay.bonusMinutes, Math.max(0, room - (pay.minutes - pay.bonusMinutes)));
  if (cap > 0 && creditedBonus > 0) {
    const range = timeRange(household, now);
    const previous = app.findRecordsByFilter("assignments",
      "child = {:child} && time_offer_awarded_minutes > 0 && time_offer_awarded_at >= {:start} && time_offer_awarded_at < {:end}",
      "", 0, 0, { child, start: range.start, end: range.end });
    const used = previous.filter((row) => range.includes(row.getString("time_offer_awarded_at")))
      .reduce((total, row) => total + row.getInt("time_offer_awarded_minutes"), 0);
    if (used + creditedBonus > cap) {
      throw new BadRequestError(`Daily bonus cap: ${Math.max(0, cap - used)} bonus minutes left today. Approve tomorrow, give partial credit, or update the cap.`);
    }
  }
  assignment.set("time_offer_awarded_at", pbDate(now));
  assignment.set("time_offer_awarded_minutes", creditedBonus);
}

module.exports = { ASSIGNMENT_FIELDS, ask, deny, nudge, offer, recordAward, sendNotices, suggestions };
