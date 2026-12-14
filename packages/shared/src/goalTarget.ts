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
    ? `${grit} · about $${estimate.toFixed(2)} at the current rate`
    : `${grit} · Dollar target unavailable`;
}
