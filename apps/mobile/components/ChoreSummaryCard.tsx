import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Card, Text, useTheme } from "react-native-paper";

export function ChoreSummaryCard({ title, detail, reward, children, large = false }: {
  title: string;
  detail?: string;
  reward?: string;
  children?: ReactNode;
  large?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Card mode="contained" style={styles.card}>
      <Card.Content>
        <View style={styles.header}>
          <View style={styles.info}>
            <Text variant={large ? "titleLarge" : "titleMedium"}>{title}</Text>
            {detail && <Text variant="bodySmall" style={{ color: colors.onSurfaceVariant }}>{detail}</Text>}
          </View>
          {reward && <Text variant="labelLarge" style={[styles.reward, { color: colors.onSecondaryContainer, backgroundColor: colors.secondaryContainer }]}>{reward}</Text>}
        </View>
        {children && <View style={styles.details}>{children}</View>}
      </Card.Content>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  info: { flex: 1, gap: 4, minWidth: 0 },
  reward: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 5, flexShrink: 1, maxWidth: "50%" },
  details: { marginTop: 8 },
});
