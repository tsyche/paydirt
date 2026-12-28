/// <reference path="../pb_data/types.d.ts" />

// Authorization guards that the declarative collection rules can't express
// (they depend on the *value* a field is changing to, not just who's asking).
// onRecordUpdateRequest fires only for API requests, so internal hook saves
// (e.app.save) are never blocked by these.

// Requests can load the same completed record before either approval saves.
// Check its current status inside the write transaction so a stale request
// cannot trigger the approval payout a second time.
onRecordUpdate((e) => {
  const before = e.record.original().getString("status");
  const app = e.app;
  app.runInTransaction((tx) => {
    const current = tx.findRecordById("assignments", e.record.id);
    if (current.getString("status") !== before) {
      throw new BadRequestError("This chore changed while you were updating it. Refresh and try again.");
    }
    e.app = tx;
    try {
      const approving = before !== "approved" && e.record.getString("status") === "approved";
      let chore;
      if (approving || e.record.getString("child") !== current.getString("child")) {
        chore = tx.findRecordById("chores", e.record.getString("chore"));
        const child = tx.findRecordById("users", e.record.getString("child"));
        if (child.getString("role") !== "child" || child.getString("household") !== chore.getString("household")) {
          throw new ForbiddenError("Assign this chore to a kid in its household.");
        }
      }
      for (const field of ["badge_race_win", "badge_required_photo", "badge_early_bird"]) {
        e.record.set(field, current.getBool(field));
      }
      for (const field of ["badge_weekend_due", "badge_all_clear"]) e.record.set(field, current.getBool(field));
      e.record.set("badge_submission_day", current.getString("badge_submission_day"));
      const calendarBadges = require(__hooks + "/lib/calendarBadges.js");
      e.record.set("badge_requested_help", current.getBool("badge_requested_help") || current.getBool("needs_help") || e.record.getBool("needs_help"));
      const evidence = require(__hooks + "/lib/badgeEvidence.js");
      if (before !== "completed" && e.record.getString("status") === "completed") {
        const [earlier] = tx.findRecordsByFilter("chore_messages", "assignment = {:id} && kind = 'submitted'", "", 1, 0, { id: e.record.id });
        if (!earlier) e.record.set("badge_early_bird", evidence.earlySubmission(tx, e.record));
        calendarBadges.snapshotSubmission(tx, e.record);
      }
      if (approving) {
        if (current.getInt("time_offer_bonus_minutes") > 0) {
          if (before !== "completed") throw new BadRequestError("The kid must submit this bonus chore before you approve it.");
          require(__hooks + "/lib/timeAsks.js").recordAward(tx, e.record, chore);
        }
        e.record.set("badge_race_win", chore.getBool("race") && current.getInt("time_offer_bonus_minutes") === 0);
        e.record.set("badge_all_clear", calendarBadges.clearsDueChores(tx, e.record, Date.now()));
        e.record.set("badge_required_photo", chore.getBool("photo_required") && !!e.record.getString("photo"));
      }
      e.next();
      if (approving) {
        require(__hooks + "/lib/timeBank.js").award(tx, e.record);
        require(__hooks + "/lib/chorePay.js").awardGrit(tx, e.record);
        const child = e.record.getString("child");
        const badges = require(__hooks + "/lib/badges.js");
        const date = e.record.getString("approved_at") || undefined;
        const approvals = evidence.approved(tx, child);
        badges.recordCalendarUnlocks(tx, child, approvals, e.record);
        const currentCounts = evidence.choreEvidence(tx, child, approvals);
        for (const [stat, rows] of Object.entries(currentCounts)) {
          if (rows.some((row) => row.id === e.record.id)) {
            badges.recordEarned(tx, child, stat, rows.length, 0, "", date);
          }
        }
      }
    } finally { e.app = app; }
  });
}, "assignments");

