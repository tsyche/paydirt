import { useState } from "react";
import { Button, Dialog, IconButton, Portal, Text } from "react-native-paper";

/** Info icon explaining badge tier (T100) and earned-count (×N) markers. */
export function BadgeTierHelp() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton icon="information-outline" size={18} style={{ margin: 0 }} accessibilityLabel="About badge tiers and earned counts" onPress={() => setOpen(true)} />
      <Portal>
        <Dialog visible={open} onDismiss={() => setOpen(false)}>
          <Dialog.Title>Badge markers</Dialog.Title>
          <Dialog.Content><Text>T100 marks the badge tier. ×N shows how many times that badge was earned.</Text></Dialog.Content>
          <Dialog.Actions><Button onPress={() => setOpen(false)}>Close</Button></Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}
