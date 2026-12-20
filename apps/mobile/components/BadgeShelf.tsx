import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import { DEFAULT_STREAK_MILESTONES, localDateLabel, streakBadgeUnlocks, type Badge, type Household, type KudosAward, type StreakHistoryEntry } from "@paydirt/shared";
import { KudosAwardDetails } from "./KudosHistory";
import { client } from "../lib/client";
import { BadgeTierHelp } from "./BadgeTierHelp";

/**
 * The shelf shows earned trophies and a shortcut to the complete catalog.
 * Badge eligibility and progress come from the shared computeBadges helper.
 */
export function BadgeShelf({ childId, badges, streakDays, kudos, currency, household }: { childId: string; badges: Badge[]; streakDays: number; kudos: KudosAward[]; currency: string; household?: Household | null }) {
  const theme = useTheme();
  const { fontScale = 1 } = useWindowDimensions();
  const size = Math.ceil(88 * Math.max(fontScale, 1));
  const [catalogOpen, setCatalogOpen] = useState(false);
  const catalogOffset = useRef(0);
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
  const kudosBadge: Badge = {
    id: "great_work",
    icon: "⭐",
    label: kudos.length ? `Great work ×${kudos.length}` : "Great work",
    earned: kudos.length > 0,
    progress: null,
    description: "Receive Kudos from a parent.",
  };
  const catalog = [...earned, ...(kudosBadge.earned ? [kudosBadge] : []),
    ...badges.filter((badge) => !badge.earned), ...(!kudosBadge.earned ? [kudosBadge] : [])];
  const selected = catalog.find((badge) => badge.id === selectedId);
  const bonus = selected?.bonus;
  const bonusLabel = bonus && [bonus.grit && `${bonus.grit} ${currency}`,
    bonus.minutes && `${bonus.minutes} saved minutes`].filter(Boolean).join(" + ");
  const days = selected?.streakDays;
  const configured = days ? household?.[`streak_bonus_${days}` as "streak_bonus_3" | "streak_bonus_7" | "streak_bonus_14" | "streak_bonus_30"] : undefined;
  const streakBonus = days ? (configured && configured > 0 ? configured : DEFAULT_STREAK_MILESTONES[days]) : undefined;

  function closeDialog() {
    if (selectedId) setSelectedId(null);
    else setCatalogOpen(false);
  }

  function renderBadge(b: Badge) {
    const count = unlocksByBadge.get(b.id)?.length ?? 0;
    const value = count ? earnedCountLabel(count) : b.progress;
    const status = b.earned ? value : ["Locked", value].filter(Boolean).join(", ");
    return (
      <Pressable
        key={b.id}
        accessibilityRole="button"
        accessibilityLabel={b.label}
        accessibilityValue={status ? { text: status } : undefined}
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
        {b.tierCount !== undefined && <View accessible={false} importantForAccessibility="no-hide-descendants"
          style={[styles.tierCircle, { backgroundColor: theme.colors.primaryContainer }]}>
          <Text variant="labelSmall" style={{ color: theme.colors.onPrimaryContainer }}>{`T${b.tierCount}`}</Text>
        </View>}
        {!b.earned && <Text accessible={false} style={styles.lock}>🔒</Text>}
        <Text style={[styles.icon, !b.earned && styles.lockedIcon]}>{b.icon}</Text>
        <Text
          variant="labelMedium"
          numberOfLines={2}
          style={[styles.badgeLabel, { color: b.earned ? theme.colors.onSecondaryContainer : theme.colors.onSurfaceVariant }]}
        >
          {count ? `${b.label} ×${count}` : b.tileLabel ?? b.label}
        </Text>
        {b.progress && (
          <Text variant="labelSmall" numberOfLines={1} style={{ color: theme.colors.onSurfaceVariant }}>
            {b.progress}
          </Text>
        )}
      </Pressable>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.titleRow}>
        <Text variant="labelMedium" style={[styles.title, { color: theme.colors.onSurfaceVariant }]}>Badges</Text>
        <BadgeTierHelp />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
        {catalog.filter((badge) => badge.earned).map(renderBadge)}
        <Pressable accessibilityRole="button" accessibilityLabel="Show all badges" onPress={() => {
          catalogOffset.current = 0;
          setCatalogOpen(true);
        }}
          style={[styles.badge, { width: size, height: size, backgroundColor: theme.colors.surfaceVariant }]}>
          <Text style={styles.icon}>🏅</Text>
          <Text variant="labelMedium" style={[styles.badgeLabel, { color: theme.colors.onSurfaceVariant }]}>Show all badges</Text>
        </Pressable>
      </ScrollView>
      <Portal>
        <Dialog visible={catalogOpen || !!selected} onDismiss={closeDialog}>
          <Dialog.Title>{selected?.label ?? "All badges"}</Dialog.Title>
          {catalogOpen && !selected && <Dialog.ScrollArea>
            <ScrollView
              testID="badge-catalog-scroll"
              style={styles.details}
              contentContainerStyle={styles.catalog}
              contentOffset={{ x: 0, y: catalogOffset.current }}
              onScroll={(event) => { catalogOffset.current = event.nativeEvent.contentOffset.y; }}
              scrollEventThrottle={16}
            >
              {catalog.map(renderBadge)}
            </ScrollView>
          </Dialog.ScrollArea>}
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
              {streakBonus !== undefined && <Text>{`Milestone bonus: ${streakBonus} ${currency}`}</Text>}
              {!selected.reward && bonusLabel && <Text>{`First-unlock bonus: ${bonusLabel}, subject to bank capacity.`}</Text>}
              {selected.id === "great_work" && <Text>Reward: optional Grit or screen time from a parent.</Text>}
              {selected.progress && <Text>{`Progress: ${selected.progress}`}</Text>}
            </ScrollView>
          </Dialog.ScrollArea>}
          <Dialog.Actions>
            <Button onPress={closeDialog}>{catalogOpen && selected ? "Back to all badges" : "Close"}</Button>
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
  titleRow: { flexDirection: "row", alignItems: "center", gap: 4, marginBottom: 2 },
  title: { letterSpacing: 1, textTransform: "uppercase", fontSize: 11 },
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
  tierCircle: {
    position: "absolute", top: 3, left: 3, minWidth: 20, minHeight: 20,
    borderRadius: 20, paddingHorizontal: 4, alignItems: "center", justifyContent: "center",
  },
  lock: { position: "absolute", top: 4, right: 5, fontSize: 10 },
  lockedIcon: { opacity: 0.65 },
  icon: { fontSize: 22 },
  details: { maxHeight: 340 },
  catalog: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 8, paddingVertical: 8 },
  detailRows: { gap: 8, paddingVertical: 8 },
});
