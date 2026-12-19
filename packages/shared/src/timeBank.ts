import { householdDateTime } from "./dates";
import { sortWindows } from "./deliverySchedule";
import type { SpendRequest, TimeGrant, TimeLedgerEntry } from "./types";

export const DEFAULT_TIME_BANK_CAP_MINUTES = 24 * 60;
export const TIME_BANK_WARNING_LEVELS = [75, 95, 100] as const;
export type TimeBankWarningLevel = (typeof TIME_BANK_WARNING_LEVELS)[number];

export function timeBankCapMinutes(configured?: number): number {
  return configured && configured > 0 ? configured : DEFAULT_TIME_BANK_CAP_MINUTES;
}

// Count reserved minutes until delivered, so returning a reservation never overfills the bank.
export function timeBankOccupiedMinutes(ledger: TimeLedgerEntry[]): number {
  return Math.max(0, ledger.reduce((total, row) => total +
    ((row.kind === "earn" || row.kind === "badge") ? row.minutes : (row.kind === "redeem" || row.kind === "deduct") ? -row.minutes : 0), 0));
}

export function timeBankWarningLevel(occupied: number, limit: number): TimeBankWarningLevel | 0 {
  let reached: TimeBankWarningLevel | 0 = 0;
  for (const level of TIME_BANK_WARNING_LEVELS) {
    if (occupied < limit * level / 100) break;
    reached = level;
  }
  return reached;
}

export function timeBankLimitLabel(limit: number): string {
  return limit % 60 ? `${limit.toLocaleString()} minutes` : `${limit / 60} ${limit === 60 ? "hour" : "hours"}`;
}

export function timeBankWarningTitle(level: TimeBankWarningLevel, limit: number): string {
  return level === 100 ? `Time bank full (${timeBankLimitLabel(limit)})` : `Time bank at least ${level}% full`;
}

export function timeBankTotals(ledger: TimeLedgerEntry[], grants: TimeGrant[], purchases: SpendRequest[] = []) {
  const available = ledger.reduce((total, row) => total +
    (row.kind === "earn" || row.kind === "badge" || row.kind === "release" ? row.minutes : (row.kind === "reserve" || row.kind === "deduct") ? -row.minutes : 0), 0);
  let reserved = 0;
  let queued = 0;
  for (const grant of [...grants, ...purchases]) {
    const remaining = Math.max(0, (("minutes" in grant ? grant.minutes : grant.screen_minutes) || 0) - (grant.grant_delivered_seconds || 0) / 60);
    if (grant.grant_status === "queued") queued += remaining;
    if (grant.grant_status === "manual") reserved += remaining;
  }
  const requested = purchases.filter((p) => p.status === "pending").reduce((sum, p) => sum + (p.screen_minutes || 0), 0);
  return { available, reserved, requested, queued };
}

export function canCancelTimeGrant(grant: TimeGrant) {
  return !!grant.redemption && grant.grant_status === "queued" && !grant.grant_dispatch_started && !grant.grant_delivered_seconds;
}

export function timeBankEventLabel(kind: TimeLedgerEntry["kind"]): string {
  return { earn: "Earned", badge: "Badge reward", reserve: "Reserved for delivery", redeem: "Delivered", release: "Returned to savings", deduct: "Removed by parent" }[kind];
}

/** Acceptance is not delivery. Only persisted grant outcomes confirm arrival. */
export function timeDeliveryOutcome(grant: TimeGrant): { title: string; detail: string } {
  const delivered = Math.min(grant.minutes, Math.max(0, (grant.grant_delivered_seconds || 0) / 60));
  const progress = delivered > 0 && delivered < grant.minutes ? `${delivered} of ${grant.minutes} minutes delivered. ` : "";
  switch (grant.grant_status) {
    case "granted": return { title: "Delivered", detail: `${grant.minutes} minutes delivered to your device.` };
    case "manual_done": return { title: "Delivered", detail: `A parent confirmed ${grant.minutes} minutes delivered.` };
    case "manual": return { title: "Needs parent help", detail: `${progress}Ask a parent to check the remaining delivery. Do not request it again.` };
    case "cancelled": return { title: "Returned to savings", detail: `${grant.minutes} undelivered minutes returned to your bank.` };
    case "queued": return { title: "Queued", detail: grant.grant_window_override
      ? `${progress}Your parent requested delivery now. Waiting for your device to confirm.`
      : `${progress}Waiting for delivery in an allowed window. This request is accepted; delivery is not yet complete.` };
    default: return { title: "Awaiting confirmation", detail: "Ask a parent to check delivery. Do not request it again." };
  }
}

/** One line for a kid's delivery window today, from the server's getDeliveryWindow. */
export function deliveryWindowLabel(w: { open: boolean; window: string; next: string; temporaryUntil?: string }, queuedGrants: number): string {
  const hours = w.temporaryUntil ? `Temporarily allowed until ${householdDateTime(w.temporaryUntil)}` : !w.window || w.window === "all" ? "Allowed any time" : w.window === "none" ? "No delivery today"
    : `Allowed ${sortWindows(w.window).split(",").map((r) => r.trim().replace("-", "–")).join(", ")}`;
  const queue = queuedGrants ? ` · ${queuedGrants} queued${w.open ? "" : w.next ? `, ${w.next.replace(/^Banked — /, "")}` : ""}` : "";
  return hours + queue;
}

export interface DeliveryBatchItem {
  id: string;
  minutes: number;
  created: string;
}

export interface DeliveryBatchResult extends DeliveryBatchItem {
  error?: string;
}
