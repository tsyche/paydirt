/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const households = app.findCollectionByNameOrId("households");
  households.fields.add(new NumberField({ name: "time_bank_cap_minutes", onlyInt: true, min: 15, max: Number.MAX_SAFE_INTEGER }));
  app.save(households);

  const ledger = app.findCollectionByNameOrId("time_ledger");
  const minutes = ledger.fields.getByName("minutes");
  minutes.required = false;
  minutes.min = 0;
  ledger.fields.add(new NumberField({ name: "capped_minutes", onlyInt: true, min: 0 }));
  app.save(ledger);
}, (app) => {
  if (app.findRecordsByFilter("time_ledger", "capped_minutes > 0", "", 1).length) {
    throw new Error("The time bank contains capped earnings. Preserve their history before rolling back.");
  }
  const ledger = app.findCollectionByNameOrId("time_ledger");
  const minutes = ledger.fields.getByName("minutes");
  minutes.required = true;
  minutes.min = 1;
  ledger.fields.removeByName("capped_minutes");
  app.save(ledger);

  const households = app.findCollectionByNameOrId("households");
  households.fields.removeByName("time_bank_cap_minutes");
  app.save(households);
});
