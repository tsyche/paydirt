migrate((app) => {
  const badges = app.findCollectionByNameOrId("earned_badges");
  badges.fields.add(new NumberField({ name: "reward_minutes", onlyInt: true, min: 0 }));
  app.save(badges);
  const grit = app.findCollectionByNameOrId("currency_transactions");
  grit.fields.add(new TextField({ name: "badge_key" }));
  grit.fields.add(new BoolField({ name: "badge_backfill" }));
  grit.addIndex("idx_grit_badge_key", true, "user, badge_key", "badge_key != ''");
  app.save(grit);
  const time = app.findCollectionByNameOrId("time_ledger");
  time.fields.getByName("kind").values.push("badge");
  app.save(time);
}, (app) => {
  if (app.findRecordsByFilter("currency_transactions", "badge_key != ''", "", 1).length ||
      app.findRecordsByFilter("time_ledger", "kind = 'badge'", "", 1).length) {
    throw new Error("Preserve badge rewards before rolling back.");
  }
  const badges = app.findCollectionByNameOrId("earned_badges");
  badges.fields.removeByName("reward_minutes");
  app.save(badges);
  const grit = app.findCollectionByNameOrId("currency_transactions");
  grit.removeIndex("idx_grit_badge_key");
  grit.fields.removeByName("badge_key");
  grit.fields.removeByName("badge_backfill");
  app.save(grit);
  const time = app.findCollectionByNameOrId("time_ledger");
  const kind = time.fields.getByName("kind");
  kind.values = kind.values.filter((value) => value !== "badge");
  app.save(time);
});
