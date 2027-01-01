// Cron job bodies. NOT auto-loaded; require()'d by scheduler.pb.js handlers.
// Wall-clock comparisons use the household calendar; elapsed durations use UTC
// instants. Dedupe markers are stored on the records themselves so a
// 10-minute tick can't double-send.
//
// The fire/no-fire decision helpers below mirror
// packages/shared/src/scheduling.ts, which is the tested source of truth
// (vitest + a fake clock). PocketBase's embedded Goja runtime can't import
// that package — require() here only resolves local .js files, no
// node_modules/TS/ESM support — so this is a hand-ported, behavior-identical
// mirror. Keep the two in sync if the fire/no-fire rules ever change.

const HOUR_MS = 3600e3;
const DAY_MS = 86400e3;

function pbDate(d) {
  return d.toISOString().replace("T", " ");
}

function listHouseholds(app) {
  return app.findRecordsByFilter("households", "id != ''", "", 0, 0, {});
}

// ── pure fire/no-fire decisions (mirrors packages/shared/src/scheduling.ts) ──

function shouldFireNudge(now, completedAt, nudgedAt, nudgeHours, vacationMode) {
  if (vacationMode || nudgeHours <= 0) return false;
  const cutoff = now.getTime() - nudgeHours * HOUR_MS;
  if (completedAt.getTime() > cutoff) return false;
  if (nudgedAt && nudgedAt.getTime() >= completedAt.getTime()) return false;
  return true;
}

function shouldFireReminder(now, reminderTime, lastRemindedAt, vacationMode) {
  if (vacationMode) return false;
  const pad = (n) => String(n).padStart(2, "0");
  const nowHM = pad(now.getHours()) + ":" + pad(now.getMinutes());
  if (nowHM < reminderTime) return false;
  if (lastRemindedAt) {
    if (now.getFullYear() === lastRemindedAt.getFullYear() &&
        now.getMonth() === lastRemindedAt.getMonth() &&
        now.getDate() === lastRemindedAt.getDate()) return false;
  }
  return true;
}

function computeDueStage(now, dueAt) {
  const msLeft = dueAt.getTime() - now.getTime();
  if (msLeft <= 0) return 3;
  if (msLeft <= 2 * HOUR_MS) return 2;
  if (msLeft <= 24 * HOUR_MS) return 1;
  return 0;
}

function shouldEscalate(stage, prevStage, vacationMode) {
  if (vacationMode) return false;
  return stage > 0 && stage > prevStage;
}

function isCurrencyExpired(now, createdAt, expiryDays, vacationMode) {
  if (vacationMode || expiryDays <= 0) return false;
  const cutoff = now.getTime() - expiryDays * DAY_MS;
  return createdAt.getTime() <= cutoff;
}

// Reason prefix on the compensating row runDaily writes; those rows are lapses, not spends.
const EXPIRED_REASON_PREFIX = "Expired rewards";

// What the expiry cron should do for one kid (mirrors expiryLapse in
// packages/shared/src/scheduling.ts, which holds the tested spec). Replays the
// ledger oldest-first: each `earn` row is a lot and every debit consumes the
// oldest lots first, so spent grit can't expire twice and a fresh earn is never
// charged for an old one. Non-earn credits never expire. rows: [{id, type,
// amount, created: Date, reason, expiry_processed}].
function remainingEarnLots(rows, expiryDays) {
  const span = expiryDays * DAY_MS;
  const sorted = rows.slice().sort((a, b) => a.created.getTime() - b.created.getTime());
  const lots = [];
  for (const r of sorted) {
    if (r.type === "earn" && r.amount > 0) {
      lots.push({ row: r, left: r.amount });
      continue;
    }
    if (r.amount >= 0 || (r.reason || "").indexOf(EXPIRED_REASON_PREFIX) === 0) continue;
    let debit = -r.amount;
    for (const lot of lots) {
      if (debit <= 0) break;
      const gone = lot.row.expiry_processed && lot.row.created.getTime() + span <= r.created.getTime();
      if (gone || lot.left <= 0) continue;
      const take = Math.min(lot.left, debit);
      lot.left -= take;
      debit -= take;
    }
  }
  return lots;
}

