// Per-chore pay mode helpers. NOT auto-loaded (filename isn't *.pb.js); require()
// from inside hook handlers. Mirrors packages/shared/src/chorePay.ts, which is
// the tested source of truth (Goja can't import it). Keep the two in sync.

const MINUTES_STEP = 5;
const MAX_REWARD_MINUTES = 120;

function payMode(record) {
  const m = record.getString("pay_mode");
  return m === "time" || m === "both" ? m : "bucks";
}

// What approval actually pays: bucks only in bucks/both, minutes only in time/both.
function normalizePay(record) {
  const mode = payMode(record);
  const bucks = mode === "time" ? 0 : Math.max(0, record.getFloat("reward") || 0);
  const minutes = mode === "bucks" ? 0 : Math.max(0, record.getFloat("reward_minutes") || 0);
  return { mode: mode, bucks: bucks, minutes: minutes };
}

// Error text for an invalid pay setup, or "" when fine.
function validatePay(record) {
  const p = normalizePay(record);
  if (p.mode !== "time" && !(p.bucks > 0)) return "Set a reward above 0.";
  if (p.mode !== "bucks") {
    if (p.minutes < MINUTES_STEP) return "Bonus time must be at least " + MINUTES_STEP + " minutes.";
    if (Math.floor(p.minutes) !== p.minutes || p.minutes % MINUTES_STEP !== 0) {
      return "Minutes come in steps of " + MINUTES_STEP + ".";
    }
    if (p.minutes > MAX_REWARD_MINUTES) return "Bonus time is capped at " + MAX_REWARD_MINUTES + " minutes.";
  }
  return "";
}

// Validate, then store only what the mode pays (a stale reward_minutes on a
// bucks chore, or a leftover reward on a time chore, is zeroed).
function enforce(record) {
  const error = validatePay(record);
  if (error) throw new BadRequestError(error);
  const p = normalizePay(record);
  record.set("reward", p.bucks);
  record.set("reward_minutes", p.minutes);
  if (!record.getString("pay_mode")) record.set("pay_mode", "bucks");
}

function partialPay(record, percent) {
  const pay = normalizePay(record);
  return {
    mode: pay.mode,
    bucks: Math.round(pay.bucks * percent) / 100,
    minutes: Math.floor(pay.minutes * percent / 100 / 5) * 5,
  };
}

function assignmentPay(assignment, chore, percent) {
  const offered = assignment.getInt("time_offer_bonus_minutes");
  if (!offered) return { ...partialPay(chore, percent), bonusMinutes: 0 };
  const bonusMinutes = Math.floor(offered * percent / 100 / MINUTES_STEP) * MINUTES_STEP;
  const regularMinutes = Math.floor(assignment.getInt("time_offer_normal_minutes") * percent / 100 / MINUTES_STEP) * MINUTES_STEP;
  const bucks = Math.round(assignment.getFloat("time_offer_bucks") * percent) / 100;
  return { bucks, minutes: regularMinutes + bonusMinutes, bonusMinutes };
}

function approvalCredit(assignment, chore, requested) {
  if (!Number.isInteger(requested) || requested < 1 || requested > 100) {
    throw new BadRequestError("Credit must be between 1 and 100 percent.");
  }
  const effective = assignment.getBool("photo_half_credit") ? Math.min(50, requested) : requested;
  const pay = assignmentPay(assignment, chore, effective);
  if (pay.bucks <= 0 && pay.minutes <= 0) {
    throw new BadRequestError("This percentage pays nothing. Choose a higher percentage.");
  }
  return effective;
}
function awardGrit(app, assignment) {
  const chore = app.findRecordById("chores", assignment.getString("chore"));
  const percent = assignment.getFloat("credit_percent") || 100;
  const { bucks } = assignmentPay(assignment, chore, percent);
  if (bucks <= 0) return;
  const credit = new Record(app.findCollectionByNameOrId("currency_transactions"));
  credit.set("user", assignment.getString("child"));
  credit.set("amount", bucks);
  credit.set("type", "earn");
  credit.set("reason", "Chore: " + chore.getString("name") + (percent < 100 ? " (" + percent + "% credit)" : ""));
  credit.set("related_assignment", assignment.id);
  app.save(credit);
}

module.exports = { awardGrit, normalizePay, validatePay, enforce, partialPay, approvalCredit, assignmentPay };
