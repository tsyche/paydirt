import type { StreakHistoryEntry } from "@paydirt/shared";
import { ScrollView } from "react-native";
import { useState } from "react";
import { Button, Dialog, Portal, Text } from "react-native-paper";
import { client } from "../lib/client";

export function StreakHistory({ child, days }: { child: string; days: number }) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<StreakHistoryEntry[] | null>(null);
  const [error, setError] = useState(false);

  function showHistory() {
    setOpen(true);
    setRows(null);
    setError(false);
    void client.listStreakHistory(child).then(setRows).catch(() => setError(true));
  }

  return (
    <>
      <Button mode={days > 0 ? "contained-tonal" : "text"} onPress={showHistory}>
        {days > 0 ? `🔥 ${days}-day streak` : "Streak history"}
      </Button>
      <Portal>
        <Dialog visible={open} onDismiss={() => setOpen(false)}>
          <Dialog.Title>Streak history</Dialog.Title>
          <Dialog.ScrollArea>
            {/* The history can grow independently of the badge shelf. */}
            <HistoryRows rows={rows} error={error} />
          </Dialog.ScrollArea>
          <Dialog.Actions>
            {error && <Button onPress={showHistory}>Retry</Button>}
            <Button onPress={() => setOpen(false)}>Close</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

function HistoryRows({ rows, error }: { rows: StreakHistoryEntry[] | null; error: boolean }) {
  return (
    <ScrollView style={{ maxHeight: 320 }}>
      {error && <Text>Couldn’t load streak history.</Text>}
      {!rows && !error && <Text>Loading…</Text>}
      {rows?.length === 0 && <Text>No recorded streaks yet.</Text>}
      {rows?.map((row) => (
        <Text key={row.id} style={{ marginVertical: 6 }}>
          {`${row.days} ${row.days === 1 ? "day" : "days"} · ${row.first_day} – ${row.last_day}`}
          {Object.entries(row.milestones ?? {}).map(([day, reward]) => `\nDay ${day} reward · ${reward.amount} ${reward.currency}`)}
        </Text>
      ))}
    </ScrollView>
  );
}
