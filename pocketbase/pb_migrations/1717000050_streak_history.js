migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  const read = "@request.auth.id = child || (@request.auth.role = 'parent' && @request.auth.household = child.household)";
  const collection = new Collection({
    type: "base",
    name: "streak_history",
    listRule: read,
    viewRule: read,
    fields: [
      { name: "child", type: "relation", required: true, maxSelect: 1, collectionId: users.id, cascadeDelete: true },
      { name: "first_day", type: "text", required: true },
      { name: "last_day", type: "text", required: true },
      { name: "days", type: "number", required: true },
      { name: "milestones", type: "json" },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_streak_history_child_day ON streak_history (child, first_day)"],
  });
  app.save(collection);
  const kids = app.findRecordsByFilter("users", "role = 'child'", "", 0, 0, {});
  for (const kid of kids) {
    const child = kid.id;
    const household = app.findRecordById("households", kid.getString("household"));
    const timezone = new Timezone(household.getString("grant_timezone") || "America/Los_Angeles");
    const currency = household.getString("currency_name") || "Grit";
    const dayOf = (record) => new DateTime(record.getString("created")).time().in(timezone).format("2006-01-02");
    const grit = app.findRecordsByFilter("currency_transactions", "user = {:child} && type = 'earn'", "", 0, 0, { child });
    const time = app.findRecordsByFilter("time_ledger", "child = {:child} && kind = 'earn'", "", 0, 0, { child });
    const legacy = app.findRecordsByFilter("time_grants", "child = {:child} && assignment != '' && redemption = ''", "", 0, 0, { child });
    const dates = [...new Set([...grit, ...time, ...legacy].map(dayOf))].sort();
    const bonuses = app.findRecordsByFilter("currency_transactions", "user = {:child} && reason ~ 'Streak bonus:'", "created", 0, 0, { child });
    const awards = new Map();
    for (const bonus of bonuses) {
      const match = /^Streak bonus: (3|7|14|30) days/.exec(bonus.getString("reason"));
      if (match) awards.set(`${dayOf(bonus)}:${match[1]}`, bonus.getFloat("amount"));
    }
    let start = 0;
    for (let end = 0; end < dates.length; end++) {
      if (Date.parse(dates[end + 1]) - Date.parse(dates[end]) === 86400000) continue;
      const row = new Record(collection);
      row.set("child", child);
      row.set("first_day", dates[start]);
      row.set("last_day", dates[end]);
      row.set("days", end - start + 1);
      const milestones = {};
      for (const days of [3, 7, 14, 30]) {
        if (start + days - 1 > end) continue;
        const amount = awards.get(`${dates[start + days - 1]}:${days}`);
        if (amount !== undefined) milestones[days] = { amount, currency };
      }
      row.set("milestones", JSON.stringify(milestones));
      app.save(row);
      start = end + 1;
    }
  }
}, (app) => app.delete(app.findCollectionByNameOrId("streak_history")));
