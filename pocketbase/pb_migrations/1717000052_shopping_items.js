migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const households = app.findCollectionByNameOrId("households");
  const read = "@request.auth.role = 'parent' && @request.auth.household = household";
  app.save(new Collection({
    type: "base",
    name: "shopping_items",
    listRule: read,
    viewRule: read,
    fields: [
      { name: "household", type: "relation", required: true, maxSelect: 1, collectionId: households.id, cascadeDelete: true },
      { name: "name", type: "text", required: true, max: 80 },
      { name: "name_key", type: "text", required: true, max: 160 },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["requested", "bought", "dismissed"] },
      { name: "created_by", type: "relation", maxSelect: 1, collectionId: users.id },
      { name: "requested_by", type: "relation", maxSelect: 200, collectionId: users.id },
      { name: "resolved_by", type: "relation", maxSelect: 1, collectionId: users.id },
      { name: "resolved_at", type: "date" },
      { name: "notify_parents", type: "bool" },
      { name: "created", type: "autodate", onCreate: true },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: [
      "CREATE UNIQUE INDEX idx_shopping_open_name ON shopping_items (household, name_key) WHERE status = 'requested'",
      "CREATE INDEX idx_shopping_created_by ON shopping_items (created_by, created)",
    ],
  }));
}, (app) => app.delete(app.findCollectionByNameOrId("shopping_items")));
