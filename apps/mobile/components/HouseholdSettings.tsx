import { CurrencyAmountInput } from "./CurrencyAmountInput";
import { ExpiryPreview } from "./ExpiryPreview";
import { DeliverySchedule } from "./DeliverySchedule";
import { useEffect, useState, type ReactNode } from "react";
import { ScrollView, View } from "react-native";
import {
  Button,
  Dialog,
  IconButton,
  Portal,
  Switch,
  Text,
  } from "react-native-paper";
import { TextInput } from "./TextInput";
import { sortSchedule, type Household, type User } from "@paydirt/shared";
import { CURRENCY_PRESETS, DEFAULT_CURRENCY_NAME, currencyDisplayName, screenRate, errorMessage, featureTip, kudosDefaultBucks, timeBankCapMinutes } from "@paydirt/shared";
import { parseWeeklyEconomyAlertInputs, weeklyEconomyAlertInputs, WEEKLY_ECONOMY_ALERT_FIELDS, WEEKLY_ECONOMY_ALERT_HELP } from "@paydirt/shared";
import { client } from "../lib/client";

function SettingsGroup({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <View style={{ marginVertical: 8, borderWidth: 1, borderColor: "#888", borderRadius: 12 }}>
    <Button mode="text" icon={open ? "chevron-down" : "chevron-right"} accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} contentStyle={{ justifyContent: "flex-start", minHeight: 48 }}>{title}</Button>
    <View style={{ display: open ? "flex" : "none", padding: 12 }}>{children}</View>
  </View>;
}

