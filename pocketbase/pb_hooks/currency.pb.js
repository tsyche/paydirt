/// <reference path="../pb_data/types.d.ts" />

// Currency logic: the ledger drives the cached balance, and approvals
// auto-create ledger entries. See docs/DATA_MODEL.md.

// ── currency_transactions create → maintain cached user balance ──────────────
// Single point where users.balance changes. Transactions are append-only so the
// cache can't drift.
onRecordCreate((e) => {
  const app = e.app;
  app.runInTransaction((tx) => {
    e.app = tx;
    try {
      const user = tx.findRecordById("users", e.record.getString("user"));
      const amount = e.record.getFloat("amount");
      e.record.set("capped_amount", 0);
      if (amount > 0) {
        const { creditRoom } = require(`${__hooks}/lib/gritBankCap.js`);
        const room = creditRoom(tx, user);
        if (amount - room > 1e-9) {
          const type = e.record.getString("type");
          if (type === "transfer" || type === "kudos") {
            throw new BadRequestError("That amount would put the kid over their $100 bank limit.");
          }
          e.record.set("amount", room);
          e.record.set("capped_amount", amount - room);
        }
      }
      e.next();
      user.set("balance", user.getFloat("balance") + e.record.getFloat("amount"));
      tx.save(user);
      if (user.getString("role") === "child" && !e.record.getBool("badge_backfill")) {
        const { recordEarned } = require(`${__hooks}/lib/badges.js`);
        recordEarned(tx, user.id, "balance", user.getFloat("balance"), 0, "", e.record.getString("created") || undefined);
      }
    } finally { e.app = app; }
  });
}, "currency_transactions");

// A save writes every column, so a user record loaded before a ledger entry
// committed (a push-token sync, an avatar change, a streak or digest update)
// would put the old balance back. Unless this save changes the balance itself,
// keep the stored value, read inside the same write transaction. The same
// applies to the temporary delivery window set by the parent action.
onRecordUpdate((e) => {
  const app = e.app;
  app.runInTransaction((tx) => {
    const before = e.record.original();
    const keepBalance = e.record.getFloat("balance") === before.getFloat("balance");
    const keepWindow = e.record.getString("grant_temporary_until") === before.getString("grant_temporary_until");
    if (keepBalance || keepWindow) {
      const stored = tx.findRecordById("users", e.record.id);
      if (keepBalance) e.record.set("balance", stored.getFloat("balance"));
      if (keepWindow) e.record.set("grant_temporary_until", stored.getString("grant_temporary_until"));
    }
    e.app = tx;
    try { e.next(); } finally { e.app = app; }
  });
}, "users");

onRecordAfterCreateSuccess((e) => {
  if (e.record.getBool("badge_backfill")) { e.next(); return; }
  try {
    require(`${__hooks}/lib/balanceReactions.js`).runBalanceReactions(e.app, e.record);
  } catch (err) {
    if (e.record.getString("type") !== "transfer") throw err;
    // The transfer is already committed. A side-effect failure must not make
    // a successfully sent payment look rejected to the kid.
    e.app.logger().error("Grit transfer reaction failed", "transaction", e.record.id, "error", String(err));
  }
  e.next();
}, "currency_transactions");

onRecordCreateRequest((e) => {
  if (e.record.getString("type") === "transfer" || e.record.getString("transfer_key") || e.record.getString("transfer_recipient")) {
    throw new ForbiddenError("Transfers must use the Grit payment endpoint.");
  }
  if (e.record.getString("badge_key") || e.record.getBool("badge_backfill")) {
    throw new ForbiddenError("Badge rewards are posted by the server.");
  }
  const amount = e.record.getFloat("amount");
  if (!Number.isFinite(amount) || amount === 0) throw new BadRequestError("Enter a non-zero amount.");
  const app = e.app;
  app.runInTransaction((tx) => {
    if (amount > 0) {
      const user = tx.findRecordById("users", e.record.getString("user"));
      require(`${__hooks}/lib/gritBankCap.js`).requireCreditRoom(tx, user, amount);
    }
    e.app = tx;
    try { e.next(); } finally { e.app = app; }
  });
}, "currency_transactions");

// ── spend_requests create (API): sanitize + price screen time ────────────────
// The client's amount/status aren't trusted: a new request is always pending
// with a positive amount, and a screen-time request is priced here from the
// household rate. Mirrors packages/shared/src/screenTime.ts.
onRecordCreateRequest((e) => {
  const r = e.record;
  r.set("status", "pending");
  r.set("resolved_at", "");
  r.set("resolved_by", "");

  const minutes = r.get("screen_minutes");
  if (minutes) {
    if ([15, 30, 45, 60].indexOf(minutes) === -1) {
      throw new BadRequestError("Screen time comes in 15, 30, 45, or 60 minutes.");
    }
    const child = e.app.findRecordById("users", r.getString("child"));
    const household = e.app.findRecordById("households", child.getString("household"));
    const rate = household.getFloat("screen_rate") > 0 ? household.getFloat("screen_rate") : 1;
    r.set("amount", Math.ceil(minutes * rate));
  } else if (!(r.getFloat("amount") > 0)) {
    throw new BadRequestError("Spend amount must be positive.");
  }
  e.next();
}, "spend_requests");

