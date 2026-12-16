import { useState } from "react";
import { StyleSheet } from "react-native";
import { Button, Dialog, Text } from "react-native-paper";
import type { ImagePickerAsset } from "expo-image-picker";
import { errorMessage } from "@paydirt/shared";
import { DenialPhotoPicker, sendBackWithPhotos } from "./DenialPhotos";
import { TextInput } from "./TextInput";

/** Reason (and optional photos) for sending a chore back; open while assignmentId is set. */
export function SendBackDialog({ assignmentId, onCancel, onSent }: {
  assignmentId: string | null;
  onCancel: () => void;
  onSent: () => Promise<void>;
}) {
  const [shownFor, setShownFor] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [photos, setPhotos] = useState<ImagePickerAsset[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  // Start blank each time the dialog opens; keep the text while it closes.
  if (assignmentId !== shownFor) {
    setShownFor(assignmentId);
    if (assignmentId !== null) {
      setReason("");
      setPhotos([]);
      setError("");
    }
  }

  async function send() {
    if (!assignmentId || sending) return;
    setSending(true);
    setError("");
    try {
      await sendBackWithPhotos(assignmentId, reason.trim(), photos);
      await onSent();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog visible={assignmentId !== null} dismissable={!sending} onDismiss={onCancel}>
      <Dialog.Title>Send chore back</Dialog.Title>
      <Dialog.Content>
        <Text variant="bodyMedium">Tell them what to fix. They will see this message.</Text>
        <TextInput
          mode="outlined"
          label="What needs redone?"
          value={reason}
          onChangeText={setReason}
          multiline
          maxLength={1000}
          autoFocus
          style={styles.input}
        />
        <DenialPhotoPicker assets={photos} onChange={setPhotos} disabled={sending} />
        {!!error && <Text accessibilityRole="alert">{error}</Text>}
      </Dialog.Content>
      <Dialog.Actions>
        <Button disabled={sending} onPress={onCancel}>Cancel</Button>
        <Button mode="contained" loading={sending} disabled={sending} onPress={() => void send()}>Send back</Button>
      </Dialog.Actions>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  input: { marginTop: 12 },
});
