migrate((app) => {
  const chores = app.findCollectionByNameOrId("chores");
  const users = app.findCollectionByNameOrId("users");
  chores.fields.add(new RelationField({ name: "stopped_kids", collectionId: users.id, maxSelect: 99 }));
  app.save(chores);
}, (app) => {
  const chores = app.findCollectionByNameOrId("chores");
  chores.fields.removeByName("stopped_kids");
  app.save(chores);
});
