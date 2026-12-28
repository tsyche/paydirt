import { CurrencyAmountInput } from "./CurrencyAmountInput";
import { goalBadgeStatus, roundGrit } from "@paydirt/shared";
import { KidPreview } from "../screens/KidPreview";
import { ChoreSummaryCard } from "./ChoreSummaryCard";
import { StreakHistory } from "./StreakHistory";
import { ParentBadgeSummary } from "./ParentBadgeSummary";
import { ConversationButton } from "./ChoreConversation";
import { EarnedTimeBank } from "./EarnedTimeBank";
import { TimeField } from "./TimeField";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, View, ScrollView, StyleSheet, RefreshControl } from "react-native";
import {
  Appbar,
  Card,
  Text,
  Chip,
  ProgressBar,
  Portal,
  Dialog,
  Switch,
  Button,
  IconButton,
  Snackbar,
  SegmentedButtons,
  useTheme,
} from "react-native-paper";
import { TextInput } from "./TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Assignment, Chore, Household, SavingsGoal, User, BonusMode } from "@paydirt/shared";
import { dollarBankWarningLevel, dollarBankWarningTitle, adjustmentToGrit, currencyAmountPreview, type AdjustmentUnit } from "@paydirt/shared";
import { GoalEditor } from "./GoalEditor";
import { goalProgressTarget, goalTargetLabel, KUDOS_REASON_MAX, avatarUrl, currencyDisplayName, featureTip, errorMessage, kidAccent, kudosDefaultBucks, assignmentPayLabel, householdDateTime, effectiveGoodsRate, formatTime12, validateBalanceAdjustment, validKudosReward, submitAdjustBonus, partialBonusMessage } from "@paydirt/shared";
import { client } from "../lib/client";
import { isNetworkError } from "../lib/reachability";
import { useReachability } from "../lib/useReachability";
import { ClaimHero } from "./ClaimHero";
import { DeliveryOverrides } from "./DeliveryOverrides";
import { ChunkyButton } from "./ChunkyButton";
import { SettingsSection } from "./SettingsSection";
import { KidAppearanceCard } from "./KidAppearanceCard";
import { changeAvatar } from "../lib/uploadAvatar";
import { OfflineBanner } from "./OfflineBanner";

type Expanded = Assignment & { expand?: { chore?: Chore } };

const STATUS_LABEL: Record<string, string> = {
  assigned: "To do",
  completed: "Waiting",
  approved: "Approved",
  rejected: "Try again",
};

/**
 * Parent's per-kid drill-in: one child at a time. The claim hero up top, a quick
 * bonus/deduct, then goals, recent earnings, and (collapsed) active chores — so a
 * parent can see exactly where a kid stands without scanning the whole family.
 */