// Serialize new reservations with transfers against the same write transaction.
onRecordCreate((e) => {
  if (e.record.getString("status") !== "pending") { e.next(); return; }
  const app = e.app;
  app.runInTransaction((tx) => {
    const child = tx.findRecordById("users", e.record.getString("child"));
    const { available, reserved } = require(`${__hooks}/lib/gritBalance.js`).availableGrit(tx, child);
    if (available < e.record.getFloat("amount")) {
      throw new BadRequestError(
        "Not enough balance: you have " + Math.max(available, 0) + " available" +
          (reserved > 0 ? " (" + reserved + " already requested)." : "."),
      );
    }
    e.app = tx;
    try { e.next(); } finally { e.app = app; }
  });
}, "spend_requests");

// ── assignments → approved: pay the chore (bucks, screen time, or both) ──────
// Grit earnings snapshot the payout here; minute earnings are recorded inside
// the assignment transaction by lib/timeBank.js. Later chore edits rewrite neither.
onRecordAfterUpdateSuccess((e) => {
  const becameApproved =
    e.record.getString("status") === "approved" &&
    e.record.original().getString("status") !== "approved";
  if (becameApproved) {
    const chore = e.app.findRecordById("chores", e.record.getString("chore"));
    const percent = e.record.getFloat("credit_percent") || 100;
    const pay = require(`${__hooks}/lib/chorePay.js`).partialPay(chore, percent);
    if (pay.bucks > 0) {
      const tx = new Record(e.app.findCollectionByNameOrId("currency_transactions"));
      tx.set("user", e.record.getString("child"));
      tx.set("amount", pay.bucks);
      tx.set("type", "earn");
      tx.set("reason", "Chore: " + chore.getString("name") + (percent < 100 ? " (" + percent + "% credit)" : ""));
      tx.set("related_assignment", e.record.id);
      e.app.save(tx);
    }
    if (pay.minutes > 0) {
      if (pay.bucks <= 0) {
        // No earn row to trigger the streak check, so run it here.
        const child = e.app.findRecordById("users", e.record.getString("child"));
        const household = e.app.findRecordById("households", child.getString("household"));
        require(`${__hooks}/lib/balanceReactions.js`).refreshStreak(e.app, child, household);
      }
    }
  }
  e.next();
}, "assignments");

// ── assignments → un-approved: compensate what was actually paid ─────────────
// Moving an assignment OUT of approved (parent undo) reverses the net of this
// assignment's own ledger rows (not the chore's current reward, which may have
// been edited since), so the ledger and the status can never drift apart.
// Chores that granted screen time can't reach here (guards.pb.js blocks it).
onRecordAfterUpdateSuccess((e) => {
  const becameUnapproved =
    e.record.original().getString("status") === "approved" &&
    e.record.getString("status") !== "approved";
  if (becameUnapproved) {
    const chore = e.app.findRecordById("chores", e.record.getString("chore"));
    const rows = e.app.findRecordsByFilter(
      "currency_transactions",
      "related_assignment = {:a}",
      "",
      0,
      0,
      { a: e.record.id },
    );
    let net = 0;
    for (const r of rows) net += r.getFloat("amount");
    if (net !== 0) {
      const tx = new Record(e.app.findCollectionByNameOrId("currency_transactions"));
      tx.set("user", e.record.getString("child"));
      tx.set("amount", -net);
      tx.set("type", "manual_adjustment");
      tx.set("reason", "Reversal: " + chore.getString("name"));
      tx.set("related_assignment", e.record.id);
      e.app.save(tx);
    }
  }
  e.next();
}, "assignments");

// Approve and deduct in one transaction so a concurrent transfer cannot
// spend the same balance between approval and the ledger debit.
onRecordUpdate((e) => {
  const becameApproved = e.record.getString("status") === "approved" &&
    e.record.original().getString("status") !== "approved";
  if (!becameApproved) { e.next(); return; }
  const app = e.app;
  app.runInTransaction((tx) => {
    const current = tx.findRecordById("spend_requests", e.record.id);
    if (current.getString("status") !== e.record.original().getString("status")) {
      throw new BadRequestError("This purchase changed. Refresh and try again.");
    }
    const child = tx.findRecordById("users", e.record.getString("child"));
    const amount = e.record.getFloat("amount");
    if (child.getFloat("balance") < amount) {
      throw new BadRequestError("Insufficient balance to approve this spend request.");
    }
    e.app = tx;
    try {
      e.next();
      const debit = new Record(tx.findCollectionByNameOrId("currency_transactions"));
      debit.set("user", child.id);
      debit.set("amount", -amount);
      debit.set("type", "spend");
      debit.set("reason", e.record.getString("description"));
      debit.set("related_spend_request", e.record.id);
      tx.save(debit);
    } finally { e.app = app; }
  });
}, "spend_requests");
