migrate((app) => {
  const households = app.findCollectionByNameOrId("households");
  households.fields.add(new RelationField({
    name: "direct_time_bonus_excluded", collectionId: app.findCollectionByNameOrId("users").id, maxSelect: 100,
  }));
  app.save(households);
}, (app) => {
  const households = app.findCollectionByNameOrId("households");
  households.fields.removeByName("direct_time_bonus_excluded");
  app.save(households);
});
