const DAY_MS = 86400000;

function parseDay(value) {
  const time = /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T00:00:00Z`) : NaN;
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== value) {
    throw new BadRequestError("Use valid calendar dates for the activity range.");
  }
  return time;
}

function siblingActivity(app, auth, child, range) {
  const householdId = auth.getString("household");
  if (!householdId) throw new ForbiddenError("Household membership is required.");
  const household = app.findRecordById("households", householdId);
  if (!household.getBool("kids_see_heatmaps")) throw new ForbiddenError("Sibling heatmaps are off.");
  const [kid] = app.findRecordsByFilter("users", "id = {:child} && household = {:household} && role = 'child'",
    "", 1, 0, { child, household: householdId });
  if (!kid) throw new NotFoundError("Kid not found in your household.");

  const start = parseDay(range.start);
  const end = parseDay(range.end);
  if (end <= start || end - start > 364 * DAY_MS) throw new BadRequestError("Choose up to 364 activity days.");
  const days = new Map();
  for (let at = start; at < end; at += DAY_MS) {
    const date = new Date(at).toISOString().slice(0, 10);
    days.set(date, { date, chores: 0, grit: 0, intensity: 0 });
  }
  const { day } = require(__hooks + "/lib/calendar.js");
  const asPocketBaseDate = (at) => new Date(at).toISOString().replace("T", " ");
  // Include all local-day offsets, then apply the household timezone to each approval.
  const params = { child, household: householdId, start: asPocketBaseDate(start - DAY_MS), end: asPocketBaseDate(end + DAY_MS) };
  const approvals = app.findRecordsByFilter("assignments",
    "child = {:child} && chore.household = {:household} && status = 'approved' && approved_at >= {:start} && approved_at < {:end}",
    "", 0, 0, params);
  const byApproval = new Map();
  for (const approval of approvals) {
    const date = day(household, new Date(approval.getString("approved_at").replace(" ", "T")));
    const bucket = days.get(date);
    if (!bucket) continue;
    bucket.chores++;
    bucket.intensity = Math.min(4, bucket.chores);
    byApproval.set(approval.id, bucket);
  }
  const rewards = app.findRecordsByFilter("currency_transactions",
    "user = {:child} && related_assignment.chore.household = {:household} && related_assignment.status = 'approved' && related_assignment.approved_at >= {:start} && related_assignment.approved_at < {:end}",
    "", 0, 0, params);
  for (const reward of rewards) {
    const bucket = byApproval.get(reward.getString("related_assignment"));
    if (bucket) bucket.grit += reward.getFloat("amount");
  }
  return Array.from(days.values(), (bucket) => ({ ...bucket, grit: Number(bucket.grit.toFixed(2)) }));
}

module.exports = { siblingActivity };