/** Setting label with an info icon that reveals the shared feature tip inline (no hover on touch). */
function SettingLabel({ label, tip }: { label: string; tip?: string }) {
  const [shown, setShown] = useState(false);
  const text = tip ? featureTip(tip) : undefined;
  return (
    <View style={{ marginTop: 8, marginBottom: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Text variant="labelLarge">{label}</Text>
        {text ? (
          <IconButton
            icon="information-outline"
            size={16}
            accessibilityLabel={`About ${label}`}
            onPress={() => setShown((v) => !v)}
            style={{ margin: 0 }}
          />
        ) : null}
      </View>
      {shown && text ? (
        <Text variant="bodySmall" style={{ marginBottom: 4 }}>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

export function HouseholdSettings({
  household,
  visible,
  onDismiss,
  onSaved,
}: {
  household: Household;
  visible: boolean;
  onDismiss: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewedDays, setPreviewedDays] = useState<number | null>(null);
  const [form, setForm] = useState({
    currency_name: household.currency_name ?? "",
    bank_threshold: String(household.bank_threshold ?? 0),
    kudos_default_bucks: String(kudosDefaultBucks(household)),
    grant_weekday_window: household.grant_weekday_window ?? "",
    grant_day_windows: household.grant_day_windows ?? "",
    grant_weekend_window: household.grant_weekend_window ?? "",
    grant_timezone: household.grant_timezone || "America/Los_Angeles",
    grant_expiry_days: String(household.grant_expiry_days ?? 0),
    time_bank_cap_minutes: String(timeBankCapMinutes(household.time_bank_cap_minutes)),
    time_offer_daily_cap_minutes: String(household.time_offer_daily_cap_minutes ?? 0),
    time_offer_nudges_enabled: household.time_offer_nudges_enabled ?? false,
    time_offer_nudge_daily_limit: String(household.time_offer_nudge_daily_limit || 1),
    expiry_days: String(household.expiry_days ?? 0),
    goods_rate: String(household.goods_rate ?? 0),
    screen_rate: String(screenRate(household)),
    ...weeklyEconomyAlertInputs(household),
    nudge_hours: String(household.nudge_hours ?? 0),
    paused: household.paused ?? false,
    kids_see_balances: household.kids_see_balances ?? false,
    kids_see_stats: household.kids_see_stats ?? false,
    kids_see_heatmaps: household.kids_see_heatmaps ?? false,
    direct_time_bonus_excluded: household.direct_time_bonus_excluded ?? [],
    quiet_start: household.quiet_start ?? "",
    quiet_end: household.quiet_end ?? "",
    streak_bonus_3: String(household.streak_bonus_3 ?? 0),
    streak_bonus_7: String(household.streak_bonus_7 ?? 0),
    streak_bonus_14: String(household.streak_bonus_14 ?? 0),
    streak_bonus_30: String(household.streak_bonus_30 ?? 0),
    allowance_amount: String(household.allowance_amount ?? 0),
    allowance_cadence: household.allowance_cadence ?? "weekly",
  });
  const [parents, setParents] = useState<User[]>([]);
  const [parentsError, setParentsError] = useState(false);
  useEffect(() => {
    if (!visible) return;
    let active = true;
    client.listParents(household.id).then((rows) => {
      if (active) { setParents(rows); setParentsError(false); }
    }).catch(() => { if (active) setParentsError(true); });
    return () => { active = false; };
  }, [visible, household.id]);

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

  const num = (v: string) => (Number(v) >= 0 ? Number(v) : 0);

  const moneyFields = [form.bank_threshold, form.kudos_default_bucks, form.screen_rate, form.allowance_amount,
    form.streak_bonus_3, form.streak_bonus_7, form.streak_bonus_14, form.streak_bonus_30];
  const goodsRate = household.goods_rate ?? 0;
  const expiryDays = num(form.expiry_days);
  const needsPreview = expiryDays > 0 && expiryDays !== (household.expiry_days ?? 0);

  async function save() {
    if (moneyFields.some((value) => !Number.isFinite(Number(value)) || Number(value) < 0)) {
      setError("Check the reward amounts before saving.");
      return;
    }
    const bonusCap = Number(form.time_offer_daily_cap_minutes);
    const nudgeLimit = Number(form.time_offer_nudge_daily_limit);
    if (!Number.isSafeInteger(bonusCap) || bonusCap < 0 || !Number.isSafeInteger(nudgeLimit) || nudgeLimit < 1) {
      setError("Enter a whole bonus-minute cap of zero or more and at least one nudge per day.");
      return;
    }
    const bankLimit = Number(form.time_bank_cap_minutes);
    if (!Number.isSafeInteger(bankLimit) || bankLimit < 15) { setError("Enter a whole number of at least 15 minutes for the time bank limit."); return; }
    const thresholds = parseWeeklyEconomyAlertInputs(form);
    if (!thresholds) { setError("Enter non-negative dollar limits and whole screen minutes."); return; }
    if (needsPreview && previewedDays !== expiryDays) { setError("Wait for the expiry preview before saving."); return; }
    setBusy(true);
    setError("");
    try {
      await client.updateHousehold(household.id, {
        currency_name: form.currency_name.trim(),
        bank_threshold: num(form.bank_threshold),
        kudos_default_bucks: Math.max(1, num(form.kudos_default_bucks)),
        ...sortSchedule({
          grant_weekday_window: form.grant_weekday_window.trim(),
          grant_day_windows: form.grant_day_windows,
          grant_weekend_window: form.grant_weekend_window.trim(),
        }),
        grant_timezone: form.grant_timezone.trim(),
        grant_expiry_days: num(form.grant_expiry_days),
        time_bank_cap_minutes: bankLimit,
        time_offer_daily_cap_minutes: bonusCap,
        time_offer_nudges_enabled: form.time_offer_nudges_enabled,
        time_offer_nudge_daily_limit: nudgeLimit,
        expiry_days: num(form.expiry_days),
        goods_rate: num(form.goods_rate),
        screen_rate: num(form.screen_rate),
        ...thresholds,
        nudge_hours: num(form.nudge_hours),
        paused: form.paused,
        kids_see_balances: form.kids_see_balances,
        kids_see_stats: form.kids_see_stats,
        kids_see_heatmaps: form.kids_see_heatmaps,
        direct_time_bonus_excluded: form.direct_time_bonus_excluded,
        quiet_start: form.quiet_start,
        quiet_end: form.quiet_end,
        streak_bonus_3: num(form.streak_bonus_3),
        streak_bonus_7: num(form.streak_bonus_7),
        streak_bonus_14: num(form.streak_bonus_14),
        streak_bonus_30: num(form.streak_bonus_30),
        allowance_amount: num(form.allowance_amount),
        allowance_cadence: form.allowance_cadence === "daily" ? "daily" : "weekly",
      });
      onSaved();
      onDismiss();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onDismiss} style={{ maxHeight: "90%" }}>
        <Dialog.Title>Editing household settings</Dialog.Title>
        <Dialog.Actions>
          <Button onPress={onDismiss} disabled={busy}>
            Cancel
          </Button>
          <Button onPress={save} disabled={busy || (needsPreview && previewedDays !== expiryDays)} loading={busy}>
            Save
          </Button>
        </Dialog.Actions>
        <Dialog.ScrollArea>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: 8 }}>
            <SettingsGroup title="Currency">
            <SettingLabel label="Currency name" tip="currency_name" />
            <TextInput
              value={form.currency_name}
              placeholder={DEFAULT_CURRENCY_NAME}
              onChangeText={(v) => setForm((current) => ({ ...current, currency_name: v }))}
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label="Presets" tip="currency_presets" />
            <ScrollView horizontal style={{ marginBottom: 8 }}>
              {CURRENCY_PRESETS.map((p) => (
                <Button
                  key={p}
                  compact
                  mode={form.currency_name.trim() === p ? "contained" : "outlined"}
                  onPress={() => setForm((current) => ({ ...current, currency_name: p }))}
                  style={{ marginRight: 4 }}
                >
                  {p}
                </Button>
              ))}
            </ScrollView>

            </SettingsGroup>
            <SettingsGroup title="Screen-time delivery">
            <TextInput style={{ marginBottom: 12 }} label="Queued grant expires after days (0 = never)" keyboardType="number-pad" value={form.grant_expiry_days} onChangeText={(v) => setForm((current) => ({ ...current, grant_expiry_days: v }))} />
            <TextInput style={{ marginBottom: 12 }} label="Time bank limit per kid (minutes)" keyboardType="number-pad" value={form.time_bank_cap_minutes} onChangeText={(v) => setForm((current) => ({ ...current, time_bank_cap_minutes: v }))} />
            <DeliverySchedule value={form} onChange={(schedule) => setForm((old) => ({ ...old, ...schedule }))} />
            </SettingsGroup>
            <SettingsGroup title="Rewards and conversion">
            <SettingLabel label="Bank threshold (0 = off)" tip="bank_threshold" />
            <CurrencyAmountInput label="Bank threshold (0 = off)" currency={cur} goodsRate={goodsRate}
              value={form.bank_threshold} onChangeText={(v) => setForm((current) => ({ ...current, bank_threshold: v }))} />
            <SettingLabel label="Kudos default amount" tip="kudos_default_bucks" />
            <CurrencyAmountInput label="Kudos default amount" currency={cur} goodsRate={goodsRate}
              value={form.kudos_default_bucks} onChangeText={(v) => setForm((current) => ({ ...current, kudos_default_bucks: v }))} />
            <SettingLabel label="Rewards expire after days (0 = off)" tip="expiry_days" />
            <TextInput
              label="Rewards expire after days (0 = off)"
              keyboardType="numeric"
              value={form.expiry_days}
              onChangeText={(v) => setForm((current) => ({ ...current, expiry_days: v }))}
              style={{ marginBottom: 8 }}
            />
            <ExpiryPreview householdId={household.id} days={expiryDays} currency={cur} paused={form.paused} onReady={setPreviewedDays} />
            <SettingLabel label={`${cur} per $1 (0 = off)`} tip="goods_rate" />
            <TextInput
              keyboardType="numeric"
              value={form.goods_rate}
              onChangeText={(v) => setForm((current) => ({ ...current, goods_rate: v }))}
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label={`${cur} per screen-time minute`} tip="screen_rate" />
            <CurrencyAmountInput label="Screen-time price per minute" currency={cur} goodsRate={goodsRate}
              value={form.screen_rate} onChangeText={(v) => setForm((current) => ({ ...current, screen_rate: v }))} />
            </SettingsGroup>
            <SettingsGroup title="Notifications">
            <SettingLabel label="Nudge after hours unapproved (0 = off)" tip="nudge_hours" />
            <TextInput
              keyboardType="numeric"
              value={form.nudge_hours}
              onChangeText={(v) => setForm((current) => ({ ...current, nudge_hours: v }))}
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label="Quiet hours start" tip="quiet_start" />
            <TextInput
              value={form.quiet_start}
              onChangeText={(v) => setForm((current) => ({ ...current, quiet_start: v }))}
              placeholder="21:00"
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label="Quiet hours end" tip="quiet_end" />
            <TextInput
              value={form.quiet_end}
              onChangeText={(v) => setForm((current) => ({ ...current, quiet_end: v }))}
              placeholder="07:00"
              style={{ marginBottom: 8 }}
            />
            </SettingsGroup>
            <SettingsGroup title="Weekly economy alerts">
              <Text variant="bodySmall">{WEEKLY_ECONOMY_ALERT_HELP}</Text>
              {WEEKLY_ECONOMY_ALERT_FIELDS.map(({ key, label, whole }) => (
                <TextInput key={key} label={label} accessibilityLabel={label} placeholder="Off"
                  keyboardType={whole ? "number-pad" : "decimal-pad"} value={form[key]}
                  onChangeText={(value) => setForm((current) => ({ ...current, [key]: value }))}
                  style={{ marginBottom: 8 }} />
              ))}
            </SettingsGroup>
            <SettingsGroup title="Time asks and bonus chores">
              <TextInput label="Daily bonus-minute cap per kid (0 = off)" inputMode="numeric" value={form.time_offer_daily_cap_minutes}
                onChangeText={(value) => setForm((current) => ({ ...current, time_offer_daily_cap_minutes: value }))} />
              <SettingLabel label="Enable parent-sent bonus chore nudges" />
              <Switch accessibilityLabel="Enable parent-sent bonus chore nudges" value={form.time_offer_nudges_enabled}
                onValueChange={(value) => setForm((current) => ({ ...current, time_offer_nudges_enabled: value }))} />
              <TextInput label="Daily nudges per kid" inputMode="numeric" value={form.time_offer_nudge_daily_limit}
                onChangeText={(value) => setForm((current) => ({ ...current, time_offer_nudge_daily_limit: value }))} />
            </SettingsGroup>
            <SettingsGroup title="Household preferences">
            <Text style={{ marginBottom: 12 }}>The household timezone applies to chore resets, schedules, reminders, reports, and dates.</Text>
            <TextInput style={{ marginBottom: 12 }} label="Household timezone" placeholder="America/Los_Angeles" value={form.grant_timezone} onChangeText={(v) => setForm((current) => ({ ...current, grant_timezone: v }))} />
            <SettingLabel label="Vacation mode" tip="paused" />
            <Switch
              value={form.paused}
              onValueChange={(v) => setForm((current) => ({ ...current, paused: v }))}
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label="Kids see each other's stats" tip="kids_see_stats" />
            <Switch
              value={form.kids_see_stats}
              onValueChange={(v) => setForm((current) => ({ ...current, kids_see_stats: v }))}
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label="Kids see each other's heatmaps" tip="kids_see_heatmaps" />
            <Switch
              accessibilityLabel="Kids see each other's heatmaps"
              value={form.kids_see_heatmaps}
              onValueChange={(v) => setForm((current) => ({ ...current, kids_see_heatmaps: v }))}
              style={{ marginBottom: 8 }}
            />
            <SettingLabel label="Kids see each other's balance" tip="kids_see_balances" />
            <Switch
              value={form.kids_see_balances}
              onValueChange={(v) => setForm((current) => ({ ...current, kids_see_balances: v }))}
              style={{ marginBottom: 8 }}
            />
            </SettingsGroup>
            <SettingsGroup title="Direct bonus time access">
              {parentsError && <Text>Could not load parents.</Text>}
              {parents.map((parent) => (
                <View key={parent.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text>{parent.display_name}</Text>
                  <Switch accessibilityLabel={`Allow direct bonus time for ${parent.display_name}`}
                    value={!form.direct_time_bonus_excluded.includes(parent.id)}
                    onValueChange={(allowed) => setDirectTimeAllowed(parent.id, allowed)} />
                </View>
              ))}
            </SettingsGroup>
            <SettingsGroup title="Allowance">
            <SettingLabel label="Allowance amount (0 = off)" tip="allowance_amount" />
            <CurrencyAmountInput label="Allowance amount (0 = off)" currency={cur} goodsRate={goodsRate}
              value={form.allowance_amount} onChangeText={(v) => setForm((current) => ({ ...current, allowance_amount: v }))} />
            <SettingLabel label="Allowance cadence" tip="allowance_cadence" />
            <TextInput
              value={form.allowance_cadence}
              onChangeText={(v) => setForm((current) => ({ ...current, allowance_cadence: v === "daily" ? "daily" : "weekly" }))}
              style={{ marginBottom: 8 }}
            />
            </SettingsGroup>
            <SettingsGroup title="Streak bonuses">
            <SettingLabel label="3-day bonus" tip="streak_bonus_3" />
            <CurrencyAmountInput label="3-day bonus" currency={cur} goodsRate={goodsRate}
              value={form.streak_bonus_3} onChangeText={(v) => setForm((current) => ({ ...current, streak_bonus_3: v }))} />
            <SettingLabel label="7-day bonus" tip="streak_bonus_7" />
            <CurrencyAmountInput label="7-day bonus" currency={cur} goodsRate={goodsRate}
              value={form.streak_bonus_7} onChangeText={(v) => setForm((current) => ({ ...current, streak_bonus_7: v }))} />
            <SettingLabel label="14-day bonus" tip="streak_bonus_14" />
            <CurrencyAmountInput label="14-day bonus" currency={cur} goodsRate={goodsRate}
              value={form.streak_bonus_14} onChangeText={(v) => setForm((current) => ({ ...current, streak_bonus_14: v }))} />
            <SettingLabel label="30-day bonus" tip="streak_bonus_30" />
            <CurrencyAmountInput label="30-day bonus" currency={cur} goodsRate={goodsRate}
              value={form.streak_bonus_30} onChangeText={(v) => setForm((current) => ({ ...current, streak_bonus_30: v }))} />
            </SettingsGroup>
            {error ? <Text style={{ color: "red", marginBottom: 8 }}>{error}</Text> : null}
          </ScrollView>
        </Dialog.ScrollArea>
      </Dialog>
    </Portal>
  );
}
