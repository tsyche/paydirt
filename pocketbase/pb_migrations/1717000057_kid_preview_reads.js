/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  for (const name of ["archives", "inbox"]) {
    const collection = app.findCollectionByNameOrId(name);
    const read = `(${collection.listRule}) || (@request.auth.role = 'parent' && @request.auth.household != '' && user.role = 'child' && user.household = @request.auth.household)`;
    collection.listRule = read;
    collection.viewRule = read;
    app.save(collection);
  }
}, (app) => {
  for (const name of ["archives", "inbox"]) {
    const collection = app.findCollectionByNameOrId(name);
    const own = name === "inbox" ? "@request.auth.id = user" : "user = @request.auth.id";
    collection.listRule = own;
    collection.viewRule = own;
    app.save(collection);
  }
});
