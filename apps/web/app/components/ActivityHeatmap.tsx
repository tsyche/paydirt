"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { activityDayLabel, activityRange, activityWeeks, getHouseholdTimeZone, type ActivityDay, type User } from "@paydirt/shared";
import { client } from "../lib/client";

const LEVEL_COLORS = [0, 28, 48, 72, 100];
const KEY_OFFSETS: Record<string, number> = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 };

export function ActivityHeatmap({ kids, currencyName }: { kids: User[]; currencyName: string }) {
  const { start, end } = activityRange(false);
  const zone = getHouseholdTimeZone();
  const scope = `${kids.map((kid) => kid.id).join(",")}:${start}:${end}:${zone}`;
  const [result, setResult] = useState<{ scope: string; days: ActivityDay[] }>();
  const [selected, setSelected] = useState("");
  const [hovered, setHovered] = useState("");
  const [failed, setFailed] = useState("");
  const scroll = useRef<HTMLDivElement>(null);
  const cells = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    let current = true;
    void client.getActivityDays(kids.map((kid) => kid.id), { start, end }).then((value) => {
      if (!current) return;
      setResult({ scope, days: value });
      setFailed("");
    }, () => { if (current) setFailed(scope); });
    return () => { current = false; };
  }, [kids, start, end, scope]);

  const days = result?.scope === scope && failed !== scope ? result.days : [];
  const first = days[0]?.date;
  useEffect(() => {
    if (first && scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [first]);

  const active = days.find((day) => day.date === selected) ?? days.at(-1);
  const detail = days.find((day) => day.date === hovered) ?? active;
  const weeks = activityWeeks(days);

  function move(event: KeyboardEvent<HTMLButtonElement>, date: string) {
    const offset = KEY_OFFSETS[event.key];
    if (offset === undefined && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const index = days.findIndex((day) => day.date === date);
    const target = event.key === "Home" ? 0 : event.key === "End" ? days.length - 1 : index + offset;
    const next = days[Math.max(0, Math.min(days.length - 1, target))];
    setHovered("");
    if (next) cells.current.get(next.date)?.focus();
  }

  return (
    <section className="activity-heatmap" aria-label="Household chore activity">
      <h3>Chore activity · Last 52 weeks</h3>
      {failed === scope && <p role="alert">Could not load chore activity.</p>}
      {failed !== scope && !active && <p>Loading chore activity…</p>}
      {active && (
        <>
          <div className="activity-heatmap-scroll" ref={scroll} onPointerLeave={() => setHovered("")}>
            <div className="activity-heatmap-grid" role="group" aria-label="Activity days. Use arrow keys to move between days.">
              {weeks.map((week, weekIndex) => (
                <div className="activity-heatmap-week" key={weekIndex}>
                  {week.map((day, weekday) => day ? (
                    <button
                      type="button"
                      key={day.date}
                      ref={(node) => {
                        if (node) cells.current.set(day.date, node);
                        else cells.current.delete(day.date);
                      }}
                      className="activity-heatmap-day"
                      style={{ background: `color-mix(in srgb, var(--md-primary) ${LEVEL_COLORS[day.intensity]}%, var(--md-surface-container-high))` }}
                      aria-label={activityDayLabel(day, currencyName)}
                      aria-pressed={day.date === active.date}
                      tabIndex={day.date === active.date ? 0 : -1}
                      onKeyDown={(event) => move(event, day.date)}
                      onFocus={() => { setSelected(day.date); setHovered(""); }}
                      onClick={() => setSelected(day.date)}
                      onPointerEnter={(event) => { if (event.pointerType === "mouse") setHovered(day.date); }}
                    />
                  ) : <span key={weekday} aria-hidden="true" />)}
                </div>
              ))}
            </div>
          </div>
          <p className="activity-heatmap-details" role="status">{activityDayLabel(detail ?? active, currencyName)}</p>
        </>
      )}
    </section>
  );
}