onRecordCreate((e) => {
  const chore = e.app.findRecordById("chores", e.record.getString("chore"));
  const child = e.app.findRecordById("users", e.record.getString("child"));
  if (child.getString("role") !== "child" || child.getString("household") !== chore.getString("household")) {
    throw new ForbiddenError("Assign this chore to a kid in its household.");
  }
  e.record.set("badge_race_win", false);
  e.record.set("badge_required_photo", false);
  e.record.set("badge_early_bird", false);
  e.record.set("badge_requested_help", false);
  e.record.set("badge_submission_day", "");
  e.record.set("badge_weekend_due", false);
  e.record.set("badge_all_clear", false);
  e.next();
}, "assignments");

// Assignment status + swap authority. The update rule lets the owning child,
// the swap target, and household parents PATCH an assignment; this pins down
// what each is actually allowed to do.
onRecordUpdateRequest((e) => {
  const isParent = e.auth && e.auth.getString("role") === "parent";
  const authId = e.auth ? e.auth.id : "";
  const status = e.record.getString("status");
  const prev = e.record.original().getString("status");

  // Preserve the time-pay undo prohibition for held earnings and legacy grants.
  // The recorded payout owns this decision, not the editable chore pay_mode.
  if (prev === "approved" && status !== "approved") {
    let granted = e.app.findRecordsByFilter("time_ledger", "assignment = {:id} && kind = 'earn'", "", 1, 0, { id: e.record.id }).length > 0;
    try { e.app.findFirstRecordByData("time_grants", "assignment", e.record.id); granted = true; } catch (_) { /* none */ }
    if (granted) {
      throw new BadRequestError("This chore earned screen time and cannot be undone. Held savings and delivered time are tracked separately.");
    }
  }

  if (e.record.getString("chore") !== e.record.original().getString("chore")) {
    throw new ForbiddenError("Assign the other chore separately.");
  }
  if (e.record.original().getInt("time_offer_bonus_minutes") > 0 &&
      (e.record.getString("child") !== e.record.original().getString("child") || e.record.getString("swap_to"))) {
    throw new ForbiddenError("A bonus chore offer stays with the kid who received it.");
  }
  if (e.record.original().getInt("time_offer_bonus_minutes") > 0) e.record.set("time_choice", "bank");
  if (prev === "completed" && !isParent) {
    if (status !== prev || e.record.getUnsavedFiles("photo").length ||
        e.record.getString("photo") !== e.record.original().getString("photo")) {
      throw new ForbiddenError("Ask a parent to send the chore back before changing proof.");
    }
  }

  if (!isParent) {
    // Only parents move chores into a settled state...
    if (status !== prev && (status === "approved" || status === "rejected" || status === "closed")) {
      throw new ForbiddenError("Only a parent can approve, reject, or close a chore.");
    }
    // ...and settled chores are off-limits entirely (leaving "approved"
    // triggers a balance reversal; "closed" means the race is over).
    if (prev === "approved" || prev === "closed") {
      throw new ForbiddenError("This chore is settled.");
    }

    const child = e.record.original().getString("child");
    const swapTo = e.record.original().getString("swap_to");
    const newChild = e.record.getString("child");
    const newSwapTo = e.record.getString("swap_to");

    if (authId === child) {
      // Owner: anything the rules allow except reassigning the chore.
      if (newChild !== child) {
        throw new ForbiddenError("You can't hand a chore to someone else directly — offer a swap.");
      }
      // A swap offer must target a sibling in the same household.
      if (newSwapTo && newSwapTo !== swapTo) {
        const target = e.app.findRecordById("users", newSwapTo);
        if (
          target.getString("role") !== "child" ||
          target.getString("household") !== e.auth.getString("household") ||
          target.id === authId
        ) {
          throw new ForbiddenError("Swaps can only be offered to a sibling.");
        }
      }
    } else if (authId === swapTo) {
      // Swap target: may only accept (take ownership + clear the offer) or
      // decline (clear the offer). Nothing else.
      const accepts = newChild === authId && newSwapTo === "";
      const declines = newChild === child && newSwapTo === "";
      if (!accepts && !declines) {
        throw new ForbiddenError("You can only accept or decline this swap offer.");
      }
      if (status !== prev) {
        throw new ForbiddenError("Accept or decline the swap before changing the chore.");
      }
    }
  }
  e.next();
}, "assignments");

