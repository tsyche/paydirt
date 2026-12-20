onRecordCreate((e) => {
  e.record.set("added_chore", "");
  e.record.set("added_at", "");
  e.next();
}, "chore_proposals");

onRecordUpdate((e) => {
  const app = e.app;
  app.runInTransaction((tx) => {
    const row = e.record;
    const current = tx.findRecordById("chore_proposals", row.id);
    for (const field of ["child", "household"]) row.set(field, current.getString(field));
    const choreId = row.getString("added_chore");
    if (current.getString("added_at") && row.getString("status") !== "approved") {
      throw new BadRequestError("This suggestion has already been added.");
    }
    const approving = current.getString("status") === "pending" && row.getString("status") === "approved";
    row.set("added_chore", current.getString("added_chore"));
    row.set("added_at", current.getString("added_at"));
    const evidence = require(__hooks + "/lib/badgeEvidence.js");
    const child = row.getString("child");
    if (approving && choreId) {
      const chore = tx.findRecordById("chores", choreId);
      const [assignment] = tx.findRecordsByFilter("assignments", "chore = {:chore} && child = {:child}", "", 1, 0, { chore: choreId, child });
      if (!assignment || chore.getString("household") !== row.getString("household") ||
        evidence.time(chore.getString("created")) < evidence.time(current.getString("created"))) {
        throw new BadRequestError("Link the new chore added for this suggestion.");
      }
      row.set("added_chore", choreId);
      row.set("added_at", new Date().toISOString());
    }
    e.app = tx;
    try {
      e.next();
      if (approving && choreId) {
        require(__hooks + "/lib/badges.js").recordEarned(tx, child, "inventor", evidence.inventions(tx, child).length, 0, "", row.getString("added_at"));
      }
    } finally { e.app = app; }
  });
}, "chore_proposals");

onRecordCreate((e) => {
  e.record.set("fulfilled_at", "");
  e.next();
}, "spend_requests");

onRecordUpdateRequest((e) => {
  e.record.set("fulfilled_at", e.record.original().getString("fulfilled_at"));
  e.next();
}, "spend_requests");

onRecordUpdate((e) => {
  const row = e.record;
  const status = row.getString("grant_status");
  const delivered = row.getInt("screen_minutes") > 0 && (status === "manual_done" ||
    (status === "granted" && row.getInt("grant_delivered_seconds") >= row.getInt("screen_minutes") * 60));
  if (row.getString("status") !== "approved" || !delivered || row.original().getString("fulfilled_at")) {
    e.next();
    return;
  }
  const app = e.app;
  app.runInTransaction((tx) => {
    const current = tx.findRecordById("spend_requests", row.id);
    const date = current.getString("fulfilled_at") || new Date().toISOString();
    row.set("fulfilled_at", date);
    e.app = tx;
    try {
      e.next();
      if (!current.getString("fulfilled_at")) require(__hooks + "/lib/badgeEvidence.js").awardSpend(tx, row);
    } finally { e.app = app; }
  });
}, "spend_requests");

routerAdd("POST", "/api/paydirt/spend-requests/{id}/fulfill", (e) => {
  if (e.auth.getString("role") !== "parent") throw new ForbiddenError("Only parents can confirm delivery.");
  e.app.runInTransaction((tx) => {
    const row = tx.findRecordById("spend_requests", e.request.pathValue("id"));
    const child = tx.findRecordById("users", row.getString("child"));
    if (!e.auth.getString("household") || child.getString("household") !== e.auth.getString("household")) throw new ForbiddenError("This purchase belongs to another household.");
    if (row.getString("status") !== "approved" || row.getInt("screen_minutes")) throw new BadRequestError("Confirm a delivered goods purchase after approval.");
    if (row.getString("fulfilled_at")) return;
    row.set("fulfilled_at", new Date().toISOString());
    tx.save(row);
    require(__hooks + "/lib/badgeEvidence.js").awardSpend(tx, row);
  });
  return e.json(200, { fulfilled: true });
}, $apis.requireAuth());
