/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const ledger = app.findCollectionByNameOrId("currency_transactions");
  ledger.fields.getByName("type").values.push("transfer");
  ledger.fields.add(new TextField({ name: "transfer_key", max: 100 }));
  ledger.fields.add(new TextField({ name: "transfer_recipient", max: 30 }));
  ledger.addIndex("idx_grit_transfer_key", true, "user, transfer_key", "transfer_key != ''");
  app.save(ledger);
}, (app) => {
  if (app.findRecordsByFilter("currency_transactions", "type = 'transfer'", "", 1).length) {
    throw new Error("Keep the transfer schema while the ledger contains Grit transfers.");
  }
  const ledger = app.findCollectionByNameOrId("currency_transactions");
  ledger.removeIndex("idx_grit_transfer_key");
  ledger.fields.removeByName("transfer_key");
  ledger.fields.removeByName("transfer_recipient");
  const type = ledger.fields.getByName("type");
  type.values = type.values.filter((value) => value !== "transfer");
  app.save(ledger);
});
