import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import { householdDateTime, localDateLabel, streakBadgeUnlocks, type Badge, type KudosAward, type StreakHistoryEntry } from "@paydirt/shared";
import { client } from "../lib/client";

/**
 * The badge shelf — earned trophies in full color, plus the next locked badge
 * with its progress so there's always something to reach for. Pure display;
 * computation lives in @paydirt/shared computeBadges.
 */
export function BadgeShelf({ childId, badges, kudos, currency }: { childId: string; badges: Badge[]; kudos: KudosAward[]; currency: string }) {
  const theme = useTheme();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const earned = badges.filter((b) => b.earned);
  const next = badges.find((b) => !b.earned);
  const kudosBadge: Badge[] = kudos.length ? [{
    id: "great_work",
    icon: "⭐",
    label: `Great work ×${kudos.length}`,
    earned: true,
    progress: null,
    description: "Kudos from your parents.",
  }] : [];
  const shown = [...earned, ...(next ? [next] : []), ...kudosBadge];
  const selected = shown.find((badge) => badge.id === selectedId);
  if (shown.length === 0) return null;

  return (
    <View style={styles.wrap}>
      <Text variant="labelMedium" style={[styles.title, { color: theme.colors.onSurfaceVariant }]}>
        Badges
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {shown.map((b) => (
          <Pressable
            key={b.id}
            accessibilityRole="button"
            accessibilityLabel={b.label}
            onPress={() => setSelectedId(b.id)}
            style={[
              styles.badge,
              {
                backgroundColor: b.earned
                  ? theme.colors.secondaryContainer
                  : theme.colors.surfaceVariant,
                opacity: b.earned ? 1 : 0.55,
              },
            ]}
          >
            <Text style={styles.icon}>{b.earned ? b.icon : "🔒"}</Text>
            <Text
              variant="labelSmall"
              numberOfLines={1}
              style={{ color: theme.colors.onSurface, textAlign: "center" }}
            >
              {b.label}
            </Text>
            {b.progress ? (
              <Text variant="labelSmall" style={{ color: theme.colors.onSurfaceVariant }}>
                {b.progress}
              </Text>
            ) : null}
          </Pressable>
        ))}
      </ScrollView>
      <Portal>
        <Dialog visible={!!selected} onDismiss={() => setSelectedId(null)}>
          <Dialog.Title>{selected?.label}</Dialog.Title>
          {selected && <Dialog.ScrollArea>
            <ScrollView style={styles.details} contentContainerStyle={styles.detailRows}>
              <Text>{selected.description}</Text>
              {selected.id === "great_work" && kudos.map((award) => (
                <View key={award.id} style={styles.detailRows}>
                  <Text variant="titleSmall">{award.reason || "Great work!"}</Text>
                  <Text>{householdDateTime(award.created)}{award.bucks > 0 ? ` · +${award.bucks} ${currency}` : ""}</Text>
                </View>
              ))}
              {selected.earned && selected.streakDays ? (
                <StreakBadgeDetails key={`${childId}:${selected.id}`} childId={childId} threshold={selected.streakDays} badge={selected} />
              ) : selected.earnedAt && <Text>{`Earned ${localDateLabel(selected.earnedAt)}`}</Text>}
              {selected.reward && !selected.streakDays && <Text>{`Reward: ${selected.reward}`}</Text>}
              {selected.progress && <Text>{`Progress: ${selected.progress}`}</Text>}
            </ScrollView>
          </Dialog.ScrollArea>}
          <Dialog.Actions>
            <Button onPress={() => setSelectedId(null)}>Close</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
}

const streakDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

function StreakBadgeDetails({ childId, threshold, badge }: { childId: string; threshold: number; badge: Badge }) {
  const [rows, setRows] = useState<StreakHistoryEntry[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    void client.listStreakHistory(childId).then((history) => {
      if (active) setRows(history);
    }).catch(() => { if (active) setError(true); });
    return () => { active = false; };
  }, [childId]);

  if (error) return <Text accessibilityRole="alert">Couldn’t load streak history.</Text>;
  if (!rows) return <Text>Loading streak history…</Text>;
  const unlocks = streakBadgeUnlocks(rows, threshold);
  if (!unlocks.length) return <>
    <Text>Earned at least once. No dated streaks in history.</Text>
    {badge.earnedAt && <Text>{`Earned ${localDateLabel(badge.earnedAt)}`}</Text>}
    {badge.reward && <Text>{`Reward: ${badge.reward}`}</Text>}
  </>;
  return <>
    <Text variant="titleSmall">{`Earned ${unlocks.length} ${unlocks.length === 1 ? "time" : "times"}`}</Text>
    {unlocks.map(({ id, day, reward }) => (
      <Text key={id}>{streakDate.format(new Date(`${day}T00:00:00Z`))}{reward ? ` · +${reward.amount} ${reward.currency}` : ""}</Text>
    ))}
  </>;
}

const styles = StyleSheet.create({
  wrap: { marginTop: 4 },
  title: { letterSpacing: 1, textTransform: "uppercase", fontSize: 11, marginBottom: 6 },
  row: { gap: 8, paddingRight: 8 },
  badge: {
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    alignItems: "center",
    gap: 2,
    minWidth: 84,
  },
  icon: { fontSize: 28 },
  details: { maxHeight: 340 },
  detailRows: { gap: 8, paddingVertical: 8 },
});
