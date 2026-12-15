import { timeBankWarningLevel, type TimeBankWarningLevel } from "./timeBank";

// Currency display naming. `households.currency_name` is per-household
// configurable; when unset the app shows DEFAULT_CURRENCY_NAME instead of the
// old "parentBucks" placeholder. PRESETS are the themed suggestions offered in
// the parent settings UI (Grit is the top pick for the Goldrush identity).

export const DEFAULT_CURRENCY_NAME = "Grit";

export const CURRENCY_PRESETS = ["Grit", "Nuggets", "Gold", "Karats"] as const;

export type CurrencyPreset = (typeof CURRENCY_PRESETS)[number];

/** Display name for a household's currency: trimmed `currency_name`, else the default. */
export function currencyDisplayName(household?: { currency_name?: string } | null): string {
  return household?.currency_name?.trim() || DEFAULT_CURRENCY_NAME;
}

/** Round displayed Grit totals. Keep the original value for ledger math and conversions. */
export function roundGrit(total: number): number {
  return Math.round(total) + 0;
}

export const DOLLAR_BANK_LIMIT = 100;

export function dollarBankWarningLevel(balance: number, goodsRate: number): TimeBankWarningLevel | 0 {
  return goodsRate > 0 && Number.isFinite(goodsRate)
    ? timeBankWarningLevel(balance, DOLLAR_BANK_LIMIT * goodsRate)
    : 0;
}

export function dollarBankWarningTitle(level: TimeBankWarningLevel): string {
  return level === 100 ? `Money bank full ($${DOLLAR_BANK_LIMIT})` : `Money bank at least ${level}% full`;
}
