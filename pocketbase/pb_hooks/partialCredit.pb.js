/// <reference path="../pb_data/types.d.ts" />
onRecordCreateRequest((e) => {
  e.record.set("credit_percent", 0);
  e.record.set("photo_half_credit", false);
  e.next();
}, "assignments");

onRecordUpdateRequest((e) => {
  const before = e.record.original();
  const approving = before.getString("status") !== "approved" && e.record.getString("status") === "approved";
  const percent = e.record.getFloat("credit_percent");
  if (percent !== before.getFloat("credit_percent") && !approving) {
    throw new ForbiddenError("Credit can only change when approving a chore.");
  }
  if (approving) {
    if (!e.auth || e.auth.getString("role") !== "parent") {
      throw new ForbiddenError("Only parents decide partial credit.");
    }
    const chore = e.app.findRecordById("chores", e.record.getString("chore"));
    e.record.set("credit_percent", require(__hooks + "/lib/chorePay.js").approvalCredit(before, chore, percent || 100));
  }
  e.next();
}, "assignments");
