import { useState, type ReactNode } from "react";
import { Alert, Modal, ScrollView, View } from "react-native";
import { Appbar, Button, Card, Text, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { errorMessage } from "@paydirt/shared";

/**
 * A settings card showing its current value. Edit opens a full-screen editor whose
 * title and Save stay at the top, so there is never a neighbouring Save to hit by mistake.
 */
export function SettingsSection({ kidName, title, name, summary, dirty, onOpen, onSave, children }: {
  kidName: string;
  title: string;
  /** The title as it reads mid-sentence, e.g. "delivery hours". */
  name: string;
  summary: ReactNode;
  dirty: boolean;
  /** Reset the draft from the stored record. */
  onOpen: () => void;
  onSave: () => Promise<void>;
  children: ReactNode;
}) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function edit() {
    onOpen();
    setError("");
    setMessage("");
    setOpen(true);
  }

  function close() {
    if (busy) return;
    if (!dirty) return setOpen(false);
    Alert.alert("Discard changes?", `You have unsaved changes to ${kidName}'s ${name}.`, [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard", style: "destructive", onPress: () => setOpen(false) },
    ]);
  }

  async function save() {
    setBusy(true);
    setError("");
    try {
      await onSave();
      setOpen(false);
      setMessage(`${title} saved.`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card style={{ borderRadius: 16 }}>
      <Card.Content style={{ gap: 8, paddingVertical: 16 }}>
        <Text variant="titleSmall">{title}</Text>
        {summary}
        {!!message && <Text>{message}</Text>}
        <Button mode="outlined" onPress={edit}>{`Edit ${name}`}</Button>
      </Card.Content>
      <Modal visible={open} onRequestClose={close} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.colors.background }}>
          <Appbar.Header statusBarHeight={0}>
            <Appbar.BackAction onPress={close} />
            <Appbar.Content title={`${kidName} · ${title}`} />
          </Appbar.Header>
          <View style={{ paddingHorizontal: 16, paddingBottom: 8, gap: 4 }}>
            <Button mode="contained" loading={busy} disabled={busy} onPress={save}>{`Save ${name}`}</Button>
            <Button disabled={busy} onPress={close}>Cancel</Button>
            {!!error && <Text style={{ color: theme.colors.error }}>{error}</Text>}
          </View>
          <ScrollView contentContainerStyle={{ padding: 16, gap: 12 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </Card>
  );
}
