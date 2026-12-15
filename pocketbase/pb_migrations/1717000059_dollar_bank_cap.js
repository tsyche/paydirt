migrate((app) => {
  const ledger = app.findCollectionByNameOrId("currency_transactions");
  ledger.fields.getByName("amount").required = false;
  ledger.fields.add(new NumberField({ name: "capped_amount", min: 0 }));
  app.save(ledger);
}, (app) => {
  if (app.findRecordsByFilter("currency_transactions", "capped_amount > 0", "", 1).length) {
    throw new Error("Preserve capped earnings before rolling back the bank cap.");
  }
  const ledger = app.findCollectionByNameOrId("currency_transactions");
  ledger.fields.getByName("amount").required = true;
  ledger.fields.removeByName("capped_amount");
  app.save(ledger);
});
