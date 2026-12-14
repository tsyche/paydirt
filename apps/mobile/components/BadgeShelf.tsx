import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import { localDateLabel, streakBadgeUnlocks, type Badge, type KudosAward, type StreakHistoryEntry } from "@paydirt/shared";
import { KudosAwardDetails } from "./KudosHistory";
import { client } from "../lib/client";

/**
 * The badge shelf — earned trophies in full color, plus the next locked badge
 * with its progress so there's always something to reach for. Pure display;
 * computation lives in @paydirt/shared computeBadges.
 */
export function BadgeShelf({ childId, badges, streakDays, kudos, currency }: { childId: string; badges: Badge[]; streakDays: number; kudos: KudosAward[]; currency: string }) {
  const theme = useTheme();
  const { fontScale = 1 } = useWindowDimensions();
  const size = Math.ceil(88 * Math.max(fontScale, 1));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [history, setHistory] = useState<StreakHistoryEntry[] | "error" | null>(null);
  const [retry, setRetry] = useState(0);
  const earned = badges.filter((b) => b.earned);
  const hasEarnedStreak = earned.some((badge) => !!badge.streakDays);
  useEffect(() => {
    if (!hasEarnedStreak) return;
    let active = true;
    void client.listStreakHistory(childId).then((rows) => {
      if (active) setHistory(rows);
    }).catch(() => {
      if (active) setHistory("error");
    });
    return () => { active = false; };
  }, [childId, hasEarnedStreak, streakDays, retry]);
  const unlocksByBadge = new Map(earned.flatMap((badge) =>
    Array.isArray(history) && badge.streakDays
      ? [[badge.id, streakBadgeUnlocks(history, badge.streakDays)] as const]
      : [],
  ));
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
        {shown.map((b) => {
          const count = unlocksByBadge.get(b.id)?.length ?? 0;
          const value = count ? earnedCountLabel(count) : b.progress;
          return (
            <Pressable
              key={b.id}
              accessibilityRole="button"
              accessibilityLabel={b.label}
              accessibilityValue={value ? { text: value } : undefined}
              onPress={() => {
                setSelectedId(b.id);
                if (b.earned && b.streakDays && history === "error") {
                  setHistory(null);
                  setRetry((current) => current + 1);
                }
              }}
              style={[
                styles.badge,
                {
                  width: size,
                  height: size,
                  backgroundColor: b.earned
                    ? theme.colors.secondaryContainer
                    : theme.colors.surfaceVariant,
                },
              ]}
            >
              <Text style={styles.icon}>{b.earned ? b.icon : "🔒"}</Text>
              <Text
                variant="labelMedium"
                numberOfLines={2}
                style={[styles.badgeLabel, { color: b.earned ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant }]}
              >
                {count ? `${b.label} ×${count}` : b.label}
              </Text>
              {b.progress && (
                <Text variant="labelSmall" numberOfLines={1} style={{ color: theme.colors.onSurfaceVariant }}>
                  {b.progress}
                </Text>
              )}
            </Pressable>
          );
        })}
      </ScrollView>
      <Portal>
        <Dialog visible={!!selected} onDismiss={() => setSelectedId(null)}>
          <Dialog.Title>{selected?.label}</Dialog.Title>
          {selected && <Dialog.ScrollArea>
            <ScrollView style={styles.details} contentContainerStyle={styles.detailRows}>
              <Text>{selected.description}</Text>
              {selected.id === "great_work" && kudos.map((award) => (
                <KudosAwardDetails key={award.id} award={award} currencyName={currency} />
              ))}
              {selected.earned && selected.streakDays ? (
                <StreakBadgeDetails badge={selected} unlocks={unlocksByBadge.get(selected.id)} error={history === "error"} />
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

function earnedCountLabel(count: number): string {
  return `Earned ${count} ${count === 1 ? "time" : "times"}`;
}

function StreakBadgeDetails({ badge, unlocks, error }: {
  badge: Badge;
  unlocks?: ReturnType<typeof streakBadgeUnlocks>;
  error: boolean;
}) {
  if (error) return <Text accessibilityRole="alert">Couldn’t load streak history.</Text>;
  if (!unlocks) return <Text>Loading streak history…</Text>;
  if (!unlocks.length) return <>
    <Text>Earned at least once. No dated streaks in history.</Text>
    {badge.earnedAt && <Text>{`Earned ${localDateLabel(badge.earnedAt)}`}</Text>}
    {badge.reward && <Text>{`Reward: ${badge.reward}`}</Text>}
  </>;
  return <>
    <Text variant="titleSmall">{earnedCountLabel(unlocks.length)}</Text>
    {unlocks.map(({ id, day, reward }) => (
      <Text key={id}>{streakDate.format(new Date(`${day}T00:00:00Z`))}{reward ? ` · +${reward.amount} ${reward.currency}` : ""}</Text>
    ))}
  </>;
}

const styles = StyleSheet.create({
  wrap: { marginTop: 4, alignSelf: "stretch" },
  title: { letterSpacing: 1, textTransform: "uppercase", fontSize: 11, marginBottom: 6 },
  row: { gap: 8, alignItems: "center" },
  badge: {
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    borderRadius: 16,
    paddingHorizontal: 6,
    paddingVertical: 4,
  },
  badgeLabel: { textAlign: "center" },
  icon: { fontSize: 22 },
  details: { maxHeight: 340 },
  detailRows: { gap: 8, paddingVertical: 8 },
});
