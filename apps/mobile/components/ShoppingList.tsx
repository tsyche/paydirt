import { useKidPreview } from "../lib/kidPreview";
import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Button, Card, Dialog, Portal, Text } from "react-native-paper";
import { errorMessage, type ShoppingItem } from "@paydirt/shared";
import { client } from "../lib/client";
import { TextInput } from "./TextInput";

export function ShoppingListButton({ parent = false, simple = false }: { parent?: boolean; simple?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button mode="outlined" icon="cart-outline" contentStyle={simple ? styles.largeButton : undefined} onPress={() => setOpen(true)}>
        {parent ? "Shopping list" : "We’re out of something"}
      </Button>
      {open && <ShoppingList parent={parent} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShoppingList({ parent, onClose }: { parent: boolean; onClose: () => void }) {
  const previewChild = useKidPreview();
  const [rows, setRows] = useState<ShoppingItem[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [history, setHistory] = useState(false);

  async function reload() {
    setRows(await client.listShoppingItems(previewChild));
  }

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    const refresh = () => {
      void client.listShoppingItems(previewChild).then((items) => { if (active) setRows(items); })
        .catch((e) => { if (active) setError(errorMessage(e)); });
    };
    refresh();
    if (parent) void client.subscribeToShoppingList(refresh).then((stop) => {
      if (!active) stop();
      else { unsubscribe = stop; refresh(); }
    }).catch(() => {});
    return () => { active = false; unsubscribe?.(); };
  }, [parent, previewChild]);

  async function run(action?: () => Promise<unknown>) {
    if (busy || (previewChild && action)) return;
    setBusy(true);
    setError("");
    try {
      if (action) await action();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const open = rows?.filter((row) => row.status === "requested") ?? [];
  const past = rows?.filter((row) => row.status !== "requested") ?? [];
  const staples = new Map<string, { name: string; count: number }>();
  if (!parent) {
    for (const row of rows ?? []) {
      const previous = staples.get(row.name_key);
      staples.set(row.name_key, { name: previous?.name ?? row.name, count: (previous?.count ?? 0) + 1 });
    }
    for (const row of open) staples.delete(row.name_key);
  }
  const tiles = [...staples.values()].filter((entry) => entry.count >= 3).sort((a, b) => b.count - a.count).slice(0, 6);

  return (
    <Portal>
      <Dialog visible dismissable={!busy} onDismiss={onClose} style={styles.dialog}>
        <Dialog.Title>{parent ? "Shopping list" : "We’re out of…"}</Dialog.Title>
        <Dialog.Content>
          <TextInput label="Item name" maxLength={80} value={name} onChangeText={setName} disabled={busy || !!previewChild}
            returnKeyType="done" onSubmitEditing={() => {
              if (name.trim()) void run(async () => { await client.requestShoppingItem(name); setName(""); });
            }} />
          <Button mode="contained" icon="plus" disabled={busy || !!previewChild || !name.trim()} onPress={() => void run(async () => {
            await client.requestShoppingItem(name);
            setName("");
          })}>Add item</Button>
          {!!error && <Text accessibilityRole="alert" style={styles.error}>{error}</Text>}
        </Dialog.Content>
        <Dialog.ScrollArea style={styles.list}>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            {tiles.length > 0 && <View style={styles.staples}>
              {tiles.map((tile) => <Button key={tile.name} mode="contained-tonal" icon="plus" disabled={busy || !!previewChild}
                onPress={() => void run(() => client.requestShoppingItem(tile.name))}>{tile.name}</Button>)}
            </View>}
            {rows && <Text variant="titleSmall">{parent ? "To buy" : "My requests"}</Text>}
            {!rows && !error && <Text>Loading shopping list…</Text>}
            {rows && open.length === 0 && <Text>No items to buy.</Text>}
            {open.map((row) => (
              <Card key={row.id} mode="outlined">
                <Card.Content>
                  <Text variant="titleMedium">{row.name}</Text>
                  {parent && !!row.expand?.requested_by?.length && <Text variant="bodySmall">
                    {row.expand.requested_by.map((user) => user.display_name).join(", ")}
                  </Text>}
                  {parent && <View style={styles.actions}>
                    <Button compact disabled={busy || !!previewChild} onPress={() => void run(() => client.resolveShoppingItem(row.id, "dismissed"))}>Dismiss</Button>
                    <Button compact mode="contained-tonal" icon="check" disabled={busy || !!previewChild} onPress={() => void run(() => client.resolveShoppingItem(row.id, "bought"))}>Bought</Button>
                  </View>}
                </Card.Content>
              </Card>
            ))}
            {past.length > 0 && <Button compact onPress={() => setHistory((current) => !current)}>{history ? "Hide history" : "Show history"}</Button>}
            {history && past.map((row) => <View key={row.id} style={styles.historyRow}>
              <Text style={styles.historyName}>{row.name}</Text><Text variant="labelMedium">{row.status === "bought" ? "Bought" : "Dismissed"}</Text>
            </View>)}
          </ScrollView>
        </Dialog.ScrollArea>
        <Dialog.Actions>
          <Button disabled={busy || !!previewChild} onPress={() => void run()}>Refresh</Button>
          <Button disabled={busy || !!previewChild} onPress={onClose}>Close</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  largeButton: { minHeight: 56 },
  dialog: { maxHeight: "90%" },
  list: { maxHeight: 350, flexShrink: 1 },
  content: { gap: 10, paddingVertical: 12 },
  actions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 6, marginTop: 6 },
  staples: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  historyRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: 12 },
  historyName: { flex: 1 },
  error: { marginTop: 8 },
});
