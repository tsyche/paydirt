/// <reference path="../pb_data/types.d.ts" />

routerAdd("POST", "/api/paydirt/chores/{id}/unassign", (e) => {
  const { stop } = require(__hooks + "/lib/choreOwners.js");
  const chore = stop(e.app, e.auth, e.request.pathValue("id"), e.requestInfo().body.child);
  return e.json(200, chore.publicExport());
}, $apis.requireAuth("users"));

onRecordCreate((e) => {
  const app = e.app;
  app.runInTransaction((tx) => {
    e.app = tx;
    try {
      require(__hooks + "/lib/choreOwners.js").resume(tx, e.record);
      e.next();
    } finally { e.app = app; }
  });
}, "assignments");
