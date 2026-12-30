migrate((app) => {
  const households = app.findCollectionByNameOrId("households");
  households.fields.add(new BoolField({ name: "kids_see_heatmaps" }));
  app.save(households);
}, (app) => {
  const households = app.findCollectionByNameOrId("households");
  households.fields.removeByName("kids_see_heatmaps");
  app.save(households);
});
