"use client";

import { useState, type ComponentProps } from "react";
import { adjustmentToGrit, currencyAmountPreview } from "@paydirt/shared";

export function CurrencyAmountInput({ currency, goodsRate, label, value, onChange, ...props }:
  Omit<ComponentProps<"input">, "type" | "value" | "onChange"> & {
    currency: string;
    goodsRate: number;
    label: string;
    value: number;
    onChange: (grit: number) => void;
  }) {
  const [unit, setUnit] = useState<"grit" | "dollars">("grit");
  const [draft, setDraft] = useState<{ grit: number; dollars: string }>();
  const canUseDollars = Number.isFinite(goodsRate) && goodsRate > 0;
  const dollars = draft && Object.is(draft.grit, value) && unit === "dollars"
    ? draft.dollars
    : Number.isFinite(value) && value !== 0 && canUseDollars ? (value / goodsRate).toFixed(2) : "";
  const preview = currencyAmountPreview(value, unit, goodsRate, currency);

  return <div className="stack">
    <div className="inline">
      {(canUseDollars || unit === "dollars") && <select aria-label={`${label} unit`} value={unit} disabled={props.disabled} onChange={(event) => {
        if (event.target.value === "grit" && !Number.isFinite(value)) onChange(0);
        setUnit(event.target.value === "dollars" ? "dollars" : "grit");
      }}>
        <option value="grit">{currency}</option>
        <option value="dollars" disabled={!canUseDollars}>Dollars ($)</option>
      </select>}
      <input {...props} aria-label={unit === "dollars" ? `${label} in dollars ($)` : label}
        type="number" inputMode="decimal" min={unit === "dollars" ? 0 : props.min} step="any"
        value={unit === "dollars" ? dollars : Number.isFinite(value) ? value : ""} onChange={(event) => {
          const raw = event.target.value;
          if (unit === "grit") { onChange(Number(raw)); return; }
          const grit = raw ? adjustmentToGrit(Number(raw), "dollars", goodsRate) : 0;
          setDraft({ grit, dollars: raw });
          onChange(grit);
        }} />
    </div>
    {preview && <span className="muted" aria-live="polite">{preview}</span>}
    {unit === "dollars" && !Number.isFinite(value) && <span className="muted" aria-live="polite">
      Enter a dollar amount with no more than two decimal places.
    </span>}
  </div>;
}
