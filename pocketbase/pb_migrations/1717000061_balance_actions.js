migrate((app) => {
  const kudos = app.findCollectionByNameOrId("kudos");
  kudos.fields.getByName("bucks").min = 0;
  kudos.fields.getByName("bucks").required = false;
  kudos.fields.add(new NumberField({ name: "minutes", min: 0, max: 120, onlyInt: true }));
  kudos.fields.add(new TextField({ name: "request_key", max: 100 }));
  kudos.addIndex("idx_kudos_request", true, "given_by, request_key", "request_key != ''");
  app.save(kudos);
  const grants = app.findCollectionByNameOrId("time_grants");
  grants.fields.add(new RelationField({ name: "related_kudos", collectionId: kudos.id, maxSelect: 1 }));
  app.save(grants);
  const ledger = app.findCollectionByNameOrId("time_ledger");
  ledger.fields.getByName("kind").values.push("deduct");
  ledger.fields.add(new TextField({ name: "reason", max: 500 }));
  app.save(ledger);
}, (app) => {
  if (app.findRecordsByFilter("kudos", "bucks < 1 || minutes > 0", "", 1).length ||
      app.findRecordsByFilter("time_ledger", "kind = 'deduct'", "", 1).length) {
    throw new Error("Preserve recorded awards and time deductions before rolling back.");
  }
  const ledger = app.findCollectionByNameOrId("time_ledger");
  ledger.fields.getByName("kind").values = ["earn", "reserve", "redeem", "release"];
  ledger.fields.removeByName("reason");
  app.save(ledger);
  const grants = app.findCollectionByNameOrId("time_grants");
  grants.fields.removeByName("related_kudos");
  app.save(grants);
  const kudos = app.findCollectionByNameOrId("kudos");
  kudos.removeIndex("idx_kudos_request");
  kudos.fields.removeByName("request_key");
  kudos.fields.removeByName("minutes");
  kudos.fields.getByName("bucks").min = 1;
  kudos.fields.getByName("bucks").required = true;
  app.save(kudos);
});
