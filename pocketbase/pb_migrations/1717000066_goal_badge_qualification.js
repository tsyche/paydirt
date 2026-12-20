migrate((app) => {
  const goals = app.findCollectionByNameOrId("savings_goals");
  goals.fields.add(new NumberField({ name: "badge_saved_grit", min: 0 }));
  for (const name of ["badge_started_at", "badge_ready_at", "badge_qualified_at"]) goals.fields.add(new DateField({ name }));
  app.save(goals);
  const ledger = app.findCollectionByNameOrId("currency_transactions");
  ledger.fields.add(new TextField({ name: "badge_goal_key", hidden: true }));
  ledger.fields.add(new NumberField({ name: "badge_goal_amount", min: 0, hidden: true }));
  app.save(ledger);
  app.save(new Collection({ type: "base", name: "goal_badge_completions", fields: [
    { name: "goal_key", type: "text", required: true },
    { name: "child", type: "relation", required: true, maxSelect: 1, collectionId: app.findCollectionByNameOrId("users").id, cascadeDelete: true },
    { name: "qualified_at", type: "date", required: true },
  ], indexes: ["CREATE UNIQUE INDEX idx_goal_badge_goal ON goal_badge_completions (goal_key)",
    "CREATE INDEX idx_goal_badge_child ON goal_badge_completions (child, qualified_at)"] }));
  app.db().newQuery("UPDATE savings_goals SET badge_started_at = {:now} WHERE target >= 100")
    .bind({ now: new Date().toISOString().replace("T", " ") }).execute();
}, (app) => {
  const completions = app.findCollectionByNameOrId("goal_badge_completions");
  if (app.findRecordsByFilter("goal_badge_completions", "id != ''", "", 1).length) {
    throw new Error("Preserve qualified savings goals before rolling back.");
  }
  app.delete(completions);
  const ledger = app.findCollectionByNameOrId("currency_transactions");
  for (const name of ["badge_goal_key", "badge_goal_amount"]) ledger.fields.removeByName(name);
  app.save(ledger);
  const goals = app.findCollectionByNameOrId("savings_goals");
  for (const name of ["badge_saved_grit", "badge_started_at", "badge_ready_at", "badge_qualified_at"]) goals.fields.removeByName(name);
  app.save(goals);
});
