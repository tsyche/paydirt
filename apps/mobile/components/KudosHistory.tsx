import { useKidPreview } from "../lib/kidPreview";
import { useEffect, useState } from "react";
import { errorMessage, householdDateTime, roundGrit } from "@paydirt/shared";
import { Pressable, StyleSheet, View } from "react-native";
import { Button, Card, Icon, Text, useTheme } from "react-native-paper";
import type { KudosAward } from "@paydirt/shared";

import { client } from "../lib/client";
import { ArchiveRow, useArchives } from "./ArchiveActions";
import { ArchiveHistory } from "./ArchiveHistory";

/** A kid's private list of parent "Great work" awards. */
export function KudosHistory({
  awards,
  currencyName,
  simple = false,
}: {
  awards: KudosAward[];
  currencyName: string;
  simple?: boolean;
}) {
  const previewChild = useKidPreview();
  const { colors } = useTheme();
  const [open, setOpen] = useState(simple);
  const { version } = useArchives();
  const [archived, setArchived] = useState(false);
  const [hidden, setHidden] = useState<Set<string> | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void client.listArchivedIds("kudos", previewChild).then((ids) => { if (active) { setHidden(new Set(ids)); setError(""); } })
      .catch((e) => { if (active) setError(errorMessage(e)); });
    return () => { active = false; };
  }, [version, retryKey, previewChild]);
  if (awards.length === 0) return null;

  const title = `Great work ×${awards.length}`;
  const current = awards.filter((award) => !hidden?.has(award.id));

  return (
    <Card mode="contained" style={styles.card}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Shows or hides award history"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen((value) => !value)}
        style={({ pressed }) => [styles.header, pressed && { backgroundColor: colors.surfaceVariant }]}
      >
        <View style={[styles.star, { backgroundColor: colors.secondaryContainer }]}>
          <Icon source="star" size={20} color={colors.onSecondaryContainer} />
        </View>
        <Text variant={simple ? "titleLarge" : "titleMedium"} style={styles.title}>{title}</Text>
        <Icon source={open ? "chevron-up" : "chevron-down"} size={24} color={colors.onSurfaceVariant} />
      </Pressable>
      {open && (
        <Card.Content style={styles.content}>
          {archived ? <ArchiveHistory kind="kudos" /> : (
            <>
              {error ? (
                <><Text accessibilityRole="alert">{error}</Text><Button onPress={() => setRetryKey((v) => v + 1)}>Retry</Button></>
              ) : !hidden ? <Text>Loading awards…</Text> : current.length === 0 ? <Text>No current awards.</Text> : current.map((award) => (
                <ArchiveRow key={award.id} kind="kudos" id={award.id} label={award.reason || "Great work"}>
                  <KudosAwardDetails award={award} currencyName={currencyName} simple={simple} />
                </ArchiveRow>
              ))}
            </>
          )}
          <Button compact icon={archived ? "arrow-left" : "archive-outline"} style={styles.archive} onPress={() => setArchived((value) => !value)}>
            {archived ? "Current awards" : "Archived awards"}
          </Button>
        </Card.Content>
      )}
    </Card>
  );
}

export function KudosAwardDetails({ award, currencyName, simple }: {
  award: KudosAward;
  currencyName: string;
  simple?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.award, { borderColor: colors.outlineVariant, backgroundColor: colors.surface }]}>
      <Text variant={simple ? "titleMedium" : "titleSmall"}>{award.reason || "Great work!"}</Text>
      <View style={styles.metadata}>
        <Text variant="bodySmall" style={[styles.metadataText, { color: colors.onSurfaceVariant }]}>
          {householdDateTime(award.created)}
        </Text>
        {!!award.minutes && <Text variant="labelLarge" style={[styles.metadataText, { color: colors.primary }]}>{`+${award.minutes} min`}</Text>}
        {award.bucks > 0 && (
          <Text variant="labelLarge" style={[styles.metadataText, { color: colors.primary }]}>
            {`+${roundGrit(award.bucks)} ${currencyName}`}
          </Text>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, alignSelf: "stretch", overflow: "hidden" },
  header: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12 },
  star: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  title: { flex: 1, minWidth: 0 },
  content: { gap: 8 },
  award: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 4 },
  metadata: { flexDirection: "row", flexWrap: "wrap", alignItems: "baseline", columnGap: 12, rowGap: 4 },
  metadataText: { flexShrink: 1 },
  archive: { alignSelf: "flex-start" },
});
