import { formatTime12 } from "./timeRange";

export const DELIVERY_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export function deliveryDays(value = ""): Record<string, string> {
  try {
    const parsed = JSON.parse(value || "{}");
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}
/** "HH:MM-HH:MM,..." ordered by start time; an unfinished (empty) range stays last. */
export function sortWindows(value: string): string {
  if (!value.includes(",")) return value;
  return value.split(",").map((range) => range.trim())
    .sort((a, b) => (a || "~") < (b || "~") ? -1 : 1).join(",");
}

/** Every window field in time order, applied before saving. */
export function sortSchedule<T extends { grant_weekday_window: string; grant_weekend_window: string; grant_day_windows: string }>(schedule: T): T {
  const days = Object.entries(deliveryDays(schedule.grant_day_windows)).map(([day, value]) => [day, sortWindows(value)]);
  return {
    ...schedule,
    grant_weekday_window: sortWindows(schedule.grant_weekday_window),
    grant_weekend_window: sortWindows(schedule.grant_weekend_window),
    grant_day_windows: schedule.grant_day_windows && JSON.stringify(Object.fromEntries(days)),
  };
}

type Windows = { grant_weekday_window: string; grant_weekend_window: string; grant_day_windows: string };

/** Only the fields edited since `before`, so saving an old screen cannot restore old hours elsewhere. */
export function changedWindows(before: Windows, next: Windows): Partial<Windows> {
  const from = sortSchedule(before), to = sortSchedule(next);
  return Object.fromEntries((Object.keys(to) as (keyof Windows)[])
    .filter((key) => from[key] !== to[key]).map((key) => [key, to[key]]));
}

export function deliverySummary(value: string, inherited = "Use default"): string {
  if (!value) return inherited;
  if (value === "all") return "All day";
  if (value === "none") return "No delivery";
  return sortWindows(value).split(",").map((range) => range.split("-").map(formatTime12).join(" – ")).join(", ");
}
export type DeliveryScheduleValue = { grant_weekday_window?: string; grant_weekend_window?: string; grant_day_windows?: string };

const defaultField = (day: number) => day === 0 || day === 6 ? "grant_weekend_window" : "grant_weekday_window";

export function deliveryDefaultName(day: number): "weekday" | "weekend" {
  return day === 0 || day === 6 ? "weekend" : "weekday";
}

/** One day's effective hours and where they come from. Pass `household` when editing a kid.
 * Precedence mirrors windowFor() in pocketbase/pb_hooks/lib/grantWindows.js. */
export function deliveryDayDescription(day: number, own: DeliveryScheduleValue, household?: DeliveryScheduleValue): string {
  const exception = deliveryDays(own.grant_day_windows)[day];
  if (exception) return `${deliverySummary(exception)} · this day only`;
  const field = defaultField(day);
  const mine = own[field];
  if (mine) return `${deliverySummary(mine)} · ${household ? "own " : ""}${deliveryDefaultName(day)} hours`;
  if (!household) return `All day · ${deliveryDefaultName(day)} hours`;
  const inherited = deliveryDays(household.grant_day_windows)[day] || household[field] || "";
  return `${deliverySummary(inherited, "All day")} · household`;
}

export function setDeliveryDay(value: string, day: number, window: string): string {
  const days = { ...deliveryDays(value) };
  if (window) days[String(day)] = window;
  else delete days[String(day)];
  return JSON.stringify(days);
}