function expiryLapse(rows, now, expiryDays, balance) {
  if (expiryDays <= 0) return { lapse: 0, staleIds: [] };
  const span = expiryDays * DAY_MS;
  const lots = remainingEarnLots(rows, expiryDays);
  const stale = lots.filter((l) => !l.row.expiry_processed && l.row.created.getTime() + span <= now.getTime());
  let left = 0;
  for (const l of stale) left += l.left;
  return { lapse: Math.max(0, Math.min(left, balance)), staleIds: stale.map((l) => l.row.id) };
}

function expiryForecast(rows, now, expiryDays, balance) {
  if (expiryDays <= 0 || balance <= 0) return [];
  let available = balance;
  const upcoming = [];
  for (const lot of remainingEarnLots(rows, expiryDays)) {
    if (lot.row.expiry_processed) continue;
    const amount = Math.min(lot.left, available);
    available -= amount;
    const expires = new Date(lot.row.created.getTime() + expiryDays * DAY_MS);
    if (amount > 0 && expires > now) upcoming.push({ amount, expires });
    if (available <= 0) break;
  }
  return upcoming;
}

function expiryLedger(app, uid) {
  return app.findRecordsByFilter("currency_transactions", "user = {:u}", "created,id", 0, 0, { u: uid }).map((t) => ({
    id: t.id,
    type: t.getString("type"),
    amount: t.getFloat("amount"),
    created: new Date(t.getString("created").replace(" ", "T")),
    reason: t.getString("reason"),
    expiry_processed: t.getBool("expiry_processed"),
  }));
}

function warnAboutExpiry(app, household, now, expiryDays) {
  const calendar = require(`${__hooks}/lib/calendar.js`);
  const { logToInbox, pushUserRecord } = require(`${__hooks}/lib/ntfy.js`);
  const today = calendar.day(household, now);
  const cutoff = pbDate(new Date(now.getTime() - expiryDays * DAY_MS));
  const horizon = pbDate(new Date(now.getTime() + (8 - expiryDays) * DAY_MS));
  const earns = app.findRecordsByFilter("currency_transactions",
    "type = 'earn' && expiry_processed = false && created > {:cutoff} && created <= {:horizon} && user.household = {:hh} && user.role = 'child'",
    "", 0, 0, { cutoff, horizon, hh: household.id });
  for (const id of new Set(earns.map((row) => row.getString("user")))) {
    let child;
    const warnings = [];
    app.runInTransaction((db) => {
      child = db.findRecordById("users", id);
      const totals = { 1: 0, 7: 0 };
      for (const lot of expiryForecast(expiryLedger(db, id), now, expiryDays, child.getFloat("balance"))) {
        const days = (Date.parse(calendar.day(household, lot.expires)) - Date.parse(today)) / DAY_MS;
        if (days === 1 || days === 7) totals[days] += lot.amount;
      }
      if (!totals[1] && !totals[7]) return;
      const [existing] = db.findRecordsByFilter("expiry_warning_markers", "child = {:id}", "", 1, 0, { id });
      const marker = existing || new Record(db.findCollectionByNameOrId("expiry_warning_markers"));
      for (const days of [7, 1]) {
        const field = days === 1 ? "one_day" : "seven_day";
        if (!totals[days] || marker.getString(field) >= today) continue;
        const currency = household.getString("currency_name") || "Grit";
        const title = `${currency} expiring soon`;
        const body = `${Math.round(totals[days])} ${currency} expires ${days === 1 ? "tomorrow" : "in 7 days"}.`;
        const inboxId = logToInbox(db, id, title, body, "grit_expiry_warning", `expiry:${today}:${days}`);
        if (!inboxId) throw new Error("Could not save the expiry warning.");
        marker.set(field, today);
        warnings.push({ title, body, inboxId });
      }
      if (warnings.length) {
        marker.set("child", id);
        db.save(marker);
      }
    });
    for (const warning of warnings) {
      pushUserRecord(app, child, warning.title, warning.body, "grit_expiry_warning", warning.inboxId);
    }
  }
}

