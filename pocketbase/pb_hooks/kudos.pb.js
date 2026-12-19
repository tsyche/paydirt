/// <reference path="../pb_data/types.d.ts" />

// Parent "Great work" awards. The record is immutable once created, except
// that its own child may acknowledge the one-time celebration. The ledger
// credit is created here rather than by either client, so balance changes stay
// auditable and use a distinct transaction type.

onRecordCreateRequest((e) => {
  const auth = e.auth;
  if (!auth || auth.getString("role") !== "parent") {
    throw new ForbiddenError("Only a parent can give kudos.");
  }

  const child = e.app.findRecordById("users", e.record.getString("child"));
  if (
    child.getString("role") !== "child" ||
    child.getString("household") !== auth.getString("household")
  ) {
    throw new BadRequestError("Kudos must go to a child in your household.");
  }

  const minutes = e.record.getFloat("minutes");
  if (minutes) {
    const time = require(__hooks + "/lib/parentTime.js");
    time.requireTimeAccess(e.app, auth, child);
    time.validateGrantMinutes(minutes);
  }
  const key = e.record.getString("request_key");
  if (key && !/^[a-zA-Z0-9_-]{10,100}$/.test(key)) throw new BadRequestError("Invalid request key.");
  const bucks = e.record.getFloat("bucks");
  if (bucks < 0 || (bucks > 0 && bucks < 1)) throw new BadRequestError("Use zero or at least 1 Grit.");

  // Never trust household, parent, or acknowledgement values from a client.
  e.record.set("household", auth.getString("household"));
  e.record.set("given_by", auth.id);
  e.record.set("reason", e.record.getString("reason").trim());
  e.record.set("seen_at", "");
  e.next();
}, "kudos");

onRecordUpdateRequest((e) => {
  const auth = e.auth;
  const before = e.record.original();
  if (!auth || auth.id !== before.getString("child")) {
    throw new ForbiddenError("Only the awarded child can acknowledge kudos.");
  }

  for (const name of ["household", "child", "given_by", "reason", "request_key"]) {
    if (e.record.getString(name) !== before.getString(name)) {
      throw new ForbiddenError("Kudos awards can't be edited.");
    }
  }
  if (["bucks", "minutes"].some((field) => e.record.getFloat(field) !== before.getFloat(field))) {
    throw new ForbiddenError("Kudos awards can't be edited.");
  }
  if (before.getString("seen_at") || !e.record.getString("seen_at")) {
    throw new ForbiddenError("This kudos award was already acknowledged.");
  }

  // Use the server clock rather than a device-supplied timestamp.
  e.record.set("seen_at", new Date().toISOString());
  e.next();
}, "kudos");

onRecordCreate((e) => {
  const app = e.app;
  app.runInTransaction((db) => {
    e.app = db;
    try {
      const award = e.record;
      const child = db.findRecordById("users", award.getString("child"));
      const bucks = award.getFloat("bucks");
      const minutes = award.getInt("minutes");
      if (bucks) require(`${__hooks}/lib/gritBankCap.js`).requireCreditRoom(db, child, bucks);
      if (minutes) {
        const parent = db.findRecordById("users", award.getString("given_by"));
        require(__hooks + "/lib/parentTime.js").requireTimeAccess(db, parent, child);
      }
      e.next();
      if (bucks) {
        const tx = new Record(db.findCollectionByNameOrId("currency_transactions"));
        tx.set("user", child.id);
        tx.set("amount", bucks);
        tx.set("type", "kudos");
        tx.set("reason", award.getString("reason") ? "Kudos: " + award.getString("reason") : "Kudos");
        tx.set("related_kudos", award.id);
        db.save(tx);
      }
      if (minutes) {
        const grant = new Record(db.findCollectionByNameOrId("time_grants"));
        grant.set("child", child.id);
        grant.set("minutes", minutes);
        grant.set("related_kudos", award.id);
        require(__hooks + "/lib/parentTime.js").prepareGrant(db, grant, award.getString("given_by"),
          award.getString("reason") || "Kudos");
        db.save(grant);
      }
      const days = require(__hooks + "/lib/badgeEvidence.js").kudosDays(db, child.id);
      if (days[days.length - 1]?.id === award.id) {
        require(__hooks + "/lib/badges.js").recordEarned(db, child.id, "kudos", days.length, 0, "", award.getString("created"));
      }
    } finally { e.app = app; }
  });
}, "kudos");

onRecordAfterCreateSuccess((e) => {
  const award = e.record;
  const child = e.app.findRecordById("users", award.getString("child"));
  const household = e.app.findRecordById("households", award.getString("household"));
  const currency = household.getString("currency_name") || "Grit";
  const reason = award.getString("reason");
  const rewards = [];
  if (award.getFloat("bucks")) rewards.push("+" + award.getFloat("bucks") + " " + currency);
  if (award.getInt("minutes")) rewards.push("+" + award.getInt("minutes") + " min");
  const message = [rewards.join(" · "), reason].filter(Boolean).join(": ") || "You received Kudos!";
  const { notifyUser } = require(`${__hooks}/lib/ntfy.js`);
  notifyUser(e.app, child.id, "⭐ Great work!", message, "kudos");
  e.next();
}, "kudos");
