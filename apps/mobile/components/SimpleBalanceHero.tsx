import { roundGrit } from "@paydirt/shared";
import type { bankView, User } from "@paydirt/shared";
import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Surface, Text, useTheme } from "react-native-paper";
import { useCountUp } from "../lib/useCountUp";
import { Avatar } from "./Avatar";

export function SimpleBalanceHero({ user, balance, currency, bank, accent, animated = false, onAvatarPress }: {
  user: User;
  balance: number;
  currency: string;
  bank: ReturnType<typeof bankView>;
  accent: string;
  animated?: boolean;
  onAvatarPress?: () => void;
}) {
  const { colors } = useTheme();
  const shownBalance = useCountUp(balance, animated);
  const avatar = <Avatar user={user} size={72} fallback="💰" />;
  return (
    <Surface style={styles.balanceSurface} elevation={3}>
      <View style={[styles.avatarBand, { backgroundColor: accent }]}>
        {onAvatarPress ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Change picture" onPress={onAvatarPress}>
            {avatar}
          </TouchableOpacity>
        ) : avatar}
      </View>
      <View style={styles.balanceBody}>
        <Text style={[styles.balanceNumber, { color: colors.onSurface }]}>{roundGrit(shownBalance)}</Text>
        {bank.dollars !== null && <Text style={[styles.dollarValue, { color: colors.onSurfaceVariant }]}>${bank.dollars.toFixed(2)}</Text>}
        {bank.screenMinutes > 0 && <Text style={[styles.dollarValue, { color: colors.onSurfaceVariant }]}>⏱ {bank.screenMinutes} min</Text>}
        <Text style={[styles.balanceLabel, { color: colors.onSurfaceVariant }]}>{currency}</Text>
      </View>
    </Surface>
  );
}

const styles = StyleSheet.create({
  balanceSurface: {
    width: "100%",
    borderRadius: 24,
    overflow: "hidden",
  },
  avatarBand: {
    alignItems: "center",
    paddingTop: 20,
    paddingBottom: 14,
  },
  balanceBody: {
    alignItems: "center",
    paddingVertical: 16,
    paddingHorizontal: 24,
    gap: 2,
  },
  balanceNumber: { fontSize: 80, fontWeight: "900", lineHeight: 88 },
  dollarValue: { fontSize: 26, fontWeight: "600", opacity: 0.7 },
  balanceLabel: { fontSize: 18, opacity: 0.65, marginTop: 2 },
});
