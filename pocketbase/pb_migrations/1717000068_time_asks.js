migrate((app) => {
  const households = app.findCollectionByNameOrId("households");
  const users = app.findCollectionByNameOrId("users");
  const assignments = app.findCollectionByNameOrId("assignments");
  households.fields.add(new NumberField({ name: "time_offer_daily_cap_minutes", onlyInt: true, min: 0 }));
  households.fields.add(new BoolField({ name: "time_offer_nudges_enabled" }));
  households.fields.add(new NumberField({ name: "time_offer_nudge_daily_limit", onlyInt: true, min: 0 }));
  app.save(households);
  assignments.fields.add(new NumberField({ name: "time_offer_bonus_minutes", onlyInt: true, min: 0, max: 120 }));
  assignments.fields.add(new SelectField({ name: "time_offer_pay_mode", maxSelect: 1, values: ["bucks", "time", "both"] }));
  assignments.fields.add(new NumberField({ name: "time_offer_bucks", min: 0 }));
  assignments.fields.add(new NumberField({ name: "time_offer_normal_minutes", onlyInt: true, min: 0, max: 120 }));
  assignments.fields.add(new NumberField({ name: "time_offer_awarded_minutes", onlyInt: true, min: 0, max: 120 }));
  assignments.fields.add(new DateField({ name: "time_offer_awarded_at" }));
  const assignmentRead = "@request.auth.household = chore.household && (@request.auth.role = 'parent'" +
    " || @request.auth.id = child || (time_offer_bonus_minutes = 0 && (@request.auth.id = swap_to || chore.household.kids_see_stats = true)))";
  assignments.listRule = assignmentRead;
  assignments.viewRule = assignmentRead;
  assignments.indexes.push("CREATE INDEX idx_time_offer_award ON assignments (child, time_offer_awarded_at) WHERE time_offer_awarded_minutes > 0");
  app.save(assignments);

  const privateRead = "@request.auth.household = household && (@request.auth.id = child || @request.auth.role = 'parent')";
  const asks = new Collection({
    type: "base", name: "time_asks", listRule: privateRead, viewRule: privateRead,
    fields: [
      { name: "household", type: "relation", collectionId: households.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: "child", type: "relation", collectionId: users.id, required: true, maxSelect: 1, cascadeDelete: true },
      { name: "origin", type: "select", required: true, maxSelect: 1, values: ["ask", "nudge"] },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["pending", "offered", "denied"] },
      { name: "note", type: "text", max: 240 },
      { name: "assignment", type: "relation", collectionId: assignments.id, maxSelect: 1 },
      { name: "bonus_minutes", type: "number", onlyInt: true, min: 0, max: 120 },
      { name: "denial_reason", type: "text", max: 80 },
      { name: "resolved_at", type: "date" },
      { name: "resolved_by", type: "relation", collectionId: users.id, maxSelect: 1 },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_one_pending_time_ask ON time_asks (child) WHERE status = 'pending'",
      "CREATE INDEX idx_time_ask_activity ON time_asks (child, origin, created)",
    ],
  });
  asks.fields.add(new AutodateField({ name: "created", onCreate: true }));
  asks.fields.add(new AutodateField({ name: "updated", onCreate: true, onUpdate: true }));
  app.save(asks);
}, (app) => {
  if (app.findRecordsByFilter("time_asks", "id != ''", "", 1).length) {
    throw new Error("Preserve the existing time requests and their reward snapshots before rollback.");
  }
  app.delete(app.findCollectionByNameOrId("time_asks"));
  const assignments = app.findCollectionByNameOrId("assignments");
  assignments.indexes = assignments.indexes.filter((index) => !index.includes("idx_time_offer_award"));
  for (const name of ["time_offer_bonus_minutes", "time_offer_pay_mode", "time_offer_bucks", "time_offer_normal_minutes",
    "time_offer_awarded_minutes", "time_offer_awarded_at"]) assignments.fields.removeByName(name);
  const oldRead = "@request.auth.household = chore.household && (@request.auth.role = 'parent'" +
    " || @request.auth.id = child || @request.auth.id = swap_to || chore.household.kids_see_stats = true)";
  assignments.listRule = oldRead;
  assignments.viewRule = oldRead;
  app.save(assignments);
  const households = app.findCollectionByNameOrId("households");
  for (const name of ["time_offer_daily_cap_minutes", "time_offer_nudges_enabled", "time_offer_nudge_daily_limit"]) {
    households.fields.removeByName(name);
  }
  app.save(households);
});
