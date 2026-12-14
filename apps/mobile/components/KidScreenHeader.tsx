import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Appbar, Text, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import { useKidPreview } from "../lib/kidPreview";

export function KidScreenHeader({ name, greeting, onClose, children }: {
  name: string;
  greeting: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const preview = useKidPreview();
  const { colors } = useTheme();

  if (!preview) return (
    <Appbar.Header statusBarHeight={0}>
      <Appbar.Content title={greeting} />
      {children}
    </Appbar.Header>
  );

  return (
    <SafeAreaView edges={["top"]} style={{ backgroundColor: colors.secondaryContainer }}>
      <View testID="kid-preview-banner" style={[styles.banner, { backgroundColor: colors.secondaryContainer }]}>
        <Appbar.BackAction color={colors.onSecondaryContainer} accessibilityLabel="Exit kid view" onPress={onClose} />
        <View style={styles.title}>
          <Text variant="titleMedium" accessibilityRole="header" style={{ color: colors.onSecondaryContainer }}>
            {`Viewing as ${name}`}
          </Text>
          <Text variant="labelMedium" style={{ color: colors.onSecondaryContainer }}>Read-only preview</Text>
        </View>
        {children}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", paddingHorizontal: 4, minHeight: 64 },
  title: { flex: 1, minWidth: 0, paddingVertical: 10, gap: 2 },
});