function shouldSendWeeklyDigest(vacationMode) {
  return !vacationMode;
}

// Kid chore summary. Mirrors scheduling.ts (localDay, digestTimeFor,
// shouldFireDigest, buildDigestMessage).
function localDay(now) {
  const pad = (n) => String(n).padStart(2, "0");
  return now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate());
}

function digestTimeFor(now, weekday, weekend) {
  const d = now.getDay();
  return d === 0 || d === 6 ? weekend : weekday;
}

function shouldFireDigest(now, time, lastSentDay, vacationMode) {
  if (vacationMode || !/^\d{2}:\d{2}$/.test(time)) return false;
  const pad = (n) => String(n).padStart(2, "0");
  const nowHM = pad(now.getHours()) + ":" + pad(now.getMinutes());
  if (nowHM < time) return false;
  return lastSentDay !== localDay(now);
}

function buildDigestMessage(names) {
  const n = names.length;
  const more = n > 3 ? " +" + (n - 3) + " more" : "";
  return n + " chore" + (n === 1 ? "" : "s") + " today: " + names.slice(0, 3).join(", ") + more;
}

// ── tick (every 10 min): nudges, scheduled reminders, deadlines, kid alarms ──
function runTick(app) {
  const calendar = require(__hooks + "/lib/calendar.js");
  const { notifyUser, notifyParents } = require(`${__hooks}/lib/ntfy.js`);
  const now = new Date();
  const nowStr = pbDate(now);
  runRecurring(app, now);

  for (const hh of listHouseholds(app)) {
    try {
      require(__hooks + "/lib/economyAlerts.js").pushDeferred(app, hh);
    } catch (err) {
      app.logger().error("Weekly economy alert delivery failed", "error", String(err));
    }
    if (hh.getBool("paused")) continue;
    require(`${__hooks}/lib/shopping.js`).notifyShoppingParents(app, hh);
    const wallNow = calendar.wall(hh, now);

    // Approval nudges: a completed chore has sat unapproved for > nudge_hours.
    // One nudge per completion (nudged_at < completed_at handles resubmits).
    const nudgeHours = hh.getFloat("nudge_hours");
    if (nudgeHours > 0) {
      const cutoff = pbDate(new Date(now.getTime() - nudgeHours * HOUR_MS));
      const waiting = app.findRecordsByFilter(
        "assignments",
        "status = 'completed' && completed_at != '' && completed_at <= {:cutoff} && chore.household = {:hh}",
        "",
        0,
        0,
        { cutoff: cutoff, hh: hh.id },
      );
      for (const a of waiting) {
        const completedAt = new Date(a.getString("completed_at").replace(" ", "T"));
        const nudgedAtStr = a.getString("nudged_at");
        const nudgedAt = nudgedAtStr ? new Date(nudgedAtStr.replace(" ", "T")) : null;
        // vacationMode is always false here — the household-level `paused`
        // check above already skipped this iteration otherwise.
        if (!shouldFireNudge(now, completedAt, nudgedAt, nudgeHours, false)) continue;
        const chore = app.findRecordById("chores", a.getString("chore"));
        const kid = app.findRecordById("users", a.getString("child"));
        notifyParents(
          app,
          hh.id,
          "Waiting for approval ⏳",
          kid.getString("display_name") + " finished '" + chore.getString("name") + "' a while ago",
        );
        a.set("nudged_at", nowStr);
        app.save(a);
      }
    }

    // Parent-scheduled chore reminders ("HH:MM", household time): once per day
    // per assignment, fired on the first tick at/after the set time. The
    // chore-level nowHM check is a query-avoidance guard; shouldFireReminder
    // is the authoritative decision (also re-checks nowHM).
    const pad = (n) => String(n).padStart(2, "0");
    const nowHM = pad(wallNow.getHours()) + ":" + pad(wallNow.getMinutes());
    const remindChores = app.findRecordsByFilter(
      "chores",
      "household = {:hh} && active = true && reminder_time != ''",
      "",
      0,
      0,
      { hh: hh.id },
    );
    for (const chore of remindChores) {
      const reminderTime = chore.getString("reminder_time");
      if (nowHM < reminderTime) continue;
      const open = app.findRecordsByFilter(
        "assignments",
        "chore = {:c} && status = 'assigned' && time_offer_bonus_minutes = 0",
        "",
        0,
        0,
        { c: chore.id },
      );
      for (const a of open) {
        const lastRemindedStr = a.getString("last_reminded");
        const lastRemindedAt = lastRemindedStr ? new Date(lastRemindedStr.replace(" ", "T")) : null;
        if (!shouldFireReminder(wallNow, reminderTime, lastRemindedAt ? calendar.wall(hh, lastRemindedAt) : null, false)) continue;
        notifyUser(app, a.getString("child"), "Chore time! 🧹", chore.getString("name"));
        a.set("last_reminded", nowStr);
        app.save(a);
      }
    }

    // Deadlines with escalating reminders: stage 1 = within 24h,
    // 2 = within 2h, 3 = overdue (parents get pinged on overdue too).
    const dueChores = app.findRecordsByFilter(
      "chores",
      "household = {:hh} && active = true",
      "",
      0,
      0,
      { hh: hh.id },
    );
    for (const chore of dueChores) {
      const open = app.findRecordsByFilter(
        "assignments",
        "chore = {:c} && status = 'assigned' && time_offer_bonus_minutes = 0",
        "",
        0,
        0,
        { c: chore.id },
      );
      for (const a of open) {
        const deadline = a.getString("due_at") || chore.getString("due_at");
        if (!deadline) continue;
        const stage = computeDueStage(now, new Date(deadline.replace(" ", "T")));
        if (stage === 0) continue;
        const prevStage = a.getFloat("reminder_stage");
        if (!shouldEscalate(stage, prevStage, false)) continue;
        const name = chore.getString("name");
        if (stage === 1) {
          notifyUser(app, a.getString("child"), "Due soon ⏰", name + " is due within a day");
        } else if (stage === 2) {
          notifyUser(app, a.getString("child"), "Almost due! ⏰", name + " is due in less than 2 hours");
        } else {
          notifyUser(app, a.getString("child"), "Overdue! 🚨", name + " is past due — do it now!");
          const kid = app.findRecordById("users", a.getString("child"));
          notifyParents(app, hh.id, "Chore overdue", kid.getString("display_name") + ": " + name);
        }
        a.set("reminder_stage", stage);
        app.save(a);
      }
    }

    // Per-kid "chores for today" summary at the kid's own weekday/weekend
    // time. Marked sent even with nothing open, so a late one-off doesn't
    // trigger a stray evening push. (Paused households were skipped above.)
    const kidsForDigest = app.findRecordsByFilter(
      "users",
      "household = {:hh} && role = 'child'",
      "",
      0,
      0,
      { hh: hh.id },
    );
    for (const kid of kidsForDigest) {
      const time = digestTimeFor(wallNow, kid.getString("digest_weekday"), kid.getString("digest_weekend"));
      if (!shouldFireDigest(wallNow, time, kid.getString("digest_sent"), false)) continue;
      const open = app.findRecordsByFilter(
        "assignments",
        "child = {:kid} && (status = 'assigned' || status = 'rejected')",
        "",
        0,
        0,
        { kid: kid.id },
      );
      if (open.length > 0) {
        const names = open.map((a) => app.findRecordById("chores", a.getString("chore")).getString("name"));
        notifyUser(app, kid.id, "Chores today 🧹", buildDigestMessage(names));
      }
      kid.set("digest_sent", localDay(wallNow));
      app.save(kid);
    }

    // Kid-set one-shot reminders.
    const alarms = app.findRecordsByFilter(
      "assignments",
      "kid_reminder_at != '' && kid_reminder_at <= {:now} && status = 'assigned' && chore.household = {:hh}",
      "",
      0,
      0,
      { now: nowStr, hh: hh.id },
    );
    for (const a of alarms) {
      const chore = app.findRecordById("chores", a.getString("chore"));
      notifyUser(app, a.getString("child"), "Your reminder ⏰", chore.getString("name"));
      a.set("kid_reminder_at", "");
      app.save(a);
    }
  }
}

