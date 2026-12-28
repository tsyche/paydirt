import { useState } from "react";
import { Alert } from "react-native";
import { Button, Dialog, Portal, Text } from "react-native-paper";
import type { ImagePickerAsset } from "expo-image-picker";
import { DenialPhotoPicker } from "./DenialPhotos";
import { TextInput } from "./TextInput";
import { assignmentPartialPay, errorMessage, type Assignment, type Chore } from "@paydirt/shared";

export function PartialCredit({ assignment, chore, currency, maxPercent = 99, onApprove }: {
  assignment?: Assignment; chore: Chore; currency: string; maxPercent?: number; onApprove: (percent: number, photos: ImagePickerAsset[]) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [percent, setPercent] = useState("50");
  const [photos, setPhotos] = useState<ImagePickerAsset[]>([]);
  const [busy, setBusy] = useState(false);
  const value = Number(percent);
  const pay = assignmentPartialPay(assignment, chore, value);
  const minutes = pay.minutes + pay.bonusMinutes;
  const amount = `${pay.bucks} ${currency} + ${minutes} min${pay.bonusMinutes ? ` (${pay.bonusMinutes} bonus)` : ""}`;
  const valid = Number.isInteger(value) && value > 0 && value <= maxPercent && (pay.bucks > 0 || minutes > 0);
  return <>
    <Button mode="outlined" icon="percent" onPress={() => { setPhotos([]); setOpen(true); }} style={styles.trigger} contentStyle={styles.triggerContent}>
      Give partial credit
    </Button>
    <Portal><Dialog visible={open} onDismiss={() => { if (!busy) setOpen(false); }}>
      <Dialog.Title>Partial credit</Dialog.Title>
      <Dialog.Content style={styles.form}>
        {[25, 50, 75].filter((n) => n <= maxPercent).map((n) => <Button key={n} onPress={() => setPercent(String(n))}>{n}%</Button>)}
        <TextInput label={`Credit percent (1–${maxPercent})`} keyboardType="number-pad" value={percent} onChangeText={setPercent} />
        <Text>{amount}. This closes the chore; the remainder is not owed. Time grants cannot be undone.</Text>
        <DenialPhotoPicker assets={photos} onChange={setPhotos} disabled={busy} />
      </Dialog.Content>
      <Dialog.Actions>
        <Button disabled={busy} onPress={() => setOpen(false)}>Cancel</Button>
        <Button disabled={busy || !valid} onPress={async () => {
          setBusy(true);
          try { await onApprove(value, photos); setOpen(false); }
          catch (error) { Alert.alert("Partial credit failed", errorMessage(error)); }
          finally { setBusy(false); }
        }}>Approve {value}%</Button>
      </Dialog.Actions>
    </Dialog></Portal>
  </>;
}

const styles = {
  form: { gap: 8 },
  trigger: { borderRadius: 12 },
  triggerContent: { paddingVertical: 4 },
};
