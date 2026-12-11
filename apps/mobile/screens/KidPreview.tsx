import { useEffect, useState } from "react";
import { BackHandler, ScrollView, StyleSheet } from "react-native";
import { Appbar, Banner, Card, Text } from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  avatarUrl, bankView, computeBadges, currencyDisplayName, effectiveGoodsRate, kidAccent, screenRate,
  type Assignment, type Chore, type EarnedBadge, type Household, type SavingsGoal, type User,
} from "@paydirt/shared";
import { BadgeShelf } from "../components/BadgeShelf";
import { ClaimHero } from "../components/ClaimHero";
import { SimpleBalanceHero } from "../components/SimpleBalanceHero";
import { StreakHistory } from "../components/StreakHistory";
import { payLabel } from "@paydirt/shared";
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
  const [earned, setEarned] = useState<EarnedBadge[]>([]);
  useEffect(() => {
    let current = true;
    void client.listEarnedBadges(kid.id).then((records) => {
      if (current) setEarned(records);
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
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <Appbar.Header statusBarHeight={0}>
        <Appbar.BackAction onPress={onClose} accessibilityLabel="Exit kid view" />
        <Appbar.Content title={`Hi, ${kid.display_name}`} />
      </Appbar.Header>
      <Banner visible>{`Viewing as ${kid.display_name} · Read only`}</Banner>
      <ScrollView contentContainerStyle={styles.content}>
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
        {!kid.calm_mode && <BadgeShelf badges={computeBadges({
          approvedCount,
          streakDays: kid.streak_count ?? 0,
          goalsAchieved: goals.filter((goal) => goal.achieved).length,
          balance: kid.balance,
        }, earned)} currency={currency} />}
        <Text variant="titleMedium">Chores</Text>
        {assignments.length === 0 && <Text>No chores in progress.</Text>}
        {assignments.map((assignment) => (
          <Card key={assignment.id}>
            <Card.Content>
              <Text variant={kid.simplified_mode ? "titleLarge" : "titleMedium"}>
                {assignment.expand?.chore?.name ?? "Chore"}
              </Text>
              <Text>{statusLabels[assignment.status]}</Text>
              {assignment.expand?.chore && <Text>{payLabel(assignment.expand.chore, currency)}</Text>}
              {assignment.expand?.chore?.description && <Text>{assignment.expand.chore.description}</Text>}
            </Card.Content>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16, gap: 12 },
});
