migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  app.save(new Collection({
    type: "base",
    name: "expiry_warning_markers",
    fields: [
      { name: "child", type: "relation", required: true, maxSelect: 1, collectionId: users.id, cascadeDelete: true },
      { name: "one_day", type: "text", max: 10 },
      { name: "seven_day", type: "text", max: 10 },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_expiry_warning_child ON expiry_warning_markers (child)"],
  }));
}, (app) => app.delete(app.findCollectionByNameOrId("expiry_warning_markers")));
