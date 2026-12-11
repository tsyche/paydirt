import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Button, Dialog, Portal, Text, useTheme } from "react-native-paper";
import type { Badge, KudosAward } from "@paydirt/shared";

/**
 * The badge shelf — earned trophies in full color, plus the next locked badge
 * with its progress so there's always something to reach for. Pure display;
 * computation lives in @paydirt/shared computeBadges.
 */
export function BadgeShelf({ badges, kudos = [], currency }: { badges: Badge[]; kudos?: KudosAward[]; currency: string }) {
  const theme = useTheme();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const earned = badges.filter((b) => b.earned);
  const next = badges.find((b) => !b.earned);
  const latest = kudos[0];
  const kudosBadge: Badge[] = latest ? [{
    id: "great_work",
    icon: "⭐",
    label: `Great work ×${kudos.length}`,
    earned: true,
    progress: null,
    description: latest.reason || "Received kudos from a parent.",
    earnedAt: latest.created,
    reward: latest.bucks > 0 ? `${latest.bucks} ${currency}` : undefined,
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
          <Dialog.Content>
            <Text>{selected?.description}</Text>
            {selected?.earnedAt && <Text>{`Earned ${new Date(selected.earnedAt.replace(" ", "T")).toLocaleDateString()}`}</Text>}
            {selected?.reward && <Text>{`Reward: ${selected.reward}`}</Text>}
            {selected?.progress && <Text>{`Progress: ${selected.progress}`}</Text>}
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setSelectedId(null)}>Close</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>
    </View>
  );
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
});