// ── daily (3am): recurring assignment, currency expiry, streak refresh ───────
function runRecurring(app, now) {
  app.runInTransaction((tx) => assignRecurring(tx, now));
}

// When a kid last actually used an occurrence of a chore: creation,
// completion, or approval, whichever is newest. Approval matters — a parent
// approving a week-old submission must not instantly mint the next one.
function assignmentActivityMs(record) {
  let t = new Date(record.getString("created").replace(" ", "T")).getTime();
  for (const field of ["completed_at", "approved_at"]) {
    const v = record.getString(field);
    if (v) t = Math.max(t, new Date(v.replace(" ", "T")).getTime());
  }
  return t;
}

function assignRecurring(app, now) {
  const calendar = require(__hooks + "/lib/calendar.js");
  const { stoppedKids } = require(__hooks + "/lib/choreOwners.js");
  for (const hh of listHouseholds(app)) {
    if (!hh.getBool("paused")) {
      // Recurring chore auto-assignment: re-create an assignment when a
      // recurring chore has no open assignment for a kid who's done it before.
      // "daily" cadence: one automatic occurrence per local calendar day.
      // "weekly"/"monthly": re-assign only after that many days since the
      // kid's last occurrence was used (created, completed, or approved —
      // approval counts so a late approval can't mint the next one instantly).
      const recurringChores = app.findRecordsByFilter(
        "chores",
        "household = {:hh} && active = true && type = 'recurring'",
        "",
        0,
        0,
        { hh: hh.id },
      );
      for (const chore of recurringChores) {
        const cadence = chore.getString("cadence") || "daily";
        // Build a map of childId → most recent assignment for this chore.
        const history = app.findRecordsByFilter(
          "assignments",
          "chore = {:c} && time_offer_bonus_minutes = 0",
          "-created",
          0,
          0,
          { c: chore.id },
        );
        const lastByChild = {};
        for (const a of history) {
          const cid = a.getString("child");
          if (!lastByChild[cid]) lastByChild[cid] = a;
        }
        const limit = chore.getInt("max_per_period");
        const limitDays = cadence === "weekly" ? 7 : cadence === "monthly" ? 30 : 1;
        const limitCutoff = new Date(now.getTime() - limitDays * 86400e3);
        const today = calendar.midnight(hh, now);
        const daily = cadence === "daily";
        if (daily) limitCutoff.setTime(today.getTime());
        // A race is decided by the first approval. When today's occurrence
        // itself has been decided (a row created today, approved today),
        // the day's race is over: nobody gets a fresh occurrence until
        // tomorrow (races.pb.js already closed the losers' rows). Approving
        // an older row still opens today's race — the daily gate keeps the
        // winner from doing today's work twice.
        if (chore.getBool("race") && history.some((a) =>
          a.getString("status") === "approved" &&
          a.getString("approved_at") && a.getString("created") &&
          new Date(a.getString("approved_at").replace(" ", "T")) >= today &&
          new Date(a.getString("created").replace(" ", "T")) >= today,
        )) continue;
        const stopped = stoppedKids(chore);
        for (const childId in lastByChild) {
          // A daily occurrence nobody touched today (never started, or rejected
          // and abandoned) must not freeze the chore. Close it; the timeline
          // keeps its history. Same-day rejections stay open for resubmission.
          if (daily) {
            for (const stale of history) {
              if (stale.getString("child") !== childId) continue;
              const status = stale.getString("status");
              const touched = new Date(stale.getString(status === "rejected" ? "updated" : "created").replace(" ", "T"));
              if ((status === "rejected" || status === "assigned") && touched < today) {
                stale.set("status", "closed");
                app.save(stale);
              }
            }
          }
          // A parent took this kid off the chore: tidy up above, but add nothing.
          if (stopped.includes(childId)) continue;
          // Skip if the kid already has an open assignment for this chore.
          const open = app.findRecordsByFilter(
            "assignments",
            "chore = {:c} && child = {:kid} && time_offer_bonus_minutes = 0 && status != 'approved' && status != 'closed'" +
              (daily ? " && (status != 'completed' || created >= {:today})" : ""),
            "",
            1,
            0,
            { c: chore.id, kid: childId, today: pbDate(today) },
          );
          if (open.length > 0) continue;
          // Daily chores get one automatic occurrence per calendar day, even
          // without a configured advisory limit. Old pending approvals remain.
          // An older assignment finished today also consumes today's occurrence.
          // Approval time is deliberately excluded: approving yesterday's work
          // must not suppress work the kid can actually do today.
          if (daily && history.some((a) =>
            a.getString("child") === childId &&
            a.getString("status") !== "closed" &&
            ["created", "completed_at"].some((field) =>
              a.getString(field) && new Date(a.getString(field).replace(" ", "T")) >= today),
          )) continue;
          // Automatic recurrence follows the chore's repeat limit. Parents can
          // still deliberately override it through the assignment flow.
          if (limit > 0 && history.filter((a) =>
            a.getString("child") === childId &&
            a.getString("status") !== "closed" &&
            new Date(a.getString("created").replace(" ", "T")) >= limitCutoff,
          ).length >= limit) continue;
          // Weekly/monthly cadence: only re-assign after that many days since
          // the kid's last occurrence was used (see assignmentActivityMs).
          // Rows that predate a due_time added later fall back to this gate
          // too (their due_at is empty, so the deadline check above is moot).
          const cadenceDays = cadence === "weekly" ? 7 : cadence === "monthly" ? 30 : 0;
          const lastDeadline = lastByChild[childId].getString("due_at");
          if (!daily && chore.getString("due_time") && lastDeadline &&
              now < new Date(lastDeadline.replace(" ", "T"))) continue;
          if (cadenceDays > 0 && (!chore.getString("due_time") || !lastDeadline)) {
            const lastUsed = assignmentActivityMs(lastByChild[childId]);
            if ((now.getTime() - lastUsed) < cadenceDays * 86400e3) continue;
          }
          const a = new Record(app.findCollectionByNameOrId("assignments"));
          a.set("chore", chore.id);
          a.set("child", childId);
          a.set("status", "assigned");
          // Tells notifications.pb.js to skip its per-assignment "New chore!" push.
          a.set("auto_created", true);
          app.save(a);
          // No per-chore push here: the kid's chore summary (runTick) covers it.
        }
      }
    }
  }
}

