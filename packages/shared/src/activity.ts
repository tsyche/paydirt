import type { Assignment, CurrencyTransaction } from "./types";
import { localDateKey } from "./dates";

export interface ActivityRange {
  start: string;
  end: string;
}

export interface ActivityDay {
  date: string;
  chores: number;
  grit: number;
  intensity: number;
}

function shiftDate(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** An inclusive start and exclusive end in household calendar dates. */
export function activityRange(monthOnly: boolean, now = new Date()): ActivityRange {
  const today = localDateKey(now);
  return {
    start: monthOnly ? `${today.slice(0, 7)}-01` : shiftDate(today, -363),
    end: shiftDate(today, 1),
  };
}

/** Widen UTC bounds for all timezone offsets, including local midnights that do not exist. */
export function activityQueryRange({ start, end }: ActivityRange) {
  return { start: new Date(`${shiftDate(start, -1)}T00:00:00Z`), end: new Date(`${shiftDate(end, 1)}T00:00:00Z`) };
}

export function bucketByDay(
  assignments: Pick<Assignment, "id" | "child" | "approved_at">[],
  transactions: Pick<CurrencyTransaction, "related_assignment" | "user" | "amount">[],
  { start, end }: ActivityRange,
): ActivityDay[] {
  const days = new Map<string, ActivityDay>();
  for (let date = start; date < end; date = shiftDate(date, 1)) {
    days.set(date, { date, chores: 0, grit: 0, intensity: 0 });
  }
  const approvals = new Map<string, { child: string; day: ActivityDay }>();
  for (const assignment of assignments) {
    const day = assignment.approved_at && days.get(localDateKey(assignment.approved_at));
    if (!day || approvals.has(assignment.id)) continue;
    day.chores++;
    day.intensity = Math.min(4, day.chores);
    approvals.set(assignment.id, { child: assignment.child, day });
  }
  for (const { related_assignment, user, amount } of transactions) {
    const approval = related_assignment && approvals.get(related_assignment);
    if (approval && approval.child === user) approval.day.grit += amount;
  }
  return [...days.values()].map((day) => ({ ...day, grit: Number(day.grit.toFixed(2)) }));
}

/** Blank leading slots align the calendar to Monday. */
export function activityWeeks(days: ActivityDay[]): (ActivityDay | null)[][] {
  const first = days[0];
  if (!first) return [];
  const weekday = new Date(`${first.date}T00:00:00Z`).getUTCDay();
  const padded: (ActivityDay | null)[] = [...Array<null>((weekday + 6) % 7).fill(null), ...days];
  const weeks = [];
  for (let start = 0; start < padded.length; start += 7) weeks.push(padded.slice(start, start + 7));
  return weeks;
}

export function activityDayLabel(day: ActivityDay, currencyName: string): string {
  const date = new Date(`${day.date}T00:00:00Z`).toLocaleDateString(undefined, {
    weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  return `${date} · ${day.chores} ${day.chores === 1 ? "chore" : "chores"} · ${day.grit} ${currencyName}`;
}

export interface MonthActivity {
  chores: number;
  earned: number;
  spent: number;
  peak: number;
}

/** Longest run of consecutive calendar days with at least one approved assignment. */
export function streakPeak(assignments: Pick<Assignment, "approved_at">[]): number {
  const days = [
    ...new Set(
      assignments.map((a) => a.approved_at ? localDateKey(a.approved_at) : "").filter(Boolean),
    ),
  ].sort();
  let peak = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of days) {
    const cur = Date.parse(d);
    run = prev !== null && (cur - prev) / 86400000 === 1 ? run + 1 : 1;
    if (run > peak) peak = run;
    prev = cur;
  }
  return peak;
}

/** Monthly per-kid summary used by the parent Activity report (web + mobile). */
export function summarizeMonthActivity(
  txns: Pick<CurrencyTransaction, "amount">[],
  assignments: Pick<Assignment, "approved_at">[],
): MonthActivity {
  return {
    chores: assignments.length,
    earned: txns.filter((t) => t.amount > 0).reduce((s, t) => s + t.amount, 0),
    spent: txns.filter((t) => t.amount < 0).reduce((s, t) => s + Math.abs(t.amount), 0),
    peak: streakPeak(assignments),
  };
}
