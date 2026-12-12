migrate((app) => {
  const messages = app.findCollectionByNameOrId("chore_messages");
  messages.fields.add(new FileField({
    name: "denial_photos", protected: true, maxSelect: 3, maxSize: 5 * 1024 * 1024,
    mimeTypes: ["image/jpeg", "image/png", "image/webp"],
  }));
  app.save(messages);
}, (app) => {
  const messages = app.findCollectionByNameOrId("chore_messages");
  messages.fields.removeByName("denial_photos");
  app.save(messages);
});
