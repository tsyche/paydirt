migrate((app) => {
  for (const name of ["chores", "chore_templates", "assignments"]) {
    const collection = app.findCollectionByNameOrId(name);
    collection.fields.add(new BoolField({ name: "photo_half_credit" }));
    app.save(collection);
  }
}, (app) => {
  if (app.findRecordsByFilter("assignments", "photo_half_credit = true && status = 'completed'", "", 1, 0, {}).length) {
    throw new Error("Review pending half-credit photo submissions before rolling back.");
  }
  for (const name of ["chores", "chore_templates", "assignments"]) {
    const collection = app.findCollectionByNameOrId(name);
    collection.fields.removeByName("photo_half_credit");
    app.save(collection);
  }
});
