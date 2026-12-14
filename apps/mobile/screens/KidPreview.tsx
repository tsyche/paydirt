import { useEffect, useState } from "react";
import { BackHandler, ScrollView, StyleSheet, View } from "react-native";
import { Appbar, Text, useTheme } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  avatarUrl, bankView, computeBadges, currencyDisplayName, effectiveGoodsRate, kidAccent, payLabel, screenRate,
  type Assignment, type Chore, type EarnedBadge, type Household, type KudosAward, type SavingsGoal, type User,
} from "@paydirt/shared";
import { BadgeShelf } from "../components/BadgeShelf";
import { ChoreSummaryCard } from "../components/ChoreSummaryCard";
import { ClaimHero } from "../components/ClaimHero";
import { SimpleBalanceHero } from "../components/SimpleBalanceHero";
import { StreakHistory } from "../components/StreakHistory";
import { client } from "../lib/client";

const statusLabels: Record<Assignment["status"], string> = {
  assigned: "To do",
  completed: "Waiting for approval",
  rejected: "Try again",
  approved: "Approved",
  closed: "Closed",
};

export function KidPreview({ kid, household, assignments, goals, approvedCount, onClose }: {
  kid: User;
  household: Household | null;
  assignments: (Assignment & { expand?: { chore?: Chore } })[];
  goals: SavingsGoal[];
  approvedCount: number;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [kudos, setKudos] = useState<KudosAward[]>([]);
  const [earned, setEarned] = useState<EarnedBadge[]>([]);
  useEffect(() => {
    let current = true;
    void client.listEarnedBadges(kid.id).then((records) => {
      if (current) setEarned(records);
    }).catch(() => {});
    void client.listKudosForChild(kid.id).then((awards) => {
      if (current) setKudos(awards);
    }).catch(() => {});
    return () => { current = false; };
  }, [kid.id]);
  useEffect(() => {
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => back.remove();
  }, [onClose]);

  const currency = currencyDisplayName(household);
  const bank = bankView(kid.balance, effectiveGoodsRate(kid.goods_rate, household?.goods_rate), screenRate(household));
  const accent = kidAccent(kid.color, "#2f7d4f");
  const toDo = assignments.filter((assignment) => assignment.status === "assigned").length;
  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.secondaryContainer }]} edges={["top"]}>
      <View style={styles.bannerHeader}>
        <Appbar.BackAction color={colors.onSecondaryContainer} onPress={onClose} accessibilityLabel="Exit kid view" />
        <View style={styles.banner}>
          <Text variant="titleLarge" accessibilityRole="header" style={{ color: colors.onSecondaryContainer }}>{`Viewing as ${kid.display_name}`}</Text>
          <Text variant="labelMedium" style={{ color: colors.onSecondaryContainer }}>Read-only preview</Text>
        </View>
      </View>
      <ScrollView style={{ backgroundColor: colors.background }} contentContainerStyle={styles.content}>
        {kid.simplified_mode ? (
          <SimpleBalanceHero user={kid} balance={kid.balance} currency={currency} bank={bank} accent={accent} />
        ) : <ClaimHero
          name={kid.display_name}
          avatar={kid.avatar_emoji || "🧒"}
          avatarUri={avatarUrl(client.pb, kid, "100x100")}
          balance={kid.balance}
          currencyName={currency}
          dollarValue={bank.dollars === null ? null : bank.dollars.toFixed(2)}
          screenMinutes={bank.screenMinutes}
          toDoLabel={`${toDo} ${toDo === 1 ? "chore" : "chores"} to do`}
          accent={accent}
        />}
        <StreakHistory child={kid.id} days={kid.streak_count ?? 0} />
        {!kid.calm_mode && <BadgeShelf childId={kid.id} badges={computeBadges({
          approvedCount,
          streakDays: kid.streak_count ?? 0,
          goalsAchieved: goals.filter((goal) => goal.achieved).length,
          balance: kid.balance,
        }, earned)} kudos={kudos} currency={currency} />}
        <Text variant="titleLarge" accessibilityRole="header" style={styles.choreHeading}>My chores</Text>
        {assignments.length === 0 && <Text style={{ color: colors.onSurfaceVariant }}>No chores in progress.</Text>}
        {assignments.map((assignment) => {
          const chore = assignment.expand?.chore;
          return (
            <ChoreSummaryCard
              key={assignment.id}
              title={`${chore?.race ? "🏁 " : ""}${chore?.name ?? "Chore"}`}
              detail={statusLabels[assignment.status]}
              reward={chore ? payLabel(chore, currency) : undefined}
              large={kid.simplified_mode}
            >
              {chore?.description && <Text variant="bodyMedium" style={{ color: colors.onSurfaceVariant }}>{chore.description}</Text>}
            </ChoreSummaryCard>
          );
        })}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  bannerHeader: { flexDirection: "row", alignItems: "center", minHeight: 68, paddingHorizontal: 8 },
  banner: { flex: 1, gap: 2, paddingVertical: 10, paddingRight: 12 },
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  choreHeading: { marginTop: 8 },
});
