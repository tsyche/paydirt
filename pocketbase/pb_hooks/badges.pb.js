onRecordAfterUpdateSuccess((e) => {
  if (e.record.getString("status") === "approved" && e.record.original().getString("status") !== "approved") {
    const child = e.record.getString("child");
    const rows = e.app.findRecordsByFilter("assignments", "child = {:child} && status = 'approved'", "", 50, 0, { child });
    require(`${__hooks}/lib/badges.js`).recordEarned(e.app, child, "approved", rows.length);
  }
  e.next();
}, "assignments");

onRecordAfterCreateSuccess((e) => {
  e.next();
  if (!e.record.getBool("achieved")) return;
  const child = e.record.getString("child");
  const rows = e.app.findRecordsByFilter("savings_goals", "child = {:child} && achieved = true", "", 3, 0, { child });
  require(`${__hooks}/lib/badges.js`).recordEarned(e.app, child, "goals", rows.length);
}, "savings_goals");

onRecordAfterUpdateSuccess((e) => {
  e.next();
  if (!e.record.getBool("achieved") || e.record.original().getBool("achieved")) return;
  const child = e.record.getString("child");
  const rows = e.app.findRecordsByFilter("savings_goals", "child = {:child} && achieved = true", "", 3, 0, { child });
  require(`${__hooks}/lib/badges.js`).recordEarned(e.app, child, "goals", rows.length);
}, "savings_goals");
