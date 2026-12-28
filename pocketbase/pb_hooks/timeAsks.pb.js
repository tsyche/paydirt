/// <reference path="../pb_data/types.d.ts" />

routerAdd("POST", "/api/paydirt/time-asks", (e) => {
  const timeAsks = require(__hooks + "/lib/timeAsks.js");
  const { row, notices } = timeAsks.ask(e.app, e.auth, e.requestInfo().body.note);
  timeAsks.sendNotices(e.app, notices);
  return e.json(201, row.publicExport());
}, $apis.requireAuth());

routerAdd("GET", "/api/paydirt/time-asks/suggestions/{child}", (e) => {
  const items = require(__hooks + "/lib/timeAsks.js").suggestions(e.app, e.auth, e.request.pathValue("child"));
  return e.json(200, items);
}, $apis.requireAuth());

routerAdd("POST", "/api/paydirt/time-asks/{id}/offer", (e) => {
  const { chore, minutes } = e.requestInfo().body;
  const timeAsks = require(__hooks + "/lib/timeAsks.js");
  const { row, notices, cleared } = timeAsks.offer(e.app, e.auth, e.request.pathValue("id"), chore, minutes);
  timeAsks.sendNotices(e.app, notices, cleared);
  return e.json(200, row.publicExport());
}, $apis.requireAuth());

routerAdd("POST", "/api/paydirt/time-asks/{id}/deny", (e) => {
  const reason = e.requestInfo().body.reason;
  const timeAsks = require(__hooks + "/lib/timeAsks.js");
  const { row, notices, cleared } = timeAsks.deny(e.app, e.auth, e.request.pathValue("id"), reason);
  timeAsks.sendNotices(e.app, notices, cleared);
  return e.json(200, row.publicExport());
}, $apis.requireAuth());

routerAdd("POST", "/api/paydirt/time-asks/nudge", (e) => {
  const { child, chore, minutes } = e.requestInfo().body;
  const timeAsks = require(__hooks + "/lib/timeAsks.js");
  const { row, notices } = timeAsks.nudge(e.app, e.auth, child, chore, minutes);
  timeAsks.sendNotices(e.app, notices);
  return e.json(201, row.publicExport());
}, $apis.requireAuth());

onRecordCreateRequest((e) => {
  const { ASSIGNMENT_FIELDS } = require(__hooks + "/lib/timeAsks.js");
  if (ASSIGNMENT_FIELDS.some((field) => !["", "0"].includes(e.record.getString(field)))) {
    throw new ForbiddenError("Bonus terms are set when a parent sends an offer.");
  }
  e.next();
}, "assignments");

onRecordUpdateRequest((e) => {
  const previous = e.record.original();
  const { ASSIGNMENT_FIELDS } = require(__hooks + "/lib/timeAsks.js");
  if (ASSIGNMENT_FIELDS.some((field) => e.record.getString(field) !== previous.getString(field))) {
    throw new ForbiddenError("Bonus terms cannot change after an offer is made.");
  }
  e.next();
}, "assignments");