// The cached balance is owned by the ledger: no household member may write it.
// Superusers are exempt from both user guards so they can repair a drifted cache.
onRecordCreateRequest((e) => {
  if (!e.hasSuperuserAuth() && e.record.getFloat("balance") !== 0) {
    throw new ForbiddenError("Balances change through the ledger only.");
  }
  e.next();
}, "users");

// User self-edits. The update rule lets a user PATCH their own record (the
// app syncs push settings on login), but a child must not touch anything
// else — balance, role, household, Family Link IDs, parent-set UI toggles.
// Allowlist, so new fields are parent-only by default.
onRecordUpdateRequest((e) => {
  if (e.hasSuperuserAuth()) { e.next(); return; }
  const isParent = e.auth && e.auth.getString("role") === "parent";
  if (isParent && ["household", "role"].some((field) => e.record.getString(field) !== e.record.original().getString(field))) {
    throw new ForbiddenError("Household membership and roles are managed by the server.");
  }
  if (isParent && e.record.getFloat("balance") !== e.record.original().getFloat("balance")) {
    throw new ForbiddenError("Balances change through the ledger only.");
  }
  if (!isParent) {
    const selfEditable = ["up_endpoint", "ntfy_topic", "avatar"];
    const prev = e.record.original();
    for (const f of e.record.collection().fields) {
      const name = f.getName();
      const t = f.type();
      if (t === "autodate" || t === "password" || name === "tokenKey") continue;
      if (selfEditable.indexOf(name) !== -1) continue;
      if (t === "file") {
        // Any future file field stays parent-only. A pending upload is a file object
        // (getString() reads it as ""), so a plain string diff would let a kid set one.
        const now = [].concat(e.record.get(name) || []);
        const before = [].concat(prev.get(name) || []);
        const changed =
          now.some((v) => typeof v !== "string") || now.join("|") !== before.join("|");
        if (changed) {
          throw new ForbiddenError("Only a parent can change " + name + ".");
        }
        continue;
      }
      if (e.record.getString(name) !== prev.getString(name)) {
        throw new ForbiddenError("Only a parent can change " + name + ".");
      }
    }
  }
  e.next();
}, "users");

// Photo rules, applied during the update lifecycle (after new values are
// applied, before save):
//  - photo-required chores require proof unless the kid explicitly accepts half credit
//  - resubmitting a REJECTED chore always needs a freshly uploaded photo,
//    even if the chore doesn't normally require one (proof after a dispute)
// NOTE: mid-update, a freshly uploaded file is a file object on the record,
// not a filename string yet — getString() returns "" for it and would reject
// legitimate uploads. get() is truthy for both a pending upload and an
// already-saved filename; a non-string value means a NEW upload.
onRecordUpdate((e) => {
  const newStatus = e.record.getString("status");
  const prevStatus = e.record.original().getString("status");
  const completing = newStatus === "completed" && prevStatus !== "completed" && prevStatus !== "approved";
  const halfCredit = e.record.getBool("photo_half_credit");
  if (!completing && halfCredit !== e.record.original().getBool("photo_half_credit")) {
    throw new ForbiddenError("Photo credit can only change on submission.");
  }
  if (completing) {
    const chore = e.app.findRecordById("chores", e.record.getString("chore"));
    const photo = e.record.get("photo");
    const hasPhoto = !!photo && (!Array.isArray(photo) || photo.length > 0);
    // Non-string = FormData file object (mid-save). String starting with "data:"
    // = base64 data URI uploaded via JSON (PocketBase processes it server-side).
    const isNewUpload = hasPhoto && (typeof photo !== "string" || photo.startsWith("data:"));

    if (prevStatus === "rejected") {
      if (!isNewUpload) {
        throw new ApiError(400, "Resubmitting needs a new photo for proof — snap one first.");
      }
    } else {
      if (chore.getBool("photo_required") && !hasPhoto) {
        if (!halfCredit || !chore.getBool("photo_half_credit")) {
          throw new ApiError(400, "This chore requires a photo — snap one first.");
        }
        const pay = require(__hooks + "/lib/chorePay.js").assignmentPay(e.record, chore, 50);
        if (pay.bucks <= 0 && pay.minutes <= 0) throw new BadRequestError("Half credit pays nothing. Add a photo for this chore.");
      }
    }
    e.record.set("photo_half_credit", chore.getBool("photo_required") && !hasPhoto && halfCredit);
  }
  e.next();
}, "assignments");

