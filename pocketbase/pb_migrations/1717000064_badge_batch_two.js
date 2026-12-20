migrate((app) => {
  const assignments = app.findCollectionByNameOrId("assignments");
  assignments.fields.add(new BoolField({ name: "badge_early_bird" }));
  assignments.fields.add(new BoolField({ name: "badge_requested_help" }));
  app.save(assignments);
  const proposals = app.findCollectionByNameOrId("chore_proposals");
  proposals.fields.add(new RelationField({ name: "added_chore", collectionId: app.findCollectionByNameOrId("chores").id, maxSelect: 1 }));
  proposals.fields.add(new DateField({ name: "added_at" }));
  proposals.addIndex("idx_proposal_added_chore", true, "added_chore", "added_chore != ''");
  app.save(proposals);
  const spends = app.findCollectionByNameOrId("spend_requests");
  spends.fields.add(new DateField({ name: "fulfilled_at" }));
  app.save(spends);
}, (app) => {
  const assignments = app.findCollectionByNameOrId("assignments");
  assignments.fields.removeByName("badge_early_bird");
  assignments.fields.removeByName("badge_requested_help");
  app.save(assignments);
  const proposals = app.findCollectionByNameOrId("chore_proposals");
  proposals.removeIndex("idx_proposal_added_chore");
  proposals.fields.removeByName("added_chore");
  proposals.fields.removeByName("added_at");
  app.save(proposals);
  const spends = app.findCollectionByNameOrId("spend_requests");
  spends.fields.removeByName("fulfilled_at");
  app.save(spends);
});
