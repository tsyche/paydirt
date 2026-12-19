migrate((app) => {
  const assignments = app.findCollectionByNameOrId("assignments");
  assignments.fields.add(new BoolField({ name: "badge_race_win" }));
  assignments.fields.add(new BoolField({ name: "badge_required_photo" }));
  app.save(assignments);
}, (app) => {
  const assignments = app.findCollectionByNameOrId("assignments");
  assignments.fields.removeByName("badge_race_win");
  assignments.fields.removeByName("badge_required_photo");
  app.save(assignments);
});
