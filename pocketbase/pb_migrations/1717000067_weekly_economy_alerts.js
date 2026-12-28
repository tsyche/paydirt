migrate((app) => {
  const households = app.findCollectionByNameOrId("households");
  households.fields.add(new NumberField({ name: "weekly_potential_alert_dollars", min: 0 }));
  households.fields.add(new NumberField({ name: "weekly_earned_alert_dollars", min: 0 }));
  households.fields.add(new NumberField({ name: "weekly_screen_alert_minutes", min: 0, onlyInt: true }));
  app.save(households);

  const users = app.findCollectionByNameOrId("users");
  app.save(new Collection({
    type: "base",
    name: "economy_alert_markers",
    fields: [
      { name: "child", type: "relation", required: true, maxSelect: 1, collectionId: users.id, cascadeDelete: true },
      { name: "week", type: "text", required: true, max: 10 },
      { name: "kind", type: "select", required: true, maxSelect: 1, values: ["potential", "earned", "screen"] },
      { name: "push_pending", type: "bool" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_economy_alert_week ON economy_alert_markers (child, week, kind)"],
  }));
}, (app) => {
  app.delete(app.findCollectionByNameOrId("economy_alert_markers"));
  const households = app.findCollectionByNameOrId("households");
  for (const field of ["weekly_potential_alert_dollars", "weekly_earned_alert_dollars", "weekly_screen_alert_minutes"]) {
    households.fields.removeByName(field);
  }
  app.save(households);
});
