onRecordCreateRequest((e) => {
  if (!e.hasSuperuserAuth()) require(`${__hooks}/lib/goalTargets.js`).saveGoalTarget(e);
  e.next();
}, "savings_goals");

onRecordUpdateRequest((e) => {
  if (!e.hasSuperuserAuth()) require(`${__hooks}/lib/goalTargets.js`).saveGoalTarget(e, e.record.original());
  e.next();
}, "savings_goals");
