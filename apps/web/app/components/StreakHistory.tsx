"use client";

import { useState } from "react";
import type { StreakHistoryEntry } from "@paydirt/shared";
import { client } from "../lib/client";

export function StreakHistory({ child }: { child: string }) {
  const [rows, setRows] = useState<StreakHistoryEntry[] | null>(null);
  const [error, setError] = useState(false);

  function load() {
    setError(false);
    void client.listStreakHistory(child).then(setRows).catch(() => setError(true));
  }

  return (
    <details onToggle={(event) => { if (event.currentTarget.open) load(); }}>
      <summary>Streak history</summary>
      {error && <p role="alert">Couldn’t load streak history. <button onClick={load}>Retry</button></p>}
      {!rows && !error && <p>Loading…</p>}
      {rows?.length === 0 && <p>No recorded streaks yet.</p>}
      {!!rows?.length && (
        <ul>
          {rows.map((row) => (
            <li key={row.id}>
              {`${row.days} ${row.days === 1 ? "day" : "days"} · ${row.first_day} – ${row.last_day}`}
              {Object.entries(row.milestones ?? {}).map(([day, reward]) => (
                <div key={day}>{`Day ${day} reward · ${reward.amount} ${reward.currency}`}</div>
              ))}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}
