/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const goals = app.findCollectionByNameOrId("savings_goals");
  // An empty value preserves legacy goals and goals set with conversion disabled.
  goals.fields.add(new TextField({ name: "target_dollars", max: 24 }));
  goals.fields.add(new NumberField({ name: "target_goods_rate", min: 0 }));
  app.save(goals);
}, (app) => {
  const goals = app.findCollectionByNameOrId("savings_goals");
  goals.fields.removeByName("target_dollars");
  goals.fields.removeByName("target_goods_rate");
  app.save(goals);
});
