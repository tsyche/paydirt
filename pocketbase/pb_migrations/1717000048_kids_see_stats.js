/// <reference path="../pb_data/types.d.ts" />

// households.kids_see_stats: when true, kids can see siblings' streaks and
// chores. Default (unset/false) limits a kid to their own assignments and swap
// offers made to them. Streak hiding lives in pb_hooks/guards.pb.js.
migrate(
  (app) => {
    const households = app.findCollectionByNameOrId("households");
    households.fields.add(new BoolField({ name: "kids_see_stats" }));
    app.save(households);

    const assignments = app.findCollectionByNameOrId("assignments");
    const rule = "@request.auth.household = chore.household && (@request.auth.role = 'parent'" +
      " || @request.auth.id = child || @request.auth.id = swap_to || chore.household.kids_see_stats = true)";
    assignments.listRule = rule;
    assignments.viewRule = rule;
    app.save(assignments);
  },
  (app) => {
    const assignments = app.findCollectionByNameOrId("assignments");
    assignments.listRule = "@request.auth.household = chore.household";
    assignments.viewRule = "@request.auth.household = chore.household";
    app.save(assignments);

    const households = app.findCollectionByNameOrId("households");
    households.fields.removeByName("kids_see_stats");
    app.save(households);
  },
);