// Pay mode: validate on every chore/template write and zero whatever the mode
// doesn't pay. Server-side so old APKs and direct API calls get the same rules.
for (const collection of ["chores", "chore_templates"]) {
  onRecordCreateRequest((e) => {
    if (e.record.getString("description").length > 1000) {
      throw new BadRequestError("Chore notes must be 1000 characters or fewer.");
    }
    require(__hooks + "/lib/recurringDue.js").validate(e.record);
    require(__hooks + "/lib/chorePay.js").enforce(e.record);
    e.next();
  }, collection);
  onRecordUpdateRequest((e) => {
    if (!e.hasSuperuserAuth() && e.record.getString("household") !== e.record.original().getString("household")) {
      throw new ForbiddenError("A chore stays in its household.");
    }
    if (e.record.getString("description").length > 1000) {
      throw new BadRequestError("Chore notes must be 1000 characters or fewer.");
    }
    require(__hooks + "/lib/recurringDue.js").validate(e.record);
    require(__hooks + "/lib/chorePay.js").enforce(e.record);
    e.next();
  }, collection);
}

// Sibling privacy. The users list/view rules let any household member read any
// other member, so strip `balance` and `streak_count` from other kids' records
// unless the household opted in to each. Parents, superusers and the kid
// themselves always see them. Runs on API serialization only.
onRecordEnrich((e) => {
  const info = e.requestInfo;
  if (!info || info.hasSuperuserAuth()) return;
  const auth = info.auth;
  if (!auth || auth.id === e.record.id || auth.getString("role") === "parent") return;
  let household = null;
  try {
    household = e.app.findRecordById("households", e.record.getString("household"));
  } catch (_) { /* no household: hide */ }
  if (!household || !household.getBool("kids_see_balances")) e.record.hide("balance");
  if (!household || !household.getBool("kids_see_stats")) e.record.hide("streak_count");
}, "users");

// Hidden fields can still be probed by filtering or sorting on them (directly,
// through a relation, or in a realtime subscription), so refuse a kid's query
// that names one the household has not shared.
routerUse((e) => {
  const auth = e.auth;
  if (auth && auth.getString("role") === "child") {
    const info = e.requestInfo();
    // PocketBase URL-decodes and then JSON-decodes subscription options, and
    // binds body keys case-insensitively. So read the whole realtime body and
    // undo both encodings one escape at a time (this never throws).
    const char = (_, hex) => String.fromCharCode(parseInt(hex, 16));
    const realtime = e.request.url.path.indexOf("/api/realtime") === 0;
    const subscriptions = (realtime ? JSON.stringify(info.body) : "")
      .replace(/%([0-9a-f]{2})/gi, char)
      .replace(/\\+u([0-9a-f]{4})/gi, char);
    const asked = [info.query.filter, info.query.sort, subscriptions].join(" ");
    if (/\btime_offer_[a-z_]+\b|\btime_asks(?:[.:]|_via_)/i.test(asked)) {
      throw new ForbiddenError("Bonus offers are private.");
    }
    const wanted = [["balance", "kids_see_balances"], ["streak_count", "kids_see_stats"]]
      .filter((pair) => asked.indexOf(pair[0]) !== -1);
    if (wanted.length) {
      const household = e.app.findRecordById("households", auth.getString("household"));
      if (wanted.some((pair) => !household.getBool(pair[1]))) {
        throw new ForbiddenError("That information is private in this household.");
      }
    }
  }
  return e.next();
});
