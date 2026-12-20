"use client";

import { useEffect, useState } from "react";
import { computeBadges, countEarnedBadges } from "@paydirt/shared";
import type { User, SavingsGoal } from "@paydirt/shared";
import { client } from "../lib/client";

/** One-line badge count for a kid card. Per-badge detail lives in the mobile app. */
export function ParentBadgeSummary({ kid, goals }: { kid: User; goals: SavingsGoal[] }) {
  const [count, setCount] = useState<number | null>(null);
  const goalsAchieved = goals.filter((g) => g.badge_qualified_at).length;

  useEffect(() => {
    let active = true;
    client.getBadgeInputs(kid.id)
      .then(({ approvedCount, earned, kudosCount }) => {
        const badges = computeBadges({ approvedCount, streakDays: kid.streak_count ?? 0, goalsAchieved, balance: kid.balance }, earned);
        if (active) setCount(countEarnedBadges(badges, kudosCount));
      })
      .catch(() => { if (active) setCount(null); });
    return () => { active = false; };
  }, [kid.id, kid.streak_count, kid.balance, goalsAchieved]);

  return <div className="badge-summary-row" data-testid={`badge-count-${kid.id}`}>
    🏅 {count === null ? "Badges" : `${count} ${count === 1 ? "badge" : "badges"} earned`}
  </div>;
}
