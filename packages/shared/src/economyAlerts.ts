import type { Household } from "./types";

export const WEEKLY_ECONOMY_ALERT_FIELDS = [
  { key: "weekly_potential_alert_dollars", label: "Weekly potential dollars", whole: false },
  { key: "weekly_earned_alert_dollars", label: "Weekly earned dollars", whole: false },
  { key: "weekly_screen_alert_minutes", label: "Weekly screen minutes", whole: true },
] as const;

export const WEEKLY_ECONOMY_ALERT_HELP = "Each limit applies to each kid. Leave blank or enter 0 to turn an alert off. Potential assumes they complete all assigned recurring chores. Screen minutes include purchases and chore rewards.";

type Key = typeof WEEKLY_ECONOMY_ALERT_FIELDS[number]["key"];
type Inputs = Record<Key, string>;

export function weeklyEconomyAlertInputs(household: Household): Inputs {
  return {
    weekly_potential_alert_dollars: String(household.weekly_potential_alert_dollars || ""),
    weekly_earned_alert_dollars: String(household.weekly_earned_alert_dollars || ""),
    weekly_screen_alert_minutes: String(household.weekly_screen_alert_minutes || ""),
  };
}

export function parseWeeklyEconomyAlertInputs(inputs: Inputs): Record<Key, number> | null {
  const values = {
    weekly_potential_alert_dollars: Number(inputs.weekly_potential_alert_dollars),
    weekly_earned_alert_dollars: Number(inputs.weekly_earned_alert_dollars),
    weekly_screen_alert_minutes: Number(inputs.weekly_screen_alert_minutes),
  };
  const valid = WEEKLY_ECONOMY_ALERT_FIELDS.every(({ key, whole }) =>
    values[key] >= 0 && (whole ? Number.isSafeInteger(values[key]) : Number.isFinite(values[key])));
  return valid ? values : null;
}