export function KidDetail({
  kidId,
  household,
  onClose,
  onOpenLedger,
}: {
  kidId: string;
  household: Household | null;
  onClose: () => void;
  onOpenLedger?: (kidId: string) => void;
}) {
  const theme = useTheme();
  const [preview, setPreview] = useState(false);
  const [kid, setKid] = useState<User | null>(null);
  const [assignments, setAssignments] = useState<Expanded[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [history, setHistory] = useState<Expanded[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [snack, setSnack] = useState("");
  const [tipKey, setTipKey] = useState<string | null>(null);

  const [adjustOpen, setAdjustOpen] = useState(false);
  const [selectedAdjustMode, setAdjustMode] = useState<BonusMode>("grit");
  const canGiveTime = !household?.direct_time_bonus_excluded?.includes(client.currentUser?.id ?? "");
  const adjustMode = canGiveTime ? selectedAdjustMode : "grit";
  const [bonusRequestKey, setBonusRequestKey] = useState("");
  const [adjustSign, setAdjustSign] = useState<1 | -1>(1);
  const [amount, setAmount] = useState("");
  const [amountUnit, setAmountUnit] = useState<AdjustmentUnit>("grit");
  const [timeAmount, setTimeAmount] = useState("");
  const [reason, setReason] = useState("");
  // Partial success: the time half already landed; a retry must only send grit.
  const [timeApplied, setTimeApplied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [kudosOpen, setKudosOpen] = useState(false);
  const [kudosAmount, setKudosAmount] = useState("");
  const [kudosMinutes, setKudosMinutes] = useState("");
  const [kudosRequestKey, setKudosRequestKey] = useState("");
  const [kudosReason, setKudosReason] = useState("");
  const [goalOpen, setGoalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<SavingsGoal>();
  const [openGoal, setOpenGoal] = useState<string | null>(null);
  const [goalsOpen, setGoalsOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [activeOpen, setActiveOpen] = useState(false);

  const currencyName = currencyDisplayName(household);
  const goodsRate = effectiveGoodsRate(kid?.goods_rate, household?.goods_rate);
  const dollarBankWarning = dollarBankWarningLevel(kid?.balance ?? 0, goodsRate);
  const kudosGrit = Number(kudosAmount);
  const kudosTime = canGiveTime ? Number(kudosMinutes) : 0;
  const validKudos = validKudosReward(kudosGrit, kudosTime);
  const adjustmentAmount = Number(amount.replace(",", "."));
  const adjustmentGrit = adjustSign * adjustmentToGrit(adjustmentAmount, amountUnit, goodsRate);
  const adjustmentPreview = currencyAmountPreview(Math.abs(adjustmentGrit), amountUnit, goodsRate, currencyName);
  const dollarValue =
    kid && goodsRate > 0 ? (kid.balance / goodsRate).toFixed(2) : null;

  const reload = useCallback(async () => {
    setRefreshing(true);
    try {
      const [freshKid, list, gs, hist] = await Promise.all([
        client.pb.collection("users").getOne<User>(kidId),
        client.listActiveAssignmentsForChild(kidId),
        client.listGoals(kidId),
        client.listApprovedHistory(kidId, 25),
      ]);
      setKid(freshKid);
      setAssignments(list as Expanded[]);
      setGoals(gs);
      setHistory(hist as Expanded[]);
    } catch (e) {
      // Network failures already surface via the offline banner — an extra
      // toast on top would just be noise. Anything else still gets one.
      if (!isNetworkError(e)) setSnack(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }, [kidId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Retry automatically on reconnect instead of waiting for pull-to-refresh.
  const reachable = useReachability();
  const wasReachable = useRef(reachable);
  useEffect(() => {
    if (reachable === "online" && wasReachable.current === "offline") void reload();
    wasReachable.current = reachable;
  }, [reachable, reload]);

  function openAdjust() {
    setAdjustMode("grit");
    setBonusRequestKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setAdjustSign(1);
    setAmount("");
    setAmountUnit("grit");
    setTimeAmount("");
    setReason("");
    setTimeApplied(false);
    setAdjustOpen(true);
  }

  async function saveAdjust() {
    const grit = adjustmentGrit;
    const minutes = Number(timeAmount);
    const invalid = validateBalanceAdjustment({ mode: adjustMode, grit, minutes, reason }, adjustSign < 0);
    if (invalid) {
      setSnack(invalid);
      return;
    }
    setSaving(true);
    const result = await submitAdjustBonus(
      {
        giveTime: timeApplied
          ? async () => {}
          : () => adjustSign < 0
            ? client.deductSavedTime(kidId, minutes, reason, bonusRequestKey)
            : client.giveBonusMinutes(kidId, minutes, reason, bonusRequestKey),
        giveGrit: () => client.adjustBalance(kidId, grit, reason.trim() || "Manual adjustment"),
      },
      adjustMode,
    );
    setSaving(false);
    if (result.error) {
      const detail = errorMessage(result.error);
      const partial = partialBonusMessage(result.applied, detail);
      if (result.applied === "time") setTimeApplied(true);
      setSnack(partial ? `${partial}. Retry sends only the missing half.` : detail);
      return;
    }
    setAdjustOpen(false);
    setSnack(adjustSign < 0 ? "Balance reduced." : "Balance adjustment saved.");
    await reload();
  }

  function openKudos() {
    setKudosAmount("");
    setKudosMinutes("");
    setKudosRequestKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
    setKudosReason("");
    setKudosOpen(true);
  }

  async function saveKudos() {
    if (!validKudos) return;
    setSaving(true);
    try {
      await client.giveKudos(kidId, kudosGrit, kudosReason, kudosTime, kudosRequestKey);
      setKudosOpen(false);
      setSnack("Kudos sent ⭐");
      await reload();
    } catch (e) {
      setSnack(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  function removeGoal(g: SavingsGoal) {
    Alert.alert("Delete goal", `Delete the "${g.name}" goal? Their balance isn't affected.`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          client
            .deleteGoal(g.id)
            .then(() => reload())
            .catch((e) => setSnack(errorMessage(e)));
        },
      },
    ]);
  }

  const accent = kidAccent(kid?.color, theme.colors.primary);
  const toDo = assignments.filter((a) => a.status === "assigned").length;

  if (preview && kid) {
    return <KidPreview kid={kid} onClose={() => setPreview(false)} />;
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.BackAction onPress={onClose} />
        <Appbar.Content title={kid?.display_name ?? "Kid"} />
        <Appbar.Action icon="information-outline" accessibilityLabel="About balance adjustments and Kudos"
          onPress={() => setTipKey("balance_actions")} />
      </Appbar.Header>

      <OfflineBanner />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
      >
        {kid && (
          <ClaimHero
            name={kid.display_name}
            avatar={kid.avatar_emoji || "🧒"}
            avatarUri={avatarUrl(client.pb, kid, "100x100")}
            onAvatarPress={() => void changeAvatar(kid.id, setSnack).then((ok) => { if (ok) void reload(); })}
            balance={kid.balance}
            currencyName={currencyName}
            dollarValue={dollarValue}
            toDoLabel={toDo === 0 ? "No chores in progress" : `${toDo} chore${toDo === 1 ? "" : "s"} in progress`}
            accent={accent}
            headerAction={(
              <IconButton
                icon="account-eye-outline"
                mode="contained"
                size={26}
                containerColor={theme.colors.surface}
                iconColor={theme.colors.onSurface}
                style={styles.previewButton}
                accessibilityLabel={`View as ${kid.display_name}`}
                accessibilityHint="Opens the read-only kid preview"
                onPress={() => setPreview(true)}
              />
            )}
          />
        )}
        {dollarBankWarning !== 0 && <Text variant="labelLarge" style={{ color: dollarBankWarning === 100 ? theme.colors.error : theme.colors.tertiary }}>
          {dollarBankWarningTitle(dollarBankWarning)}
        </Text>}
        <View style={styles.adjustRow}>
          <ChunkyButton tile label="Adjust balances" icon="tune-variant" disabled={!kid} onPress={openAdjust} style={styles.adjustBtn} />
          <ChunkyButton tile label="Kudos" icon="star" disabled={!kid} onPress={openKudos} style={styles.adjustBtn} />
        </View>
        <View style={styles.accountDetails}>
          {kid && <StreakHistory child={kidId} days={kid.streak_count ?? 0} />}
          {kid && <ParentBadgeSummary kid={kid} goals={goals} />}
          <EarnedTimeBank childId={kidId} />
        </View>

        <Text
          variant="labelLarge"
          accessibilityRole="button"
          accessibilityState={{ expanded: goalsOpen }}
          onPress={() => setGoalsOpen((v) => !v)}
          style={[styles.section, { color: theme.colors.onSurfaceVariant }]}
        >
          {goalsOpen ? "▾" : "▸"} GOALS {goals.length > 0 ? `(${goals.length})` : ""}
        </Text>
        {goalsOpen && (<Button mode="outlined" icon="flag-plus" onPress={() => { setEditingGoal(undefined); setGoalOpen(true); }} style={{ alignSelf: "flex-start" }}>
          Set a goal
        </Button>)}
        {!goalsOpen ? null : goals.length === 0 ? (
          <Text style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}>No savings goals yet.</Text>
        ) : (
          goals.map((g) => {
            const target = goalProgressTarget(g, goodsRate);
            const progress = g.achieved ? 1 : Math.max(0, Math.min((kid?.balance ?? 0) / target, 1));
            return (
              <Card key={g.id} style={styles.card}>
                <Card.Content>
                  <View style={styles.rowBetween}>
                    <Text
                      variant="titleSmall"
                      style={styles.flex}
                      numberOfLines={openGoal === g.id ? undefined : 1}
                      onPress={() => setOpenGoal(openGoal === g.id ? null : g.id)}
                    >
                      {g.achieved ? "🏆 " : ""}{g.name}
                    </Text>
                    <IconButton icon="pencil-outline" size={18} accessibilityLabel={`Edit goal ${g.name}`}
                      onPress={() => { setEditingGoal(g); setGoalOpen(true); }} style={{ margin: 0 }} />
                    <IconButton
                      icon="delete-outline"
                      size={18}
                      accessibilityLabel={`Delete goal ${g.name}`}
                      onPress={() => removeGoal(g)}
                      style={{ margin: 0 }}
                    />
                  </View>
                  <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                    {g.achieved ? "Done · " : `${roundGrit(kid?.balance ?? 0)} / `}{goalTargetLabel(target, g.target_dollars, currencyName, goodsRate)}
                  </Text>
                  <ProgressBar progress={progress} style={styles.bar} color={accent} />
                  <Text variant="bodySmall">{goalBadgeStatus(g, currencyName)}</Text>
                  {openGoal === g.id && (
                    <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant, marginTop: 6 }}>
                      {g.details || "No details."}
                    </Text>
                  )}
                </Card.Content>
              </Card>
            );
          })
        )}

        <Text
          variant="labelLarge"
          accessibilityRole="button"
          accessibilityState={{ expanded: recentOpen }}
          onPress={() => setRecentOpen((v) => !v)}
          style={[styles.section, { color: theme.colors.onSurfaceVariant }]}
        >
          {recentOpen ? "▾" : "▸"} RECENT EARNINGS
        </Text>
        {!recentOpen ? null : history.length === 0 ? (
          <Text style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}>No approved chores yet.</Text>
        ) : (
          <>
            {history.slice(0, 3).map((a) => (
              <ChoreSummaryCard
                key={a.id}
                title={`${a.expand?.chore?.name ?? "Chore"}${a.reaction ? `  ${a.reaction}` : ""}`}
                detail={householdDateTime(a.approved_at || a.updated)}
                reward={`+${a.expand?.chore ? assignmentPayLabel(a, a.expand.chore, "", a.credit_percent) : "?"}${a.credit_percent && a.credit_percent < 100 ? ` (${a.credit_percent}%)` : ""}`}
              >
                <ConversationButton assignmentId={a.id} />
              </ChoreSummaryCard>
            ))}
            {onOpenLedger && (
              <Button mode="text" compact onPress={() => onOpenLedger(kidId)} style={{ alignSelf: "flex-start" }}>
                More in ledger →
              </Button>
            )}
          </>
        )}

        <Text
          variant="labelLarge"
          accessibilityRole="button"
          accessibilityState={{ expanded: activeOpen }}
          onPress={() => setActiveOpen((v) => !v)}
          style={[styles.section, { color: theme.colors.onSurfaceVariant }]}
        >
          {activeOpen ? "▾" : "▸"} ACTIVE CHORES {assignments.length > 0 ? `(${assignments.length})` : ""}
        </Text>
        {!activeOpen ? null : assignments.length === 0 ? (
          <Text style={[styles.empty, { color: theme.colors.onSurfaceVariant }]}>Nothing assigned right now.</Text>
        ) : (
          assignments.map((a) => (
            <Card key={a.id} style={styles.card}>
              <Card.Content style={styles.rowBetween}>
                <Text variant="titleSmall" style={styles.flex}>
                  {a.expand?.chore?.race && !a.time_offer_bonus_minutes ? "🏁 " : ""}{a.expand?.chore?.name ?? "Chore"}
                  {!!a.time_offer_bonus_minutes && a.expand?.chore ? ` · ${assignmentPayLabel(a, a.expand.chore, currencyName)}` : ""}
                </Text>
                <ConversationButton assignmentId={a.id} />
                <Chip compact>{STATUS_LABEL[a.status] ?? a.status}</Chip>
              </Card.Content>
            </Card>
          ))
        )}

        <Text
          variant="labelLarge"
          accessibilityRole="button"
          accessibilityState={{ expanded: settingsOpen }}
          onPress={() => setSettingsOpen((v) => !v)}
          style={[styles.section, { color: theme.colors.onSurfaceVariant }]}
        >
          {settingsOpen ? "▾" : "▸"} SETTINGS
        </Text>
        {settingsOpen && <>

        {kid && (
          <KidAppearanceCard key={`${kid.id}-${kid.avatar ?? ""}`} kid={kid} onSaved={() => void reload()} />
        )}

        {kid && (
          <DigestCard key={`digest-${kid.id}`} kid={kid} onSaved={() => void reload()} />
        )}

        {kid && (
          <Card style={styles.card}>
            <Card.Content style={styles.rowBetween}>
              <View style={styles.flex}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text variant="titleSmall">Calm mode</Text>
                  <IconButton icon="information-outline" size={16} onPress={() => setTipKey("calm_mode")} style={{ margin: 0 }} />
                </View>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Quieter home screen: no badge shelf, confetti, or count-up. Saved as soon as you tap.
                </Text>
              </View>
              <Switch
                value={!!kid.calm_mode}
                onValueChange={(next) =>
                  void client.pb
                    .collection("users")
                    .update(kid.id, { calm_mode: next })
                    .then(() => reload())
                    .catch((e) => setSnack(errorMessage(e)))
                }
              />
            </Card.Content>
          </Card>
        )}

        {kid && (
          <Card style={styles.card}>
            <Card.Content style={styles.rowBetween}>
              <View style={styles.flex}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text variant="titleSmall">Simplified mode</Text>
                  <IconButton icon="information-outline" size={16} onPress={() => setTipKey("simplified_mode")} style={{ margin: 0 }} />
                </View>
                <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                  Bigger buttons and icons, minimal reading. Saved as soon as you tap.
                </Text>
              </View>
              <Switch
                value={!!kid.simplified_mode}
                onValueChange={(next) =>
                  void client.pb
                    .collection("users")
                    .update(kid.id, { simplified_mode: next })
                    .then(() => reload())
                    .catch((e) => setSnack(errorMessage(e)))
                }
              />
            </Card.Content>
          </Card>
        )}

        {kid && (
          <DeliveryOverrides key={`delivery-${kid.id}`} kid={kid} household={household} onSaved={reload} />
        )}

        {kid && (
          <FamilyLinkCard key={kid.id} kid={kid} onSaved={() => void reload()} />
        )}
        </>}
      </ScrollView>

      <Portal>
        <Dialog visible={adjustOpen} onDismiss={() => { if (!saving) setAdjustOpen(false); }}>
          <Dialog.Title>Adjust balances</Dialog.Title>
          <Dialog.Actions>
            <Button disabled={saving} onPress={() => setAdjustOpen(false)}>Cancel</Button>
            <Button onPress={() => {
              const confirm = () => void saveAdjust();
              if (adjustSign > 0 && adjustMode === "time") Alert.alert("Give bonus time?", `Give ${timeAmount} minutes? This cannot be undone.`, [
                { text: "Cancel", style: "cancel" }, { text: "Give time", onPress: confirm },
              ]);
              else if (adjustMode === "both" && !timeApplied) Alert.alert("Give grit + time?", `Give ${timeAmount} minutes and ${adjustmentGrit} grit to ${kid?.display_name ?? "this kid"}? Time cannot be undone.`, [
                { text: "Cancel", style: "cancel" }, { text: "Give both", onPress: confirm },
              ]);
              else confirm();
            }} disabled={saving || validateBalanceAdjustment({ mode: adjustMode, grit: adjustmentGrit, minutes: Number(timeAmount), reason }, adjustSign < 0) !== null}>
              Apply
            </Button>
          </Dialog.Actions>
          <Dialog.ScrollArea><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.adjustFields}>
            <Text variant="bodySmall">Ledger adjustment only</Text>
            <SegmentedButtons value={String(adjustSign)} onValueChange={(value) => {
              setAdjustSign(value === "1" ? 1 : -1);
              if (value === "-1" && adjustMode === "both") setAdjustMode("grit");
            }} buttons={[{ value: "1", label: "Add", disabled: saving || timeApplied }, { value: "-1", label: "Remove", disabled: saving || timeApplied }]} />
            {canGiveTime && <SegmentedButtons value={adjustMode} onValueChange={(value) => setAdjustMode(value as BonusMode)} buttons={[
              { value: "grit", label: currencyName, disabled: saving || timeApplied },
              { value: "time", label: "Screen time", disabled: saving || timeApplied },
              ...(adjustSign > 0 ? [{ value: "both", label: "Both", disabled: saving || timeApplied }] : []),
            ]} />}
            {timeApplied && <Text>Grit + time already started — this retry only sends the grit half.</Text>}
            {(adjustMode === "time" || adjustMode === "both") && <Text>{adjustSign < 0 ? "Removes saved minutes only." : "5–120 minutes in five-minute steps. Delivery follows the time window."}</Text>}
            {adjustMode !== "time" && (
              <>
                <Button disabled={saving || (amountUnit === "grit" && !(goodsRate > 0))} onPress={() => {
                  setAmountUnit(amountUnit === "grit" ? "dollars" : "grit");
                  setAmount("");
                }}>
                  {amountUnit === "grit" ? "Use dollars ($)" : `Use ${currencyName}`}
                </Button>
                <TextInput
                  mode="outlined"
                  label={amountUnit === "dollars" ? "Dollar amount ($)" : adjustMode === "both" ? `Grit (${currencyName})` : `Amount (${currencyName})`}
                  value={amount}
                  onChangeText={setAmount}
                  keyboardType="decimal-pad"
                  disabled={saving}
                />
                {adjustmentPreview && <Text accessibilityLiveRegion="polite">{adjustmentPreview}</Text>}
                {amountUnit === "dollars" && !Number.isFinite(adjustmentGrit) && <Text accessibilityLiveRegion="polite">
                  Enter a dollar amount with no more than two decimal places.
                </Text>}
              </>
            )}
            {adjustMode !== "grit" && (
              <TextInput
                mode="outlined"
                label={adjustSign < 0 ? "Saved minutes to remove" : "Minutes to give"}
                value={timeAmount}
                onChangeText={setTimeAmount}
                keyboardType="number-pad"
                disabled={saving || timeApplied}
              />
            )}
            <TextInput
              mode="outlined"
              label={adjustSign > 0 ? "Reason (optional)" : "Reason"}
              maxLength={500}
              value={reason}
              onChangeText={setReason}
              style={styles.reasonInput}
              disabled={saving || timeApplied}
            />
          </ScrollView></Dialog.ScrollArea>
        </Dialog>
      </Portal>

      <Portal>
        <Dialog visible={kudosOpen} onDismiss={() => { if (!saving) setKudosOpen(false); }}>
          <Dialog.Title>Give kudos to {kid?.display_name ?? "this kid"}</Dialog.Title>
          <Dialog.Actions>
            <Button disabled={saving} onPress={() => setKudosOpen(false)}>Cancel</Button>
            <Button onPress={() => {
              if (!kudosTime) { void saveKudos(); return; }
              Alert.alert("Give Kudos with screen time?", `${kudosTime} minutes will be sent in the allowed delivery window.`, [
                { text: "Cancel", style: "cancel" }, { text: "Give Kudos", onPress: () => void saveKudos() },
              ]);
            }} disabled={saving || !validKudos}>
              Give
            </Button>
          </Dialog.Actions>
          <Dialog.ScrollArea><ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.adjustFields}>
            <Text variant="bodySmall">Adds 1 Kudos</Text>
            <TextInput mode="outlined" label="What did they do well?" value={kudosReason}
              onChangeText={setKudosReason} maxLength={KUDOS_REASON_MAX} multiline style={styles.reasonInput} disabled={saving} />
            {kudosOpen && <CurrencyAmountInput mode="outlined" currency={currencyName} goodsRate={goodsRate}
              label={`${currencyName} reward (optional)`} value={kudosAmount} onChangeText={setKudosAmount} disabled={saving} />}
            <Button compact onPress={() => setKudosAmount(String(kudosDefaultBucks(household)))} disabled={saving}>
              Use usual {currencyName} amount
            </Button>
            {canGiveTime && <TextInput mode="outlined" label="Screen minutes (optional)" value={kudosMinutes}
              onChangeText={setKudosMinutes} keyboardType="number-pad" disabled={saving} />}
            {canGiveTime && <Text variant="bodySmall">Give 5–120 minutes in five-minute steps.</Text>}
          </ScrollView></Dialog.ScrollArea>
        </Dialog>
      </Portal>

      {goalOpen && <GoalEditor goal={editingGoal}
        title={editingGoal ? `Editing ${editingGoal.name}` : `Set a goal for ${kid?.display_name ?? "them"}`}
        currencyName={currencyName} goodsRate={goodsRate} onClose={() => setGoalOpen(false)}
        onSave={async (name, details, target) => {
          if (editingGoal) await client.updateGoal(editingGoal.id, name, details, target);
          else if (target) await client.createGoal(kidId, name, target, 0, details);
          setSnack(editingGoal ? "Goal updated" : "Goal added 🎯");
          await reload();
        }} />}

      <Snackbar visible={!!snack} onDismiss={() => setSnack("")} duration={4000}>
        {snack}
      </Snackbar>
      <Portal>
        <Dialog visible={tipKey !== null} onDismiss={() => setTipKey(null)}>
          <Dialog.Title>{tipKey === "balance_actions" ? "Adjust balances or Kudos?" : "What is this?"}</Dialog.Title>
          <Dialog.Content>
            <Text>{tipKey ? featureTip(tipKey) : ""}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setTipKey(null)}>OK</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </SafeAreaView>
  );
}

/** Per-kid daily "chores today" summary push times (weekday / weekend, HH:MM; blank = off). */
function DigestCard({ kid, onSaved }: { kid: User; onSaved: () => void }) {
  const stored = () => ({ digest_weekday: kid.digest_weekday ?? "", digest_weekend: kid.digest_weekend ?? "" });
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);
  const valid = (v: string) => v === "" || /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
  const shown = (v: string) => (v ? formatTime12(v) : "not set");

  return (
    <SettingsSection
      kidName={kid.display_name}
      title="Chore summary"
      name="chore summary"
      summary={<Text>{`Weekdays ${shown(stored().digest_weekday)} · Weekends ${shown(stored().digest_weekend)}`}</Text>}
      dirty={JSON.stringify(before) !== JSON.stringify(draft)}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => {
        if (!valid(draft.digest_weekday) || !valid(draft.digest_weekend)) throw new Error("Use 24-hour HH:MM, like 14:45 (or leave blank)");
        await client.pb.collection("users").update(kid.id, draft);
        onSaved();
      }}
    >
      <Text variant="bodySmall">{featureTip("chore_digest")}</Text>
      <TimeField label="Weekdays" value={draft.digest_weekday} onChange={(v) => setDraft((d) => ({ ...d, digest_weekday: v }))} />
      <TimeField label="Weekends" value={draft.digest_weekend} onChange={(v) => setDraft((d) => ({ ...d, digest_weekend: v }))} />
    </SettingsSection>
  );
}

