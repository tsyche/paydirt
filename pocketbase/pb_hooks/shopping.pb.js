routerAdd("POST", "/api/paydirt/shopping-items", (e) => {
  const body = e.requestInfo().body;
  let id;
  e.app.runInTransaction((tx) => {
    id = require(`${__hooks}/lib/shopping.js`).requestItem(tx, e.auth, body.name);
  });
  return e.json(200, { id });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

routerAdd("POST", "/api/paydirt/shopping-items/{id}/resolve", (e) => {
  const body = e.requestInfo().body;
  require(`${__hooks}/lib/shopping.js`).resolveItem(e.app, e.auth, e.request.pathValue("id"), body.status);
  return e.json(200, { ok: true });
}, $apis.requireAuth("users"), $apis.bodyLimit(4096));

routerAdd("GET", "/api/paydirt/shopping-items/mine", (e) => {
  const household = e.auth.getString("household");
  if (e.auth.getString("role") !== "child" || !household) throw new ForbiddenError("Only kids can open their personal requests.");
  const items = e.app.findRecordsByFilter("shopping_items", "household = {:household}", "-updated", 0, 0, { household })
    .filter((item) => item.getStringSlice("requested_by").includes(e.auth.id));
  return e.json(200, items.map((item) => ({
    id: item.id,
    name: item.getString("name"),
    name_key: item.getString("name_key"),
    status: item.getString("status"),
    created: item.getString("created"),
    updated: item.getString("updated"),
  })));
}, $apis.requireAuth("users"));
