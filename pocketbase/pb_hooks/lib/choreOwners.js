// Who a recurring chore repeats for. A kid holds it once they have had an
// occurrence, unless a parent took them off (chores.stopped_kids).

function stoppedKids(chore) {
  return Array.from(chore.getStringSlice("stopped_kids"));
}

function stop(app, auth, choreId, childId) {
  if (auth.getString("role") !== "parent" || !auth.getString("household")) {
    throw new ForbiddenError("Only a parent can take a kid off a chore.");
  }
  if (typeof childId !== "string" || !childId) throw new BadRequestError("Choose a kid.");
  const household = auth.getString("household");
  let result;
  app.runInTransaction((tx) => {
    const [chore] = tx.findRecordsByFilter("chores", "id = {:id} && household = {:household} && type = 'recurring'",
      "", 1, 0, { id: choreId, household });
    if (!chore) throw new NotFoundError("Recurring chore not found in your household.");
    const [kid] = tx.findRecordsByFilter("users", "id = {:id} && household = {:household} && role = 'child'",
      "", 1, 0, { id: childId, household });
    if (!kid) throw new NotFoundError("Kid not found in your household.");
    const stopped = stoppedKids(chore);
    if (!stopped.includes(kid.id)) {
      chore.set("stopped_kids", stopped.concat(kid.id));
      tx.save(chore);
    }
    // Work already submitted still gets its approval. Bonus offers are separate.
    for (const row of tx.findRecordsByFilter("assignments",
      "chore = {:chore} && child = {:child} && time_offer_bonus_minutes = 0 && (status = 'assigned' || status = 'rejected')",
      "", 0, 0, { chore: chore.id, child: kid.id })) {
      row.set("status", "closed");
      tx.save(row);
    }
    result = chore;
  });
  return result;
}

/** A parent assigning the chore again puts the kid back on it. */
function resume(app, assignment) {
  if (assignment.getBool("auto_created") || assignment.getInt("time_offer_bonus_minutes") > 0) return;
  const chore = app.findRecordById("chores", assignment.getString("chore"));
  const stopped = stoppedKids(chore);
  const child = assignment.getString("child");
  if (!stopped.includes(child)) return;
  chore.set("stopped_kids", stopped.filter((id) => id !== child));
  app.save(chore);
}

module.exports = { resume, stop, stoppedKids };
