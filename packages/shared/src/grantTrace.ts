import { householdDateTime } from "./dates";
import { timeBankEventLabel } from "./timeBank";
import type { Assignment, Chore, TimeGrant, TimeLedgerEntry } from "./types";

type ApprovalExpansion = { expand?: { assignment?: Assignment & { expand?: { chore?: Chore } } } };
export type TraceLedgerEntry = TimeLedgerEntry & ApprovalExpansion;
export type TraceGrant = TimeGrant & ApprovalExpansion;

type Allocation = { source: TraceLedgerEntry; minutes: number };

/** Historical bank accounting is pooled. Attribute it oldest-earned-first for display. */
export function grantTraces(ledger: TraceLedgerEntry[], grants: TraceGrant[]) {
  const order = { earn: 0, badge: 0, reserve: 1, redeem: 2, release: 3, deduct: 4 };
  const chronological = [...ledger].sort((a, b) => a.created.localeCompare(b.created) || order[a.kind] - order[b.kind] || a.id.localeCompare(b.id));
  const lots: Allocation[] = [];
  const reservations = new Map<string, Allocation[]>();
  const events = new Map<string, TraceLedgerEntry[]>();
  for (const row of chronological) {
    if (row.kind === "earn" || row.kind === "badge") {
      lots.push({ source: row, minutes: row.minutes });
      continue;
    }
    if (row.redemption) {
      const history = events.get(row.redemption) ?? [];
      history.push(row);
      events.set(row.redemption, history);
    }
    if (row.kind === "deduct" || (row.kind === "reserve" && row.redemption)) {
      let remaining = row.minutes;
      const used: Allocation[] = [];
      for (const lot of lots) {
        const take = Math.min(lot.minutes, remaining);
        if (take <= 0) continue;
        lot.minutes -= take;
        remaining -= take;
        used.push({ source: lot.source, minutes: take });
        if (remaining === 0) break;
      }
      if (row.kind === "reserve" && row.redemption) reservations.set(row.redemption, used);
    } else if (row.kind === "release" && row.redemption) {
      let remaining = row.minutes;
      for (const allocation of [...(reservations.get(row.redemption) ?? [])].reverse()) {
        const restored = Math.min(allocation.minutes, remaining);
        const lot = lots.find((item) => item.source.id === allocation.source.id);
        if (lot) lot.minutes += restored;
        remaining -= restored;
        if (remaining === 0) break;
      }
    }
  }
  return grants.map((grant) => ({ grant, sources: reservations.get(grant.redemption ?? "") ?? [], events: events.get(grant.redemption ?? "") ?? [] }));
}

export function approvalTraceLabel(source: ApprovalExpansion & { created: string; minutes: number }, minutes = source.minutes): string {
  const assignment = source.expand?.assignment;
  const name = assignment?.expand?.chore?.name ?? "Chore";
  const occurrence = assignment?.due_at || assignment?.created;
  const duration = minutes === source.minutes ? `${minutes} min earned` : `${minutes} of ${source.minutes} earned min reserved`;
  return `${name}${occurrence ? ` · Occurrence ${householdDateTime(occurrence)}` : ""} · Approved ${householdDateTime(assignment?.approved_at || source.created)} · ${duration}`;
}

export function grantTraceLines(trace: ReturnType<typeof grantTraces>[number]): string[] {
  const { grant, sources, events } = trace;
  const lines = sources.map(({ source, minutes }) => source.kind === "badge"
    ? `${source.reason || "Badge reward"} · ${householdDateTime(source.created)} · ${minutes} saved min`
    : approvalTraceLabel(source, minutes));
  if (sources.length) lines.unshift("Earned minutes attributed oldest first from the shared bank.");
  if (!sources.length) {
    if (grant.redemption) lines.push("No matching earning records in the bank history.");
    else if (grant.assignment) lines.push(grant.expand?.assignment ? approvalTraceLabel(grant) : "Legacy chore delivery.");
    else lines.push("Direct bonus. No saved minutes were used.");
  }
  for (const row of events) lines.push(`${householdDateTime(row.created)} · ${timeBankEventLabel(row.kind)} · ${row.minutes} min`);
  if (!events.length) lines.push(`${householdDateTime(grant.created)} · Delivery requested · ${grant.minutes} min`);
  return lines;
}