function runDaily(app) {
  const { getStreakRange, recordStreak } = require(`${__hooks}/lib/streaks.js`);
  const now = new Date();
  runRecurring(app, now);
  // Keep ordinary inbox history for 30 days; personal archives remain restorable.
  const cutoff = pbDate(new Date(now.getTime() - 30 * DAY_MS));
  for (const old of app.findRecordsByFilter("inbox", "created < {:cutoff}", "", 0, 0, { cutoff: cutoff })) {
    const archived = app.findRecordsByFilter("archives", "inbox = {:id}", "", 1, 0, { id: old.id });
    if (!archived.length) app.delete(old);
  }
  for (const hh of listHouseholds(app)) {

    // Expiry: earn lots older than expiry_days lapse via one compensating
    // negative adjustment per kid. Spends consume the oldest lots first
    // (expiryLapse), so already-spent grit never expires and fresh earns are
    // never charged for old ones. Skipped while on vacation.
    const expiryDays = hh.getFloat("expiry_days");
    const vacationMode = hh.getBool("paused");
    if (expiryDays > 0 && !vacationMode) {
      const cutoff = pbDate(new Date(now.getTime() - expiryDays * DAY_MS));
      const stale = app.findRecordsByFilter(
        "currency_transactions",
        "type = 'earn' && expiry_processed = false && created <= {:cutoff} && user.household = {:hh}",
        "",
        0,
        0,
        { cutoff: cutoff, hh: hh.id },
      );
      const kidIds = {};
      for (const t of stale) kidIds[t.getString("user")] = true;
      for (const uid in kidIds) {
        app.runInTransaction((db) => {
          const rows = expiryLedger(db, uid);
          const child = db.findRecordById("users", uid);
          const res = expiryLapse(rows, now, expiryDays, child.getFloat("balance"));
          for (const id of res.staleIds) {
            const t = db.findRecordById("currency_transactions", id);
            t.set("expiry_processed", true);
            db.save(t);
          }
          if (res.lapse <= 0) return;
          const tx = new Record(db.findCollectionByNameOrId("currency_transactions"));
          tx.set("user", uid);
          tx.set("amount", -res.lapse);
          tx.set("type", "manual_adjustment");
          tx.set("reason", EXPIRED_REASON_PREFIX + " (older than " + expiryDays + " days)");
          db.save(tx);
        });
      }
      warnAboutExpiry(app, hh, now, expiryDays);
    }
  }

  // Streak refresh: zero out streaks with no qualifying submission yesterday or today.
  const kids = app.findRecordsByFilter("users", "role = 'child'", "", 0, 0, {});
  for (const kid of kids) {
    const range = getStreakRange(app, kid.id);
    const streak = range?.length || 0;
    recordStreak(app, kid.id, range);
    if (streak !== kid.getFloat("streak_count")) {
      kid.set("streak_count", streak);
      app.save(kid);
    }
  }
}

