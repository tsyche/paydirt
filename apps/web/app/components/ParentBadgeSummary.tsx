"use client";

import { useEffect, useRef, useState } from "react";
import { computeBadges, type Badge, type EarnedBadge } from "@paydirt/shared";
import type { User, SavingsGoal } from "@paydirt/shared";
import { client } from "../lib/client";

export function ParentBadgeSummary({ kid, goals }: { kid: User; goals: SavingsGoal[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [badges, setBadges] = useState<Badge[] | null>(null);
  const [error, setError] = useState(false);
  const earnedCount = badges?.filter((badge) => badge.earned).length ?? 0;

  useEffect(() => {
    let active = true;
    Promise.all([client.listApprovedHistory(kid.id, 500), client.listEarnedBadges(kid.id)])
      .then(([history, earned]) => {
        if (active) setBadges(computeBadges({ approvedCount: history.length, streakDays: kid.streak_count ?? 0, goalsAchieved: goals.filter((g) => g.badge_qualified_at).length, balance: kid.balance }, earned as EarnedBadge[]));
      }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [kid.id, kid.streak_count, kid.balance, goals]);

  return <>
    <div className="badge-summary-row">
      <strong>Badges <details className="badge-help"><summary aria-label="About badge tiers and earned counts">ⓘ</summary><p>T100 marks the badge tier. ×N shows how many times that badge was earned.</p></details></strong>
      <button className="badge-summary" onClick={() => dialog.current?.showModal()} aria-label={`${earnedCount} badges earned. View badge details`}>
        🏅 {badges ? `${earnedCount} badges earned` : "View badges"} <span aria-hidden="true">›</span>
      </button>
    </div>
    <dialog ref={dialog} className="badge-details-dialog" aria-label={`${kid.display_name}'s badges`}>
      <div className="row"><h2>{kid.display_name}’s badges</h2><button className="outlined sm" onClick={() => dialog.current?.close()}>Close</button></div>
      {error && <p role="alert">Couldn’t load badges.</p>}
      {!badges && !error && <p>Loading badges…</p>}
      {badges && <ul className="badge-details-list">{badges.map((badge) => <li key={badge.id} className={badge.earned ? "" : "muted"}>
        <span aria-hidden="true">{badge.icon}</span> <strong>{badge.label}</strong>{badge.tierCount !== undefined && <span className="badge-tier">T{badge.tierCount}</span>}{badge.earned ? <span>Earned</span> : <span>{badge.progress ? `Progress ${badge.progress}` : "Not earned"}</span>}
      </li>)}</ul>}
    </dialog>
  </>;
}
