onRecordCreate((e) => {
  require(__hooks + "/lib/badgeGoals.js").saveGoal(e);
}, "savings_goals");

onRecordUpdate((e) => {
  require(__hooks + "/lib/badgeGoals.js").saveGoal(e);
}, "savings_goals");

routerAdd("POST", "/api/badge-rewards/repair", (e) => {
  if ($os.getenv("PAYDIRT_BADGE_REPAIR") !== "1") throw new NotFoundError();
  return e.json(200, require(__hooks + "/lib/badgeRepair.js").repair(e.app, e.requestInfo().body));
}, $apis.requireSuperuserAuth());
