function append(app, assignment, kind, body, author, key) {
  const latest = app.findRecordsByFilter("chore_messages", "assignment = {:id}", "-sequence", 1, 0, { id: assignment.id });
  const r = new Record(app.findCollectionByNameOrId("chore_messages"));
  r.set("assignment", assignment.id); r.set("child", assignment.getString("child"));
  r.set("kind", kind); r.set("body", body || ""); r.set("request_key", key || "");
  r.set("sequence", latest.length ? latest[0].getInt("sequence") + 1 : 1);
  r.set("author", author ? author.id : "");
  r.set("author_name", author ? author.getString("display_name") : "PayDirt");
  r.set("author_role", author ? author.getString("role") : "system");
  app.save(r); return r;
}
function send(app, auth, id, body, key) {
  body = typeof body === "string" ? body.trim() : "";
  if (!body || body.length > 1000) throw new BadRequestError("Write 1–1,000 characters.");
  if (typeof key !== "string" || !/^[a-zA-Z0-9_-]{10,100}$/.test(key)) throw new BadRequestError("A retry key is required.");
  const assignment = app.findRecordById("assignments", id);
  const chore = app.findRecordById("chores", assignment.getString("chore"));
  const parent = auth.getString("role") === "parent" && auth.getString("household") === chore.getString("household");
  if (!parent && !(auth.getString("role") === "child" && auth.id === assignment.getString("child"))) throw new ForbiddenError("This conversation is private.");
  const previous = app.findRecordsByFilter("chore_messages", "author = {:author} && request_key = {:key}", "", 1, 0, { author: auth.id, key });
  if (previous.length) {
    if (previous[0].getString("body") !== body || previous[0].getString("assignment") !== id) throw new BadRequestError("This retry key belongs to another message.");
    return previous[0];
  }
  // Retry lookup stays above the limit: a lost response never consumes another slot.
  const recent = app.findRecordsByFilter("chore_messages",
    "assignment = {:id} && author = {:author} && kind = 'message' && request_key != '' && created >= {:since}",
    "", 20, 0, { id, author: auth.id, since: new Date(Date.now() - 10 * 60000).toISOString().replace("T", " ") });
  if (recent.length >= 20) {
    throw new ApiError(429, "Too many messages in this chore. Wait up to 10 minutes, then try again. Limit: 20 new messages per person per 10 minutes.");
  }
  return append(app, assignment, "message", body, auth, key);
}
function reviewWithPhotos(e, approving) {
  if (e.auth.getString("role") !== "parent") throw new ForbiddenError("Only parents can review a chore.");
  const body = e.requestInfo().body;
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  const percent = approving ? Number(body.credit_percent) : 0;
  if (approving && (!Number.isInteger(percent) || percent < 1 || percent > 99)) {
    throw new BadRequestError("Partial credit must be between 1 and 99 percent.");
  }
  const photos = e.findUploadedFiles("photos");
  if (reason.length > 1000 || !photos.length || photos.length > 3) throw new BadRequestError("Add one to three photos and a reason of up to 1,000 characters.");
  const id = e.request.pathValue("id");
  let result;
  e.app.runInTransaction((tx) => {
    const assignment = tx.findRecordById("assignments", id);
    const chore = tx.findRecordById("chores", assignment.getString("chore"));
    if (e.auth.getString("household") !== chore.getString("household")) throw new ForbiddenError("This chore belongs to another household.");
    if (assignment.getString("status") !== "completed") throw new BadRequestError("Only submitted chores can be reviewed.");
    const status = approving ? "approved" : "rejected";
    assignment.set("status", status);
    if (approving) {
      const effective = require(__hooks + "/lib/chorePay.js").approvalCredit(assignment, chore, percent);
      assignment.set("credit_percent", effective);
      assignment.set("approved_at", new Date().toISOString());
      assignment.set("needs_help", false);
      assignment.set("approval_comment", reason);
    } else {
      assignment.set("rejection_message", reason);
    }
    assignment.set("thread_actor", e.auth.id);
    assignment.set("submission_note", "");
    tx.save(assignment);
    const [decision] = tx.findRecordsByFilter("chore_messages", "assignment = {:id} && kind = {:status}", "-sequence", 1, 0, { id, status });
    decision.set("denial_photos", photos);
    tx.save(decision);
    result = assignment.publicExport();
    delete result.thread_actor;
  });
  return e.json(200, result);
}

module.exports = { reviewWithPhotos, append, send };
