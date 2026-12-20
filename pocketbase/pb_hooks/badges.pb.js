onRecordCreate((e) => {
  require(__hooks + "/lib/badgeGoals.js").createGoal(e);
}, "savings_goals");

onRecordUpdate((e) => {
  require(__hooks + "/lib/badgeGoals.js").saveGoal(e);
}, "savings_goals");

onRecordCreateRequest((e) => {
  require(__hooks + "/lib/badgeGoals.js").protectRequest(e);
}, "savings_goals");

onRecordUpdateRequest((e) => {
  require(__hooks + "/lib/badgeGoals.js").protectRequest(e);
}, "savings_goals");

cronAdd("paydirt_goal_badges", "*/10 * * * *", () => {
  require(__hooks + "/lib/badgeGoals.js").tick($app, new Date());
});

routerAdd("POST", "/api/badge-rewards/repair", (e) => {
  if ($os.getenv("PAYDIRT_BADGE_REPAIR") !== "1") throw new NotFoundError();
  return e.json(200, require(__hooks + "/lib/badgeRepair.js").repair(e.app, e.requestInfo().body));
}, $apis.requireSuperuserAuth());