/** Per-kid Family Link target for automatic screen-time grants. */
function FamilyLinkCard({ kid, onSaved }: { kid: User; onSaved: () => void }) {
  const stored = () => ({ fl_child_id: kid.fl_child_id ?? "", fl_device_id: kid.fl_device_id ?? "" });
  const [before, setBefore] = useState(stored);
  const [draft, setDraft] = useState(stored);

  return (
    <SettingsSection
      kidName={kid.display_name}
      title="Family Link"
      name="Family Link"
      summary={<Text>{stored().fl_child_id && stored().fl_device_id ? "Connected" : "Not set"}</Text>}
      dirty={JSON.stringify(before) !== JSON.stringify(draft)}
      onOpen={() => { setBefore(stored()); setDraft(stored()); }}
      onSave={async () => {
        await client.pb.collection("users").update(kid.id, { fl_child_id: draft.fl_child_id.trim(), fl_device_id: draft.fl_device_id.trim() });
        onSaved();
      }}
    >
      <Text variant="bodySmall">{featureTip("fl_ids")}</Text>
      <TextInput dense label="Child ID" value={draft.fl_child_id} onChangeText={(v) => setDraft((d) => ({ ...d, fl_child_id: v }))} autoCapitalize="none" />
      <TextInput dense label="Device ID" value={draft.fl_device_id} onChangeText={(v) => setDraft((d) => ({ ...d, fl_device_id: v }))} autoCapitalize="none" />
    </SettingsSection>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  previewButton: { width: 48, height: 48, margin: 0 },
  adjustRow: { flexDirection: "row", alignSelf: "center", width: "100%", maxWidth: 340, gap: 12, marginTop: 4 },
  accountDetails: { marginTop: 8, gap: 12 },
  adjustFields: { gap: 8, paddingVertical: 12 },
  adjustBtn: { flex: 1, minWidth: 0 },
  section: { marginTop: 10, letterSpacing: 1, fontSize: 11 },
  empty: { fontSize: 14, opacity: 0.7 },
  card: { borderRadius: 16 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  flex: { flex: 1 },
  bar: { marginTop: 8, height: 8, borderRadius: 4 },
  reasonInput: { marginTop: 8 },
});
