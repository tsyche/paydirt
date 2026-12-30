/// <reference path="../pb_data/types.d.ts" />

routerAdd("GET", "/api/paydirt/sibling-activity/{child}", (e) => {
  return e.json(200, require(__hooks + "/lib/activity.js").siblingActivity(
    e.app, e.auth, e.request.pathValue("child"), e.requestInfo().query,
  ));
}, $apis.requireAuth("users"));
