function requestItem(app, auth, input) {
  const role = auth.getString("role");
  const household = auth.getString("household");
  if (!household || (role !== "parent" && role !== "child")) throw new ForbiddenError("Join a household to use its shopping list.");
  const name = typeof input === "string" ? input.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > 80) throw new BadRequestError("Enter an item name of up to 80 characters.");
  const key = name.toLowerCase();
  const [existing] = app.findRecordsByFilter("shopping_items", "household = {:household} && name_key = {:key} && status = 'requested'", "", 1, 0, { household, key });
  if (existing) {
    const requesters = existing.getStringSlice("requested_by");
    if (!requesters.includes(auth.id)) {
      existing.set("requested_by", [...requesters, auth.id]);
      app.save(existing);
    }
    return existing.id;
  }
  if (role === "child") {
    const since = new Date(Date.now() - 86400_000).toISOString().replace("T", " ");
    const recent = app.findRecordsByFilter("shopping_items", "created_by = {:id} && created >= {:since}", "", 10, 0, { id: auth.id, since });
    if (recent.length >= 10) throw new ApiError(429, "You can add up to 10 new items in 24 hours.");
  }
  const row = new Record(app.findCollectionByNameOrId("shopping_items"));
  row.set("household", household);
  row.set("name", name);
  row.set("name_key", key);
  row.set("status", "requested");
  row.set("created_by", auth.id);
  row.set("requested_by", [auth.id]);
  row.set("notify_parents", role === "child");
  app.save(row);
  return row.id;
}

function resolveItem(app, auth, id, status) {
  if (auth.getString("role") !== "parent") throw new ForbiddenError("Only parents can resolve shopping requests.");
  if (status !== "bought" && status !== "dismissed") throw new BadRequestError("Choose Bought or Dismiss.");
  const { logToInbox, pushUserRecord } = require(`${__hooks}/lib/ntfy.js`);
  const notifications = [];
  app.runInTransaction((tx) => {
    const row = tx.findRecordById("shopping_items", id);
    const household = row.getString("household");
    if (!household || auth.getString("household") !== household) throw new ForbiddenError("This item belongs to another household.");
    if (row.getString("status") === status) return;
    if (row.getString("status") !== "requested") throw new BadRequestError("This item has already been resolved.");
    row.set("status", status);
    row.set("resolved_by", auth.id);
    row.set("resolved_at", new Date().toISOString());
    row.set("notify_parents", false);
    tx.save(row);
    if (status !== "bought") return;
    for (const userId of row.getStringSlice("requested_by")) {
      const [user] = tx.findRecordsByFilter("users", "id = {:id} && household = {:household} && role = 'child'", "", 1, 0, { id: userId, household });
      if (!user) continue;
      const body = `${row.getString("name")} was bought.`;
      const inboxId = logToInbox(tx, user.id, "Shopping update", body, "shopping_bought", `shopping:${id}`);
      if (!inboxId) throw new Error("Could not save the shopping notification.");
      notifications.push({ user, body, inboxId });
    }
  });
  for (const { user, body, inboxId } of notifications) {
    pushUserRecord(app, user, "Shopping update", body, "shopping_bought", inboxId);
  }
}

function notifyShoppingParents(app, household) {
  const { logToInbox, pushUserRecord } = require(`${__hooks}/lib/ntfy.js`);
  const notifications = [];
  const title = "Shopping list updated";
  let body;
  app.runInTransaction((tx) => {
    const items = tx.findRecordsByFilter("shopping_items", "household = {:id} && status = 'requested' && notify_parents = true", "created", 0, 0, { id: household.id });
    if (!items.length) return;
    const names = items.slice(0, 5).map((item) => item.getString("name"));
    body = `${names.join(", ")}${items.length > names.length ? ` and ${items.length - names.length} more` : ""}`;
    const parents = tx.findRecordsByFilter("users", "household = {:id} && role = 'parent'", "", 0, 0, { id: household.id });
    for (const user of parents) {
      const inboxId = logToInbox(tx, user.id, title, body, "shopping_requested");
      if (!inboxId) throw new Error("Could not save the shopping notification.");
      notifications.push({ user, inboxId });
    }
    for (const item of items) {
      item.set("notify_parents", false);
      tx.save(item);
    }
  });
  for (const { user, inboxId } of notifications) {
    pushUserRecord(app, user, title, body, "shopping_requested", inboxId);
  }
}

module.exports = { requestItem, resolveItem, notifyShoppingParents };