// ── weekly (Sunday 6pm): digest to parents ───────────────────────────────────
function runWeeklyDigest(app) {
  const { notifyParents } = require(`${__hooks}/lib/ntfy.js`);
  const weekAgo = pbDate(new Date(Date.now() - 7 * 86400e3));

  for (const hh of listHouseholds(app)) {
    if (!shouldSendWeeklyDigest(hh.getBool("paused"))) continue;
    const currency = hh.getString("currency_name") || "Grit";
    const kids = app.findRecordsByFilter(
      "users",
      "household = {:hh} && role = 'child'",
      "display_name",
      0,
      0,
      { hh: hh.id },
    );
    if (kids.length === 0) continue;

    const lines = [];
    for (const kid of kids) {
      const txs = app.findRecordsByFilter(
        "currency_transactions",
        "user = {:u} && created >= {:since}",
        "",
        0,
        0,
        { u: kid.id, since: weekAgo },
      );
      let earned = 0;
      let spent = 0;
      for (const t of txs) {
        const amt = t.getFloat("amount");
        if (amt > 0) earned += amt;
        else spent -= amt;
      }
      const done = app.findRecordsByFilter(
        "assignments",
        "child = {:u} && status = 'approved' && approved_at >= {:since}",
        "",
        0,
        0,
        { u: kid.id, since: weekAgo },
      );
      lines.push(
        kid.getString("display_name") + ": " + done.length + " chores, +" + Math.round(earned) +
          "/-" + Math.round(spent) + " " + currency + ", balance " + Math.round(kid.getFloat("balance")),
      );
    }
    const pending = app.findRecordsByFilter(
      "assignments",
      "status = 'completed' && chore.household = {:hh}",
      "",
      0,
      0,
      { hh: hh.id },
    );
    if (pending.length > 0) {
      lines.push(pending.length + " completion(s) still waiting for approval");
    }
    notifyParents(app, hh.id, "PayDirt weekly digest 📊", lines.join("\n"));
  }
}

