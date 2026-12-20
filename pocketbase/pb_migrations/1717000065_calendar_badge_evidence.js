migrate((app) => {
  const assignments = app.findCollectionByNameOrId("assignments");
  assignments.fields.add(new TextField({ name: "badge_submission_day" }));
  assignments.fields.add(new BoolField({ name: "badge_weekend_due" }));
  assignments.fields.add(new BoolField({ name: "badge_all_clear" }));
  app.save(assignments);
}, (app) => {
  const assignments = app.findCollectionByNameOrId("assignments");
  for (const field of ["badge_submission_day", "badge_weekend_due", "badge_all_clear"]) assignments.fields.removeByName(field);
  app.save(assignments);
});
