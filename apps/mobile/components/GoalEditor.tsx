import { useState } from "react";
import { View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import {
  errorMessage, GOAL_DETAILS_MAX, GOAL_NAME_MAX, goalProgressTarget, goalTargetLabel,
  previewGoalTarget, type GoalTarget, type SavingsGoal,
} from "@paydirt/shared";
import { emptyGoalTarget, GoalTargetInput } from "./GoalTargetInput";
import { TextInput } from "./TextInput";

export function GoalEditor({ goal, title, currencyName, goodsRate, onSave, onClose }: {
  goal?: SavingsGoal;
  title: string;
  currencyName: string;
  goodsRate: number;
  onSave: (name: string, details: string, target?: GoalTarget) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState(goal?.name ?? "");
  const [details, setDetails] = useState(goal?.details ?? "");
  const [draft, setDraft] = useState(emptyGoalTarget);
  const [changeTarget, setChangeTarget] = useState(!goal);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const { colors } = useTheme();
  const preview = previewGoalTarget(Number(draft.raw), draft.unit, goodsRate);
  const valid = !!name.trim() && (!changeTarget || !!preview);

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      await onSave(name.trim(), details, changeTarget ? preview ?? undefined : undefined);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return <Portal>
    <Dialog visible dismissable={!busy} onDismiss={onClose}>
      <Dialog.Title>{title}</Dialog.Title>
      <Dialog.Actions>
        <Button onPress={onClose} disabled={busy}>Cancel</Button>
        <Button onPress={save} loading={busy} disabled={busy || !valid}>{goal ? "Save" : "Add"}</Button>
      </Dialog.Actions>
      <Dialog.Content>
        <View style={{ gap: 8 }}>
          {error ? <Text style={{ color: colors.error }} accessibilityLiveRegion="polite">{error}</Text> : null}
          <TextInput mode="outlined" label={goal ? "Goal name" : "What are they saving for?"} value={name} onChangeText={setName} maxLength={GOAL_NAME_MAX} autoFocus />
          {goal && <>
            <Text>{goalTargetLabel(goalProgressTarget(goal, goodsRate), goal.target_dollars, currencyName, goodsRate)}</Text>
            <Button onPress={() => setChangeTarget((value) => !value)}>{changeTarget ? "Keep current target" : "Change target"}</Button>
          </>}
          {changeTarget && <GoalTargetInput mode="outlined" currencyName={currencyName} goodsRate={goodsRate} value={draft} onChange={setDraft} style={{ flex: 1 }} />}
          <TextInput mode="outlined" label="Details (optional)" value={details} onChangeText={setDetails} maxLength={GOAL_DETAILS_MAX} multiline />
        </View>
      </Dialog.Content>
    </Dialog>
  </Portal>;
}