function runKidWeeklyRecap(app) {
  const { notifyUser } = require(`${__hooks}/lib/ntfy.js`);
  const weekAgo = pbDate(new Date(Date.now() - 7 * 86400e3));

  for (const hh of listHouseholds(app)) {
    if (hh.getBool("paused")) continue;
    const currency = hh.getString("currency_name") || "Grit";
    const kids = app.findRecordsByFilter(
      "users",
      "household = {:hh} && role = 'child'",
      "display_name",
      0,
      0,
      { hh: hh.id },
    );
    for (const kid of kids) {
      const txs = app.findRecordsByFilter(
        "currency_transactions",
        "user = {:u} && created >= {:since}",
        "",
        0,
        0,
        { u: kid.id, since: weekAgo },
      );
      let earned = 0;
      for (const t of txs) {
        const amt = t.getFloat("amount");
        if (amt > 0) earned += amt;
      }
      const done = app.findRecordsByFilter(
        "assignments",
        "child = {:u} && status = 'approved' && approved_at >= {:since}",
        "",
        0,
        0,
        { u: kid.id, since: weekAgo },
      );
      // Count earning events, not the current bank or delivery activity. Using,
      // cancelling, or later delivering the same minutes must not earn them twice.
      const minuteEarnings = app.findRecordsByFilter("time_ledger",
        "child = {:u} && kind = 'earn' && created >= {:since}", "", 0, 0,
        { u: kid.id, since: weekAgo });
      const earnedMinutes = minuteEarnings.reduce((total, row) => total + row.getInt("minutes"), 0);
      // Mirrors effectiveGoodsRate/toDollars in packages/shared/src/overview.ts.
      const rate = kid.getFloat("goods_rate") > 0 ? kid.getFloat("goods_rate") : hh.getFloat("goods_rate");
      const dollarValue = rate > 0
        ? " (about $" + (earned / rate).toFixed(2) + ")"
        : " (dollar value unavailable)";
      // Nearest unachieved goal at the current rate.
      const { goalProgressTarget, goalTargetLabel } = require(`${__hooks}/lib/goalTargets.js`);
      const goals = app.findRecordsByFilter(
        "savings_goals",
        "child = {:u} && achieved = false",
        "target",
        0,
        0,
        { u: kid.id },
      );
      let goalLine = "";
      if (goals.length > 0) {
        const g = goals.sort((a, b) => goalProgressTarget(a, rate) - goalProgressTarget(b, rate))[0];
        const target = goalProgressTarget(g, rate);
        const bal = kid.getFloat("balance");
        const pct = target > 0 ? Math.min(100, Math.round((bal / target) * 100)) : 0;
        goalLine = "\nGoal '" + g.getString("name") + "': " + pct + "% (" + Math.round(bal) + "/" + goalTargetLabel(g, target, currency, rate) + ")";
      }
      const title = "Your week 🌟";
      const msg = "You earned " + Math.round(earned) + " " + currency + dollarValue + ", " + earnedMinutes +
        " screen-time minutes from chores, and completed " + done.length +
        " chore" + (done.length === 1 ? "" : "s") + "!" + goalLine;
      notifyUser(app, kid.id, title, msg);
    }
  }
}

