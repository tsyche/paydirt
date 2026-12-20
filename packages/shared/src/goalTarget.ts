import { toDollars } from "./overview";
import type { SavingsGoal } from "./types";
import { adjustmentToGrit, type AdjustmentUnit } from "./adjustBonus";

/** Goal targets are stored as whole Grit. Dollar entry converts at the kid's
 * current rate and rounds up so the goal never undershoots; NaN means invalid. */
export function goalTargetToGrit(amount: number, unit: AdjustmentUnit, goodsRate: number): number {
  const grit = adjustmentToGrit(amount, unit, goodsRate);
  return Number.isFinite(grit) && grit > 0 ? Math.max(1, Math.ceil(grit - 1e-9)) : NaN;
}

export interface GoalTarget {
  goal_amount: number;
  goal_unit: AdjustmentUnit;
  target: number;
  target_dollars: string;
}

/** The preview doubles as the expected pair checked by PocketBase on save. */
export function previewGoalTarget(amount: number, unit: AdjustmentUnit, goodsRate: number): GoalTarget | null {
  const target = goalTargetToGrit(amount, unit, goodsRate);
  if (!Number.isSafeInteger(target)) return null;
  const dollars = unit === "dollars" ? Math.round(amount * 100) / 100 : target / goodsRate;
  return {
    goal_amount: amount,
    goal_unit: unit,
    target,
    target_dollars: goodsRate > 0 && Number.isSafeInteger(Math.round(dollars * 100)) ? dollars.toFixed(2) : "",
  };
}

/** Keep the entered Grit at its original rate, including when cents were rounded. */
export function goalProgressTarget(goal: SavingsGoal, goodsRate: number): number {
  if (!goal.target_dollars || !(goodsRate > 0) || goodsRate === goal.target_goods_rate) return goal.target;
  const target = Math.max(1, Math.ceil(adjustmentToGrit(Number(goal.target_dollars), "dollars", goodsRate) - 1e-9));
  return Number.isSafeInteger(target) ? target : goal.target;
}

export function goalTargetLabel(target: number, dollars: string | undefined, currency: string, goodsRate: number): string {
  const grit = `${target} ${currency}`;
  if (dollars) return `${grit} · $${dollars}`;
  const estimate = toDollars(target, goodsRate);
  return estimate !== null && Number.isFinite(estimate)
    ? `${grit} · about $${estimate.toFixed(2)}`
    : `${grit} · Dollar target unavailable`;
}

export const GOAL_BADGE_MIN_GRIT = 100;

export function goalBadgeMinimumWarning(target: number, currency: string): string | undefined {
  return target < GOAL_BADGE_MIN_GRIT ? `Goals under ${GOAL_BADGE_MIN_GRIT} ${currency} don’t count toward Goal Saver.` : undefined;
}

export function goalBadgeStatus(goal: SavingsGoal, currency: string): string {
  if (goal.badge_qualified_at) return "Counts toward Goal Saver";
  const warning = goalBadgeMinimumWarning(goal.target, currency);
  if (warning) return warning;
  const date = goal.badge_ready_at && new Date(goal.badge_ready_at.replace(" ", "T"));
  if (date && Number.isFinite(date.getTime())) {
    if (date.getTime() <= Date.now()) return "Goal Saver pending. Keep the target amount in your bank.";
    return `Counts toward Goal Saver from ${Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(date)} if your balance covers it.`;
  }
  return `Goal Saver: ${goal.badge_saved_grit ?? 0} / ${goal.target} ${currency} from new chore earnings`;
}
