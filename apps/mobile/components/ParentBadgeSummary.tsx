import { useEffect, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import { computeBadges, type Badge, type EarnedBadge, type SavingsGoal, type User } from "@paydirt/shared";
import { client } from "../lib/client";
import { BadgeTierHelp } from "./BadgeTierHelp";

/** Parent-facing badge banner for one kid: earned count plus a dialog listing every badge. Mirrors the web ParentBadgeSummary. */
export function ParentBadgeSummary({ kid, goals }: { kid: User; goals: SavingsGoal[] }) {
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const [badges, setBadges] = useState<Badge[] | null>(null);
  const [error, setError] = useState(false);
  const earnedCount = badges?.filter((b) => b.earned).length ?? 0;
  const goalsAchieved = goals.filter((g) => g.badge_qualified_at).length;

  useEffect(() => {
    let active = true;
    setError(false);
    Promise.all([client.listApprovedHistory(kid.id, 500), client.listEarnedBadges(kid.id)])
      .then(([history, earned]) => {
        if (active) setBadges(computeBadges({ approvedCount: history.length, streakDays: kid.streak_count ?? 0, goalsAchieved, balance: kid.balance }, earned as EarnedBadge[]));
      })
      .catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [kid.id, kid.streak_count, kid.balance, goalsAchieved]);

  return (
    <>
      <View style={styles.row}>
        <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>Badges</Text>
        <BadgeTierHelp />
      </View>
      <Button mode="contained-tonal" onPress={() => setOpen(true)} accessibilityLabel={`${earnedCount} badges earned. View badge details`}>
        {badges ? `🏅 ${earnedCount} badges earned` : "🏅 View badges"}
      </Button>
      <Portal>
        <Dialog visible={open} onDismiss={() => setOpen(false)}>
          <Dialog.Title>{`${kid.display_name}’s badges`}</Dialog.Title>
          <Dialog.ScrollArea>
            <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
              {error && <Text accessibilityRole="alert">Couldn’t load badges.</Text>}
              {!badges && !error && <Text>Loading badges…</Text>}
              {badges?.map((b) => (
                <View key={b.id} style={[styles.item, { backgroundColor: theme.colors.surfaceVariant, opacity: b.earned ? 1 : 0.7 }]}>
                  <Text>{b.icon} {b.label}{b.tierCount !== undefined ? ` · T${b.tierCount}` : ""}</Text>
                  <Text variant="labelMedium" style={{ color: theme.colors.onSurfaceVariant }}>
                    {b.earned ? "Earned" : b.progress ? `Progress ${b.progress}` : "Not earned"}
                  </Text>
                </View>
              ))}
            </ScrollView>
          </Dialog.ScrollArea>
          <Dialog.Actions><Button onPress={() => setOpen(false)}>Close</Button></Dialog.Actions>
        </Dialog>
      </Portal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  scroll: { maxHeight: 400 },
  content: { gap: 8, paddingVertical: 12 },
  item: { borderRadius: 10, padding: 10, gap: 2 },
});