function runScheduledAllowance(app) {
  const calendar = require(__hooks + "/lib/calendar.js");
  const { notifyUser } = require(`${__hooks}/lib/ntfy.js`);
  const now = new Date();
  for (const hh of listHouseholds(app)) {
    const amount = hh.getFloat("allowance_amount");
    if (amount <= 0) continue;
    const cadence = hh.getString("allowance_cadence") || "weekly";
    const lastPaid = hh.getString("allowance_last_paid");
    // Calendar days avoid skipping payday after a 23-hour DST day.
    const dayNumber = (date) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS;
    const daysSince = lastPaid
      ? dayNumber(calendar.wall(hh, now)) - dayNumber(calendar.wall(hh, new Date(lastPaid.replace(" ", "T"))))
      : Infinity;
    const due = cadence === "daily" ? daysSince >= 1 : daysSince >= 7;
    if (!due) continue;

    const currency = hh.getString("currency_name") || "Grit";
    const kids = app.findRecordsByFilter(
      "users",
      "household = {:hh} && role = 'child'",
      "display_name",
      0,
      0,
      { hh: hh.id },
    );
    for (const kid of kids) {
      const tx = new Record(app.findCollectionByNameOrId("currency_transactions"));
      tx.set("user", kid.id);
      tx.set("amount", amount);
      tx.set("type", "manual_adjustment");
      tx.set("reason", "Scheduled allowance (" + cadence + ") 💵");
      app.save(tx);
      const credited = tx.getFloat("amount");
      if (credited > 0) notifyUser(app, kid.id, "Payday! 💵", "+" + credited + " " + currency + " allowance");
    }
    hh.set("allowance_last_paid", now.toISOString().replace("T", " "));
    app.save(hh);
  }
}

module.exports = { runTick, runDaily, runRecurring, runWeeklyDigest, runKidWeeklyRecap, runScheduledAllowance };
