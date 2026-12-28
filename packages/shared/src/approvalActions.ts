import { assignmentPartialPay, type ChorePayFields } from "./chorePay";
import type { Assignment } from "./types";

/** Emoji a parent can send on an approved chore. */
export const REACTIONS = ["🎉", "👏", "💪", "🌟"];

/** Confirmation text for undoing an approval; mentions the deduction when the chore and kid are known. */
export function undoApprovalPrompt(
  choreName: string | undefined,
  reward: number | undefined,
  kidName: string | undefined,
  currencyName: string,
): string {
  const name = choreName ?? "this chore";
  const detail =
    choreName && reward !== undefined && kidName
      ? ` This will deduct ${reward} ${currencyName} from ${kidName}.`
      : "";
  return `Undo approval for "${name}"?${detail}`;
}

export interface ApprovalItem {
  chore?: (ChorePayFields & { name?: string }) | null;
  kidName?: string;
  timeChoice?: "bank" | "use";
  photoHalfCredit?: boolean;
  creditPercent?: number;
  assignment?: Assignment;
}

/**
 * Confirm text for approving, or null when nothing pays screen time (bucks-only
 * approvals stay one click). Time earnings remain irreversible; Bank holds
 * them, while Use now requests whole 15-minute blocks under delivery windows.
 */
export function approveTimePrompt(items: ApprovalItem[]): string | null {
  const lines: string[] = [];
  let total = 0;
  const missingPhoto = items.filter((item) => item.photoHalfCredit).length;
  for (const it of items) {
    const pay = assignmentPartialPay(it.assignment, it.chore ?? {}, it.creditPercent ?? (it.photoHalfCredit ? 50 : 100));
    const minutes = pay.minutes + pay.bonusMinutes;
    if (minutes <= 0) continue;
    total += minutes;
    const action = it.timeChoice === "use" && !it.assignment?.time_offer_bonus_minutes ? "Use now in 15-minute blocks; remainder saved" : "Bank";
    lines.push(`• ${it.kidName ?? "kid"}: ${minutes} min (${it.chore?.name ?? "chore"}) — ${action}`);
  }
  const half = missingPhoto ? `${missingPhoto} ${missingPhoto === 1 ? "submission has" : "submissions have"} no photo and can earn at most 50%.` : "";
  const time = lines.length ? `Approving can award up to ${total} min of earned screen time. Time earnings can't be undone.\n${lines.join("\n")}` : "";
  return [half, time].filter(Boolean).join("\n\n") || null;
}
