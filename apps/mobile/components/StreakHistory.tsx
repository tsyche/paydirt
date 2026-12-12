import type { StreakHistoryEntry } from "@paydirt/shared";
import { ScrollView, StyleSheet, View } from "react-native";
import { useState } from "react";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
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

const dateLabel = new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

function HistoryRows({ rows, error }: { rows: StreakHistoryEntry[] | null; error: boolean }) {
  const { colors } = useTheme();
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {error && <Text accessibilityRole="alert">Couldn’t load streak history.</Text>}
      {!rows && !error && <Text>Loading…</Text>}
      {rows?.length === 0 && <Text>No recorded streaks yet.</Text>}
      {rows?.map((row) => {
        const first = dateLabel.format(new Date(`${row.first_day}T00:00:00Z`));
        const last = dateLabel.format(new Date(`${row.last_day}T00:00:00Z`));
        const milestones = Object.entries(row.milestones ?? {});
        return (
          <View key={row.id} style={[styles.entry, { backgroundColor: colors.surface, borderColor: colors.outlineVariant }]}>
            <Text variant="titleMedium">{`${row.days} ${row.days === 1 ? "day" : "days"}`}</Text>
            <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{first === last ? first : `${first} – ${last}`}</Text>
            {milestones.length > 0 && (
              <View style={[styles.milestones, { borderColor: colors.outlineVariant }]}>
                {milestones.map(([day, reward]) => (
                  <View key={day} style={styles.milestone}>
                    <Text variant="labelMedium" style={{ color: colors.onSurfaceVariant }}>{`Day ${day} reward`}</Text>
                    <Text variant="labelLarge" style={{ color: colors.primary }}>{`+${reward.amount} ${reward.currency}`}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { maxHeight: 360 },
  content: { gap: 10, paddingVertical: 12 },
  entry: { borderRadius: 14, borderWidth: 1, padding: 12, gap: 4 },
  milestones: { borderTopWidth: 1, marginTop: 6, paddingTop: 8, gap: 6 },
  milestone: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", justifyContent: "space-between", columnGap: 12 },
});
