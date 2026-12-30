"use client";

import { CurrencyAmountInput } from "./CurrencyAmountInput";
import { ExpiryPreview } from "./ExpiryPreview";
import { DeliverySchedule } from "./DeliverySchedule";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Household, User } from "@paydirt/shared";
import { CURRENCY_PRESETS, DEFAULT_CURRENCY_NAME, currencyDisplayName, featureTip, kudosDefaultBucks, screenRate, sortSchedule, timeBankCapMinutes } from "@paydirt/shared";
import { parseWeeklyEconomyAlertInputs, weeklyEconomyAlertInputs, WEEKLY_ECONOMY_ALERT_FIELDS, WEEKLY_ECONOMY_ALERT_HELP } from "@paydirt/shared";
import { client } from "../lib/client";

function Tip({ k }: { k: string }) {
  const root = useRef<HTMLSpanElement>(null);
  const [hover, setHover] = useState(false);
  const [focus, setFocus] = useState(false);
  const [tapped, setTapped] = useState(false);
  const open = hover || focus || tapped;
  useEffect(() => {
    if (!open) return;
    const close = () => { setHover(false); setFocus(false); setTapped(false); };
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  const t = featureTip(k);
  if (!t) return null;
  return (
    <span
      ref={root}
      className="settings-tip"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => { setHover(false); setTapped(false); }}
    >
      <button
        type="button"
        aria-label="More info"
        // Inside a <label>: stop the click from focusing the field.
        onClick={(e) => { e.preventDefault(); setTapped((value) => !value); }}
        onFocus={(e) => setFocus(e.currentTarget.matches(":focus-visible"))}
        onBlur={() => setFocus(false)}
        style={{
          cursor: "help",
          marginLeft: 4,
          padding: 0,
          border: 0,
          background: "none",
          color: "var(--muted, #888)",
          fontSize: 12,
        }}
      >
        ⓘ
      </button>
      {open && (
        <span role="note" className="settings-tip-content">
          {t}
        </span>
      )}
    </span>
  );
}

export function HouseholdSettings({
  household,
  onSaved,
}: {
  household: Household;
  onSaved: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewedDays, setPreviewedDays] = useState<number | null>(null);
  const savedForm = () => ({
    currency_name: household.currency_name ?? "",
    bank_threshold: household.bank_threshold ?? 0,
    kudos_default_bucks: kudosDefaultBucks(household),
    grant_weekday_window: household.grant_weekday_window ?? "",
    grant_day_windows: household.grant_day_windows ?? "",
    grant_weekend_window: household.grant_weekend_window ?? "",
    grant_timezone: household.grant_timezone || "America/Los_Angeles",
    grant_expiry_days: household.grant_expiry_days ?? 0,
    time_bank_cap_minutes: timeBankCapMinutes(household.time_bank_cap_minutes),
    time_offer_daily_cap_minutes: household.time_offer_daily_cap_minutes ?? 0,
    time_offer_nudges_enabled: household.time_offer_nudges_enabled ?? false,
    time_offer_nudge_daily_limit: household.time_offer_nudge_daily_limit || 1,
    expiry_days: household.expiry_days ?? 0,
    goods_rate: household.goods_rate ?? 0,
    screen_rate: screenRate(household),
    ...weeklyEconomyAlertInputs(household),
    nudge_hours: household.nudge_hours ?? 0,
    paused: household.paused ?? false,
    kids_see_balances: household.kids_see_balances ?? false,
    kids_see_stats: household.kids_see_stats ?? false,
    kids_see_heatmaps: household.kids_see_heatmaps ?? false,
    direct_time_bonus_excluded: household.direct_time_bonus_excluded ?? [],
    quiet_start: household.quiet_start ?? "",
    quiet_end: household.quiet_end ?? "",
    streak_bonus_3: household.streak_bonus_3 ?? 0,
    streak_bonus_7: household.streak_bonus_7 ?? 0,
    streak_bonus_14: household.streak_bonus_14 ?? 0,
    streak_bonus_30: household.streak_bonus_30 ?? 0,
    allowance_amount: household.allowance_amount ?? 0,
    allowance_cadence: household.allowance_cadence ?? "weekly",
  });
  const [form, setForm] = useState(savedForm);
  const [parents, setParents] = useState<User[]>([]);
  const [parentsError, setParentsError] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    client.listParents(household.id).then((rows) => {
      if (active) { setParents(rows); setParentsError(false); }
    }).catch(() => { if (active) setParentsError(true); });
    return () => { active = false; };
  }, [open, household.id]);

  function setDirectTimeAllowed(id: string, allowed: boolean) {
    setForm((current) => ({
      ...current,
      direct_time_bonus_excluded: allowed
        ? current.direct_time_bonus_excluded.filter((excluded) => excluded !== id)
        : [...current.direct_time_bonus_excluded, id],
    }));
  }

  // Labels follow the currency name as it is typed, not the saved one.
  const cur = currencyDisplayName({ currency_name: form.currency_name });

  const goodsRate = household.goods_rate ?? 0;
  const moneyFields = [form.bank_threshold, form.kudos_default_bucks, form.screen_rate, form.allowance_amount,
    form.streak_bonus_3, form.streak_bonus_7, form.streak_bonus_14, form.streak_bonus_30];
  const needsPreview = form.expiry_days > 0 && form.expiry_days !== (household.expiry_days ?? 0);

  async function save() {
    if (moneyFields.some((value) => !Number.isFinite(value) || value < 0)) {
      setError("Check the reward amounts before saving.");
      return;
    }
    if (!Number.isSafeInteger(form.time_bank_cap_minutes) || form.time_bank_cap_minutes < 15) {
      setError("Enter a whole number of at least 15 minutes for the time bank limit.");
      return;
    }
    if (!Number.isSafeInteger(form.time_offer_daily_cap_minutes) || form.time_offer_daily_cap_minutes < 0 ||
        !Number.isSafeInteger(form.time_offer_nudge_daily_limit) || form.time_offer_nudge_daily_limit < 1) {
      setError("Enter a whole bonus-minute cap of zero or more and at least one nudge per day.");
      return;
    }
    const thresholds = parseWeeklyEconomyAlertInputs(form);
    if (!thresholds) {
      setError("Enter non-negative dollar limits and whole screen minutes.");
      return;
    }
    if (needsPreview && previewedDays !== form.expiry_days) { setError("Wait for the expiry preview before saving."); return; }
    setBusy(true);
    setError("");
    try {
      await client.updateHousehold(household.id, {
        ...sortSchedule(form),
        ...thresholds,
        kudos_default_bucks: Math.max(1, form.kudos_default_bucks),
        currency_name: form.currency_name.trim(),
      });
      setOpen(false);
      onSaved();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="outlined sm" onClick={() => { setForm(savedForm()); setError(""); setOpen(true); }}>
        ⚙️ Settings{household.paused ? " · 🏖️ paused" : ""}
      </button>
    );
  }

  const num = (v: string) => (Number(v) >= 0 ? Number(v) : 0);

  // Portal to <body> so the modal escapes the app bar's backdrop-filter, which
  // would otherwise make position:fixed anchor to the 64px bar (clipping the top).
  return createPortal(
    <div className="settings-panel">
      <div className="edit-header">
        <div className="edit-header-bar">
          <strong>Editing household settings</strong>
          <span className="edit-header-actions">
            <button className="primary sm" onClick={save} disabled={busy || (needsPreview && previewedDays !== form.expiry_days)}>{busy ? "Saving…" : "Save"}</button>
            <button className="sm" disabled={busy} onClick={() => { setOpen(false); setError(""); }}>Cancel</button>
          </span>
        </div>
        {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
      </div>

      <div className="stack" style={{ gap: 6 }}>
        <details className="settings-group"><summary>Currency and reward defaults</summary>
        <div className="settings-row">
          <label>Currency name <Tip k="currency_name" /></label>
          <input
            value={form.currency_name}
            placeholder={DEFAULT_CURRENCY_NAME}
            onChange={(e) => setForm({ ...form, currency_name: e.target.value })}
            style={{ width: 140 }}
          />
        </div>
        <div className="settings-row">
          <label aria-label="Currency presets">Presets <Tip k="currency_presets" /></label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {CURRENCY_PRESETS.map((preset) => (
              <button
                key={preset}
                className="sm"
                aria-pressed={form.currency_name.trim() === preset}
                onClick={() => setForm({ ...form, currency_name: preset })}
                style={
                  form.currency_name.trim() === preset
                    ? { fontWeight: 700, textDecoration: "underline" }
                    : undefined
                }
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
        <div className="settings-row">
          <label>Bank threshold <Tip k="bank_threshold" /> <span className="muted">(0 = off)</span></label>
          <CurrencyAmountInput label="Bank threshold (0 = off)" currency={cur} goodsRate={goodsRate}
            value={form.bank_threshold} onChange={(value) => setForm({ ...form, bank_threshold: value })}
            min={0} style={{ width: 90 }} />
        </div>
        <div className="settings-row">
          <label>⭐ Kudos default amount <Tip k="kudos_default_bucks" /></label>
          <CurrencyAmountInput label="Kudos default amount" currency={cur} goodsRate={goodsRate}
            value={form.kudos_default_bucks} onChange={(value) => setForm({ ...form, kudos_default_bucks: value })}
            min={1} style={{ width: 90 }} />
        </div>
        </details>
        <details className="settings-group"><summary>Screen-time delivery</summary>
        <div className="settings-row">
          <label>Queued grant expires after days (0 = never)
            <input type="number" min={0} max={365} value={form.grant_expiry_days} onChange={(e) => setForm({ ...form, grant_expiry_days: Number(e.target.value) })} />
          </label>
        </div>
        <div className="settings-row">
          <label>Time bank limit per kid (minutes)
            <input type="number" min={15} step={1} value={form.time_bank_cap_minutes} onChange={(e) => setForm({ ...form, time_bank_cap_minutes: Number(e.target.value) })} />
          </label>
        </div>
        <DeliverySchedule value={form} onChange={(schedule) => setForm((old) => ({ ...old, ...schedule }))} />
        </details>
        <details className="settings-group"><summary>Reward expiry and conversion</summary>
        <div className="settings-row">
          <label>Rewards expire after days <Tip k="expiry_days" /> <span className="muted">(0 = off)</span></label>
          <input
            aria-label="Rewards expire after days"
            type="number"
            min={0}
            value={form.expiry_days}
            onChange={(e) => setForm({ ...form, expiry_days: num(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
        <ExpiryPreview householdId={household.id} days={form.expiry_days} currency={cur} paused={form.paused} onReady={setPreviewedDays} />
        <div className="settings-row">
          <label>{cur} per $1 <Tip k="goods_rate" /> <span className="muted">(0 = off)</span></label>
          <input
            type="number"
            min={0}
            value={form.goods_rate}
            onChange={(e) => setForm({ ...form, goods_rate: num(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
        <div className="settings-row">
          <label>📱 {cur} per screen-time minute <Tip k="screen_rate" /></label>
          <CurrencyAmountInput label="Screen-time price per minute" currency={cur} goodsRate={goodsRate}
            value={form.screen_rate} onChange={(value) => setForm({ ...form, screen_rate: value })}
            min={0} style={{ width: 90 }} />
        </div>
        </details>
        <details className="settings-group"><summary>Notifications</summary>
        <div className="settings-row">
          <label>Nudge after hours unapproved <Tip k="nudge_hours" /> <span className="muted">(0 = off)</span></label>
          <input
            type="number"
            min={0}
            value={form.nudge_hours}
            onChange={(e) => setForm({ ...form, nudge_hours: num(e.target.value) })}
            style={{ width: 90 }}
          />
        </div>
        <div className="settings-row">
          <label>🌙 Quiet hours start <Tip k="quiet_start" /> <span className="muted">(no notifications after)</span></label>
          <input
            type="time"
            value={form.quiet_start}
            onChange={(e) => setForm({ ...form, quiet_start: e.target.value })}
            style={{ width: 110 }}
          />
        </div>
        <div className="settings-row">
          <label>☀️ Quiet hours end <Tip k="quiet_end" /> <span className="muted">(resume notifications)</span></label>
          <input
            type="time"
            value={form.quiet_end}
            onChange={(e) => setForm({ ...form, quiet_end: e.target.value })}
            style={{ width: 110 }}
          />
        </div>
        </details>
        <details className="settings-group"><summary>Time asks and bonus chores</summary>
          <div className="settings-row"><label>Daily bonus-minute cap per kid <span className="muted">(0 = off)</span>
            <input type="number" min={0} step={1} value={form.time_offer_daily_cap_minutes}
              onChange={(e) => setForm({ ...form, time_offer_daily_cap_minutes: Number(e.target.value) })} />
          </label></div>
          <div className="settings-row"><label>
            <input type="checkbox" checked={form.time_offer_nudges_enabled}
              onChange={(e) => setForm({ ...form, time_offer_nudges_enabled: e.target.checked })} /> Enable parent-sent bonus chore nudges
          </label></div>
          <div className="settings-row"><label>Daily nudges per kid
            <input type="number" min={1} step={1} value={form.time_offer_nudge_daily_limit}
              onChange={(e) => setForm({ ...form, time_offer_nudge_daily_limit: Number(e.target.value) })} />
          </label></div>
        </details>
        <details className="settings-group"><summary>Weekly economy alerts</summary>
          <p className="muted">{WEEKLY_ECONOMY_ALERT_HELP}</p>
          {WEEKLY_ECONOMY_ALERT_FIELDS.map(({ key, label, whole }) => (
            <div className="settings-row" key={key}>
              <label htmlFor={key}>{label}</label>
              <input id={key} type="number" min={0} step={whole ? 1 : "any"} placeholder="Off"
                value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                style={{ width: 90 }} />
            </div>
          ))}
        </details>
        <details className="settings-group"><summary>Household preferences</summary>
        <div className="settings-row">
          <label>Household timezone (dates, resets, reminders, and schedules)
            <input placeholder="America/Los_Angeles" value={form.grant_timezone} onChange={(e) => setForm({ ...form, grant_timezone: e.target.value.trim() })} />
          </label>
        </div>
        <div className="settings-row">
          <label>🏖️ Vacation mode <Tip k="paused" /> <span className="muted">(pause reminders &amp; expiry)</span></label>
          <input
            type="checkbox"
            checked={form.paused}
            onChange={(e) => setForm({ ...form, paused: e.target.checked })}
          />
        </div>
        <div className="settings-row">
          <label>🏆 Kids see each other's stats <Tip k="kids_see_stats" /></label>
          <input
            type="checkbox"
            checked={form.kids_see_stats}
            onChange={(e) => setForm({ ...form, kids_see_stats: e.target.checked })}
          />
        </div>
        <div className="settings-row">
          <label>
            <input type="checkbox" checked={form.kids_see_heatmaps}
              onChange={(e) => setForm({ ...form, kids_see_heatmaps: e.target.checked })} />
            Kids see each other's heatmaps
          </label>
          <Tip k="kids_see_heatmaps" />
        </div>
        <div className="settings-row">
          <label>👀 Kids see each other's balance <Tip k="kids_see_balances" /></label>
          <input
            type="checkbox"
            checked={form.kids_see_balances}
            onChange={(e) => setForm({ ...form, kids_see_balances: e.target.checked })}
          />
        </div>
        </details>
        <details className="settings-group"><summary>Direct bonus time access</summary>
          {parentsError && <p>Could not load parents.</p>}
          {parents.map((parent) => (
            <label key={parent.id} style={{ display: "block" }}>
              <input type="checkbox" checked={!form.direct_time_bonus_excluded.includes(parent.id)}
                onChange={(event) => setDirectTimeAllowed(parent.id, event.target.checked)} />
              {parent.display_name}
            </label>
          ))}
        </details>
        <details className="settings-group"><summary>Allowance and streak bonuses</summary>
        <div className="settings-row">
          <label>💵 Allowance amount <Tip k="allowance_amount" /> <span className="muted">(0 = off)</span></label>
          <CurrencyAmountInput label="Allowance amount (0 = off)" currency={cur} goodsRate={goodsRate}
            value={form.allowance_amount} onChange={(value) => setForm({ ...form, allowance_amount: value })}
            min={0} style={{ width: 90 }} />
        </div>
        <div className="settings-row">
          <label>💵 Allowance cadence <Tip k="allowance_cadence" /></label>
          <select
            value={form.allowance_cadence}
            onChange={(e) => setForm({ ...form, allowance_cadence: e.target.value as "daily" | "weekly" })}
            style={{ width: 110 }}
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </select>
        </div>
        <div style={{ marginTop: 8, fontWeight: 600, fontSize: 13 }}>
          🔥 Streak milestone bonuses <Tip k="streak_bonus_3" /> <span className="muted">(0 = use default)</span>
        </div>
        {(
          [
            { key: "streak_bonus_3", label: "3-day bonus", placeholder: "5" },
            { key: "streak_bonus_7", label: "7-day bonus", placeholder: "15" },
            { key: "streak_bonus_14", label: "14-day bonus", placeholder: "40" },
            { key: "streak_bonus_30", label: "30-day bonus", placeholder: "100" },
          ] as const
        ).map(({ key, label, placeholder }) => (
          <div className="settings-row" key={key}>
            <label>{label} <Tip k={key} /></label>
            <CurrencyAmountInput label={label} currency={cur} goodsRate={goodsRate} min={0}
              value={form[key]} onChange={(value) => setForm({ ...form, [key]: value })}
              placeholder={placeholder} style={{ width: 90 }} />
          </div>
        ))}
        </details>
      </div>

    </div>,
    document.body,
  );
}
