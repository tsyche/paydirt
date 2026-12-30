import { CurrencyAmountInput } from "../components/CurrencyAmountInput";
import { KidScreenHeader } from "../components/KidScreenHeader";
import { useKidPreview } from "../lib/kidPreview";
import { roundGrit } from "@paydirt/shared";
import { ShoppingListButton } from "../components/ShoppingList";
import { StreakHistory } from "../components/StreakHistory";
import type { EarnedBadge } from "@paydirt/shared";
import { useGrantStatusRefresh } from "../lib/useGrantStatusRefresh";
import { createRefreshQueue, kidBankSummary } from "@paydirt/shared";
import { ConversationButton } from "../components/ChoreConversation";
import { EarnedTimeBank } from "../components/EarnedTimeBank";
import { KidActivity } from "../components/KidActivity";
import { KidTimeAsk } from "../components/TimeAsks";
import { assignmentPayLabel } from "@paydirt/shared";
import { emptyGoalTarget, GoalTargetInput } from "../components/GoalTargetInput";
import { GoalEditor } from "../components/GoalEditor";
import { chooseTimeReward } from "../lib/chooseTimeReward";
import { OccurrenceLabel } from "../components/OccurrenceLabel";
import { HelpRequestButton } from "../components/HelpRequestButton";
import { ArchiveRow } from "../components/ArchiveActions";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, View, ScrollView, StyleSheet, RefreshControl } from "react-native";
import {
  BottomNavigation,
  Card,
  Text,
  Button,
  Chip,
  IconButton,
  List,
  Portal,
  Dialog,
  ProgressBar,
  SegmentedButtons,
  Snackbar,
  useTheme,
} from "react-native-paper";
import { TextInput } from "../components/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { GOAL_NAME_MAX, goalBadgeStatus, goalProgressTarget, goalTargetLabel, previewGoalTarget, type GoalTarget } from "@paydirt/shared";
import type { Assignment, Broadcast, Chore, Household, KudosAward, SavingsGoal, ScreenPreset, User } from "@paydirt/shared";
import {
  bankView,
  SCREEN_PRESETS,
  avatarUrl,
  currencyDisplayName,
  computeBadges,
  screenCost,
  screenRate,
  effectiveGoodsRate,
  shouldCelebrate,
  errorMessage,
  kidAccent,
  payLabel,
} from "@paydirt/shared";
import { client } from "../lib/client";
import { kidTabForNotificationType } from "../lib/deepLinks";
import { isNetworkError } from "../lib/reachability";
import { useRealtimeResume } from "../lib/useRealtimeResume";
import { choosePhotoProof, completeWithoutPhoto, takePhotoAndComplete } from "../lib/completeWithPhoto";
import { Avatar } from "../components/Avatar";
import { BadgeShelf } from "../components/BadgeShelf";
import { GritTransfers } from "../components/GritTransfers";
import { KudosHistory } from "../components/KudosHistory";
import { ChoreNotes } from "../components/ChoreNotes";
import { MyBank } from "../components/MyBank";
import { ChoreTimer } from "../components/ChoreTimer";
import { householdDateTime, nextHouseholdTime } from "@paydirt/shared";
import type { SpendRequest } from "@paydirt/shared";
import type { TimeGrant } from "@paydirt/shared";
import { ChunkyButton } from "../components/ChunkyButton";
import { ChoreSummaryCard } from "../components/ChoreSummaryCard";
import { ClaimHero } from "../components/ClaimHero";
import { Celebration } from "../components/Celebration";
import { OfflineBanner } from "../components/OfflineBanner";
import { GritButton } from "../components/GritButton";
import { HeaderMenu } from "../components/HeaderMenu";
import { useTabHistory } from "../lib/useTabHistory";
import { changeAvatar } from "../lib/uploadAvatar";
import { BroadcastReplies } from "../components/BroadcastReplies";

const KID_TABS = [
  { key: "home", title: "Home", focusedIcon: "home", unfocusedIcon: "home-outline" },
  { key: "chores", title: "Chores", focusedIcon: "check-circle", unfocusedIcon: "check-circle-outline" },
  { key: "goals", title: "Goals", focusedIcon: "target", unfocusedIcon: "target-variant" },
  { key: "family", title: "Family", focusedIcon: "account-group", unfocusedIcon: "account-group-outline" },
];

type Expanded = Assignment & { expand?: { chore?: Chore; child?: User } };

const STATUS_LABEL: Record<string, string> = {
  assigned: "To do",
  completed: "Waiting for approval",
  approved: "Approved",
  rejected: "Try again",
};

function dueInfo(chore?: Chore): { label: string; overdue: boolean } | null {
  if (!chore?.due_at) return null;
  const due = new Date(chore.due_at.replace(" ", "T"));
  const overdue = due.getTime() < Date.now();
  const label = `${overdue ? "Was due" : "Due"} ${householdDateTime(chore.due_at!)}`;
  return { label, overdue };
}

export function KidHome({
  user,
  onLogout,
  notificationRoute,
}: {
  user: User;
  onLogout: () => void;
  notificationRoute?: { type: string | null; nonce: number } | null;
}) {
  const previewChild = useKidPreview();
  const readOnly = !!previewChild;
  const theme = useTheme();
  const [me, setMe] = useState<User>(user);
  const [assignments, setAssignments] = useState<Expanded[]>([]);
  const [history, setHistory] = useState<Expanded[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [kudos, setKudos] = useState<KudosAward[]>([]);
  const [earnedBadges, setEarnedBadges] = useState<EarnedBadge[]>([]);
  const [approvedTotal, setApprovedTotal] = useState<number | null>(null);
  const [expiringGrit, setExpiringGrit] = useState(0);
  const [bankRequests, setBankRequests] = useState<SpendRequest[]>([]);
  const [bankGrants, setBankGrants] = useState<TimeGrant[]>([]);
  const [swapsIn, setSwapsIn] = useState<Expanded[]>([]);
  const [siblings, setSiblings] = useState<User[]>([]);
  const [household, setHousehold] = useState<Household | null>(null);
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [historyOpen, setHistoryOpen] = useState(false);
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [siblingWins, setSiblingWins] = useState<Record<string, Assignment[]>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [spendOpen, setSpendOpen] = useState(false);
  const [spendError, setSpendError] = useState<string | null>(null);
  const [proposeOpen, setProposeOpen] = useState(false);
  const [replyFor, setReplyFor] = useState<Expanded | null>(null);
  const [remindFor, setRemindFor] = useState<Expanded | null>(null);
  const [swapFor, setSwapFor] = useState<Expanded | null>(null);
  const [snack, setSnack] = useState("");
  const [tab, setTab] = useTabHistory("home", readOnly ? onLogout : undefined);
  const [celebrate, setCelebrate] = useState(0);
  const prevBalance = useRef<number | null>(null);
  const acknowledgedKudos = useRef(new Set<string>());

  const currencyName = currencyDisplayName(household);
  const accentColor = kidAccent(me.color, theme.colors.primary);
  const goodsRate = effectiveGoodsRate(me.goods_rate, household?.goods_rate);
  const bank = bankView(me.balance, goodsRate, screenRate(household));
  const dollarValue = bank.dollars === null ? null : bank.dollars.toFixed(2);

  const reload = useMemo(() => createRefreshQueue(async () => {
    setRefreshing(true);
    try {
      const [freshMe, list, hist, gs, awards, swaps, kids, hh, bcs, reps, requests, grants] = await Promise.all([
        client.pb.collection("users").getOne<User>(user.id),
        client.listActiveAssignmentsForChild(user.id),
        client.listApprovedHistory(user.id, 50, previewChild),
        client.listGoals(user.id),
        client.listKudosForChild(user.id).then((rows) => {
          // Keep the award history current even if another home-screen read fails.
          setKudos(rows);
          return rows;
        }),
        client.listIncomingSwaps(user.id),
        client.listChildren(user.household),
        client.getHousehold(user.household),
        client.getRecentBroadcasts(user.household, 5),
        client.listBroadcastReplies(user.id),
        client.listSpendRequestsForChild(user.id),
        client.listQueuedGrantsForChild(user.id),
      ]);
      await Promise.all([
        client.listEarnedBadges(user.id).then(setEarnedBadges).catch(() => {}),
        client.countApprovedChores(user.id).then(setApprovedTotal).catch(() => {}),
        client.getExpiringGrit(freshMe, hh).then(setExpiringGrit).catch(() => setExpiringGrit(0)),
      ]);
      setMe(freshMe);
      setAssignments(list as Expanded[]);
      setHistory(hist as Expanded[]);
      setGoals(gs);
      setBankRequests(requests);
      setBankGrants(grants);
      setSwapsIn((swaps as Expanded[]).filter((s) => s.child !== user.id));
      setSiblings(kids.filter((k) => k.id !== user.id));
      setHousehold(hh);
      setBroadcasts(bcs);
      setReplies(Object.fromEntries(reps.map((r) => [r.broadcast, r.code])));
      if (readOnly) return;
      const unseen = awards.filter((award) => !award.seen_at && !acknowledgedKudos.current.has(award.id));
      if (
        unseen.length === 0 &&
        shouldCelebrate(prevBalance.current, freshMe.balance, !!freshMe.calm_mode)
      ) {
        setCelebrate((n) => n + 1);
      }
      prevBalance.current = freshMe.balance;
      if (unseen.length > 0) {
        unseen.forEach((award) => acknowledgedKudos.current.add(award.id));
        if (!freshMe.calm_mode) setCelebrate((n) => n + 1);
        void Promise.all(unseen.map((award) => client.markKudosSeen(award.id))).catch(() => {
          unseen.forEach((award) => acknowledgedKudos.current.delete(award.id));
        });
      }
    } catch (e) {
      // Network failures already surface via the offline banner — an extra
      // toast on top would just be noise. Anything else still gets one.
      if (!isNetworkError(e)) setSnack(errorMessage(e));
    } finally {
      setRefreshing(false);
    }
  }), [user.id, user.household, previewChild, readOnly]);

  useGrantStatusRefresh(readOnly ? 0 : bankRequests.filter((grant) => grant.grant_status === "queued").length + bankGrants.filter((grant) => grant.grant_status === "queued").length, reload);

  useEffect(() => {
    void reload();
  }, [reload]);

  // Rebuild the realtime socket + re-fetch on foreground and on reconnect —
  // a dead SSE socket fires no error, so without this events silently stop
  // after backgrounding or a network blip (see useRealtimeResume).
  useRealtimeResume(reload);

  // A tapped broadcast notification opens the Family tab (see App.tsx's Linking wiring)
  // and refreshes it, since broadcasts have no live subscription. Keyed off the nonce so
  // tapping the same notification twice re-navigates.
  useEffect(() => {
    if (!notificationRoute) return;
    const target = kidTabForNotificationType(notificationRoute.type);
    if (target) {
      setTab(target);
      void reload();
    }
  }, [notificationRoute, reload]);

  // Realtime: re-fetch when this kid's assignments, goals, or balance change,
  // so approvals show up without pull-to-refresh. Best-effort — if the
  // subscription fails, pull-to-refresh still works.
  useEffect(() => {
    let unsub: (() => void) | undefined;
    let disposed = false;
    client
      .subscribeToKidUpdates(user.id, () => void reload(), previewChild)
      .then((u) => {
        if (disposed) u();
        else unsub = u;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      unsub?.();
    };
  }, [user.id, reload, previewChild]);

  useEffect(() => {
    if (!leaderboardOpen || !household?.kids_see_stats || siblings.length === 0) return;
    void Promise.all(
      siblings.map((s) =>
        client.listApprovedHistory(s.id, 3).then((wins) => ({ id: s.id, wins }))
      )
    ).then((results) => {
      const map: Record<string, Assignment[]> = {};
      for (const { id, wins } of results) map[id] = wins;
      setSiblingWins(map);
    });
  }, [leaderboardOpen, siblings, household?.kids_see_stats]);

  const act = (fn: () => Promise<unknown>, okMessage?: string) => async () => {
    if (readOnly) return;
    try {
      await fn();
      if (okMessage) setSnack(okMessage);
      await reload();
    } catch (e) {
      setSnack(errorMessage(e));
    }
  };

  async function sendReply(broadcastId: string, code: string) {
    if (readOnly) return;
    try {
      await client.sendBroadcastReply(broadcastId, user.id, code);
      setReplies((r) => ({ ...r, [broadcastId]: code }));
      setSnack("Sent to your parents ✅");
    } catch (e) {
      setSnack(errorMessage(e));
    }
  }

  async function requestHelp(id: string, requested: boolean) {
    if (readOnly) return;
    try {
      await client.setHelpRequested(id, requested);
      await reload();
      setSnack(requested ? "Help requested — parents notified 🆘" : "Help request cancelled.");
    } catch (e) {
      setSnack(errorMessage(e));
    }
  }

  async function markDone(id: string, note = "") {
    if (readOnly) return;
    const choice = await chooseTimeReward(assignments.find((a) => a.id === id)?.expand?.chore);
    if (!choice) return;
    await act(() => completeWithoutPhoto(id, choice, note), "Marked done — waiting for approval!")();
  }

  async function markDoneWithPhoto(id: string, resubmit = false, note = "") {
    if (readOnly) return;
    try {
      const assignment = assignments.find((a) => a.id === id);
      const chore = assignment?.expand?.chore;
      const proof = resubmit ? "photo" : await choosePhotoProof(chore, currencyName, assignment);
      if (!proof) return;
      const choice = await chooseTimeReward(chore);
      if (!choice) return;
      const result = proof === "half"
        ? await completeWithoutPhoto(id, choice, note, true).then(() => "done" as const)
        : await takePhotoAndComplete(id, choice, note);
      if (result === "no-permission") {
        setSnack("Camera permission needed to submit this chore.");
        return;
      }
      if (result === "cancelled") return;
      setSnack(proof === "half" ? "Submitted for up to half credit." : resubmit ? "Sent back for another look!" : "Marked done — waiting for approval!");
      await reload();
    } catch (e) {
      setSnack(errorMessage(e));
    }
  }

  const toDo = assignments.filter((a) => a.status === "assigned");
  const streak = me.streak_count ?? 0;
  const calm = !!me.calm_mode;
  const badges = computeBadges({
    approvedCount: approvedTotal ?? history.length,
    streakDays: streak,
    goalsAchieved: goals.filter((g) => g.badge_qualified_at).length,
    balance: me.balance,
  }, earnedBadges);

  return (
    <SafeAreaView style={styles.container} edges={readOnly ? [] : ["top"]}>
      <KidScreenHeader name={me.display_name} greeting={`${me.avatar_emoji ? me.avatar_emoji + " " : ""}Hi, ${user.display_name}`} onClose={onLogout}>
        <GritButton
          rows={[
            { id: me.id, display_name: "You", balance: me.balance, goods_rate: me.goods_rate },
            ...(household?.kids_see_balances ? siblings : []),
          ]}
          currency={currencyName}
          goodsRate={household?.goods_rate ?? 0}
          screenRate={screenRate(household)}
        />
        <HeaderMenu userId={user.id} onLogout={onLogout} />
      </KidScreenHeader>

      <OfflineBanner />

      <ScrollView
        key={tab}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
      >
        {tab === "home" && (
          <>
            <ClaimHero
              name={me.display_name}
              avatar={me.avatar_emoji || "🧒"}
              avatarUri={avatarUrl(client.pb, me, "100x100")}
              balance={me.balance}
              currencyName={currencyName}
              dollarValue={dollarValue}
              screenMinutes={bank.screenMinutes}
              toDoLabel={toDo.length === 0 ? "Nothing to do — go play! 🎉" : `${toDo.length} chore${toDo.length === 1 ? "" : "s"} to do`}
              accent={accentColor}
              onSpend={() => { if (!readOnly) setSpendOpen(true); }}
              onAvatarPress={readOnly ? undefined : () => void changeAvatar(me.id, setSnack).then((ok) => { if (ok) void reload(); })}
              animated={!calm}
            />
            <StreakHistory child={user.id} days={streak} />
            {household && <KidActivity user={user} household={household} currencyName={currencyName} monthOnly={calm} revision={history} />}
            {!calm && <BadgeShelf childId={user.id} badges={badges} streakDays={streak} kudos={kudos} currency={currencyName} household={household} />}
            <KudosHistory awards={kudos} currencyName={currencyName} />
            <GritTransfers user={me} goodsRate={goodsRate} available={kidBankSummary(me.balance, [], bankRequests).available} currency={currencyName} onSent={reload} />
            <MyBank childId={household ? user.id : undefined} expiringGrit={expiringGrit} earnedTime={<EarnedTimeBank childId={user.id} kidControl />} balance={me.balance} currency={currencyName} goodsRate={goodsRate} screenRate={screenRate(household)} assignments={assignments} goals={goals} requests={bankRequests} grants={bankGrants} />
            {!readOnly && <KidTimeAsk key={user.id} childId={user.id} onOpenChores={() => setTab("chores")} />}

        {swapsIn.length > 0 && (
          <>
            <Text variant="titleMedium" style={styles.heading}>
              Swap offers 🔄
            </Text>
            {swapsIn.map((a) => (
              <Card key={a.id} style={styles.choreCard}>
                <Card.Content>
                  <Text variant="titleMedium">{a.expand?.chore?.name ?? "Chore"}</Text>
                  <Text variant="bodySmall">
                    {a.expand?.child?.display_name ?? "Someone"} wants you to take this
                    {a.expand?.chore ? ` (+${payLabel(a.expand.chore, currencyName)})` : ""}
                  </Text>
                  <View style={styles.buttonRow}>
                    <Button mode="contained" disabled={readOnly} onPress={act(() => client.respondToSwap(a, user.id, true), "It's yours now!")}>
                      Take it
                    </Button>
                    <Button mode="outlined" disabled={readOnly} onPress={act(() => client.respondToSwap(a, user.id, false), "Passed.")}>
                      No thanks
                    </Button>
                  </View>
                </Card.Content>
              </Card>
            ))}
          </>
        )}
          </>
        )}

        {tab === "chores" && (
          <>
        <View style={styles.headingRow}>
          <Text variant="titleMedium" style={styles.heading}>
            My chores
          </Text>
          <Button compact disabled={readOnly} icon="lightbulb-outline" onPress={() => setProposeOpen(true)}>
            Suggest one
          </Button>
        </View>
        {assignments.length === 0 && <Text>No chores right now. 🎉</Text>}
        {assignments.map((a) => {
          const chore = a.expand?.chore;
          const due = a.time_offer_bonus_minutes ? null : dueInfo(a.due_at ? { ...chore, due_at: a.due_at } as Chore : chore);
          const offered = !!a.swap_to;
          return (
            <ChoreSummaryCard
              key={a.id}
              title={`${chore?.race && !a.time_offer_bonus_minutes ? "🏁 " : ""}${chore?.name ?? "Chore"}`}
              detail={STATUS_LABEL[a.status] ?? a.status}
              reward={chore ? assignmentPayLabel(a, chore, currencyName) : undefined}
            >
              <OccurrenceLabel assignment={a} />
              <ConversationButton assignmentId={a.id} />
              {a.status === "completed" && a.photo_half_credit && <Text variant="bodySmall">No photo · Up to 50% credit</Text>}
              {chore ? (
                <ChoreNotes text={chore.description} />
              ) : null}
              {due ? (
                <Chip compact icon="clock-outline" style={[due.overdue ? styles.overdueChip : styles.dueChip, due.overdue ? { backgroundColor: theme.colors.errorContainer } : {}]}>
                  {due.label}
                </Chip>
              ) : null}
              {a.status === "rejected" ? (
                <>
                  {a.rejection_message ? (
                    <Text style={[styles.rejected, { color: theme.colors.error }]}>Parent said: {a.rejection_message}</Text>
                  ) : null}
                  {a.kid_response ? (
                    <Text style={[styles.kidSaid, { color: theme.colors.onSurfaceVariant }]}>You said: {a.kid_response}</Text>
                  ) : null}
                  <View style={styles.buttonRow}>
                    <Button mode="outlined" disabled={readOnly} icon="reply" onPress={() => setReplyFor(a)}>
                      Reply
                    </Button>
                    {a.timer_minutes ? <ChoreTimer assignment={a} onStarted={reload} onComplete={async (note) => {
                      await markDoneWithPhoto(a.id, true, note);
                    }} /> : <Button mode="contained" disabled={readOnly} icon="camera" onPress={() => markDoneWithPhoto(a.id, true)}>
                      Redo with photo
                    </Button>}
                  </View>
                </>
              ) : null}
              {a.status === "assigned" ? (
                <>
                  {a.timer_minutes ? <ChoreTimer assignment={a} onStarted={reload} onComplete={async (note) => {
                    if (chore?.photo_required) await markDoneWithPhoto(a.id, false, note);
                    else await markDone(a.id, note);
                  }} /> : chore?.photo_required ? (
                    <ChunkyButton
                      label={chore.photo_half_credit ? "Mark done" : "Take photo & mark done"}
                      disabled={readOnly}
                      onPress={() => markDoneWithPhoto(a.id)}
                      icon="camera"
                      style={styles.doneBtn}
                    />
                  ) : (
                    <ChunkyButton
                      label="Mark done"
                      disabled={readOnly}
                      onPress={() => markDone(a.id)}
                      icon="check-circle"
                      style={styles.doneBtn}
                    />
                  )}
                  <View style={styles.utilityRow}>
                    <HelpRequestButton requested={!!a.needs_help} onChange={(requested) => requestHelp(a.id, requested)} />
                    <IconButton disabled={readOnly} icon="alarm" size={18} onPress={() => setRemindFor(a)} />
                    {siblings.length > 0 && !offered && !a.time_offer_bonus_minutes ? (
                      <IconButton disabled={readOnly} icon="swap-horizontal" size={18} onPress={() => setSwapFor(a)} />
                    ) : null}
                    {offered ? <Text variant="bodySmall" style={styles.offeredNote}>Swap offered…</Text> : null}
                    {a.kid_reminder_at ? <Text variant="bodySmall" style={styles.offeredNote}>⏰ set</Text> : null}
                  {a.needs_help ? <Text variant="bodySmall" style={styles.offeredNote}>🆘 help requested</Text> : null}
                  </View>
                </>
              ) : null}
            </ChoreSummaryCard>
          );
        })}
          </>
        )}

        {tab === "goals" && (
          <>
        <Text variant="titleMedium" style={styles.heading}>
          My goals 🎯
        </Text>
        <GoalList
          goals={goals}
          balance={me.balance}
          currencyName={currencyName}
          goodsRate={goodsRate}
          onCreate={async (name, target) => {
            await client.createGoal(user.id, name, target);
            setSnack("Goal added!");
            await reload();
          }}
          onEdit={async (goal, name, details, target) => {
            await client.updateGoal(goal.id, name, details, target);
            setSnack("Goal updated");
            await reload();
          }}
          onDelete={(g) =>
            Alert.alert("Delete goal", `Delete the "${g.name}" goal?`, [
              { text: "Cancel", style: "cancel" },
              { text: "Delete", style: "destructive", onPress: () => act(() => client.deleteGoal(g.id))() },
            ])
          }
        />
          </>
        )}

        {tab === "family" && (
          <>
        <ShoppingListButton />
        {broadcasts.length > 0 && (
          <>
            <Text variant="titleMedium" style={styles.heading}>
              From parent 📣
            </Text>
            {broadcasts.map((b) => (
              <Card key={b.id} style={styles.choreCard}>
                <Card.Content>
                  <Text variant="bodyMedium">{b.message}</Text>
                  <Text variant="bodySmall" style={styles.date}>
                    {householdDateTime(b.created)}
                  </Text>
                  <BroadcastReplies sent={replies[b.id]} onReply={(c) => void sendReply(b.id, c)} />
                </Card.Content>
              </Card>
            ))}
          </>
        )}

        {household?.kids_see_stats && siblings.length > 0 && (
          <List.Accordion
            title="🏆 Sibling leaderboard"
            expanded={leaderboardOpen}
            onPress={() => setLeaderboardOpen((v) => !v)}
            style={styles.historyAccordion}
          >
            {[...siblings]
              .sort((a, b) => (b.streak_count ?? 0) - (a.streak_count ?? 0))
              .map((sib) => {
                const wins = siblingWins[sib.id] ?? [];
                return (
                  <Card key={sib.id} style={[styles.choreCard, styles.sibCard]}>
                    <Card.Content>
                      <View style={styles.sibRow}>
                        <Avatar user={sib} size={36} />
                        <View style={{ flex: 1 }}>
                          <Text variant="titleSmall" style={{ fontWeight: "700" }}>
                            {sib.display_name}
                          </Text>
                          {(sib.streak_count ?? 0) >= 1 ? (
                            <Text variant="bodySmall" style={{ color: theme.colors.primary }}>
                              🔥 {sib.streak_count}-day streak
                            </Text>
                          ) : (
                            <Text variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                              No streak yet
                            </Text>
                          )}
                        </View>
                      </View>
                      {wins.length > 0 && (
                        <View style={styles.sibWins}>
                          {wins.map((w) => (
                            <Text key={w.id} variant="bodySmall" style={{ color: theme.colors.onSurfaceVariant }}>
                              ✅ {(w as Expanded).expand?.chore?.name ?? "Chore"}{" "}
                              <Text style={{ color: theme.colors.onSurfaceVariant, opacity: 0.7 }}>
                                {w.approved_at ? householdDateTime(w.approved_at) : ""}
                              </Text>
                            </Text>
                          ))}
                        </View>
                      )}
                    </Card.Content>
                  </Card>
                );
              })}
          </List.Accordion>
        )}

        {history.length > 0 && (
          <List.Accordion
            title={`My history (${history.length}${history.length === 50 ? "+" : ""})`}
            expanded={historyOpen}
            onPress={() => setHistoryOpen((v) => !v)}
            style={styles.historyAccordion}
          >
            {history.map((a) => (
              <ArchiveRow key={a.id} kind="assignment" id={a.id} label={a.expand?.chore?.name ?? "chore"} onChanged={() => void reload()}><Card style={[styles.choreCard, styles.historyCard]}>
                <Card.Content>
                  <View style={styles.historyRow}>
                    <Text variant="bodyLarge" style={styles.historyText}>
                      {a.expand?.chore?.name ?? "Chore"}
                      {a.reaction ? `  ${a.reaction}` : ""}
                    </Text>
                    <Text variant="bodyMedium" style={[styles.historyText, styles.earned, { color: theme.colors.primary }]}>
                      +{a.expand?.chore ? assignmentPayLabel(a, a.expand.chore, currencyName, a.credit_percent) : "?"}
                      {a.credit_percent && a.credit_percent < 100 ? ` (${a.credit_percent}% credit)` : ""}
                    </Text>
                  </View>
                  <ConversationButton assignmentId={a.id} />
                  {a.approval_comment ? (
                    <Text variant="bodyMedium" style={{ marginTop: 10 }}>Parent feedback: {a.approval_comment}</Text>
                  ) : null}
                  {a.approved_at ? (
                    <Text variant="bodySmall" style={styles.date}>
                      {a.completed_at ? `Done ${householdDateTime(a.completed_at)} · ` : ""}Approved {householdDateTime(a.approved_at)}
                    </Text>
                  ) : null}
                </Card.Content>
              </Card></ArchiveRow>
            ))}
          </List.Accordion>
        )}
          </>
        )}
      </ScrollView>

      <BottomNavigation.Bar
        navigationState={{
          index: Math.max(0, KID_TABS.findIndex((t) => t.key === tab)),
          routes: KID_TABS,
        }}
        onTabPress={({ route }) => setTab(route.key)}
      />

      <SpendDialog
        currencyName={currencyName}
        goodsRate={effectiveGoodsRate(me.goods_rate, household?.goods_rate)}
        screenRate={screenRate(household)}
        balance={me.balance}
        visible={spendOpen}
        onClose={() => setSpendOpen(false)}
        error={spendError}
        onDismissError={() => setSpendError(null)}
        onSubmit={async (amount, description) => {
          try {
            await client.submitSpendRequest(user.id, amount, description);
            setSpendOpen(false);
            setSnack("Spend request sent to your parent!");
          } catch (e) {
            setSpendError(errorMessage(e));
          }
        }}
        onScreenTime={async (minutes) => {
          try {
            await client.submitScreenTimeRequest(user.id, minutes, screenRate(household));
            setSpendOpen(false);
            setSnack(`Asked for ${minutes} min of screen time!`);
          } catch (e) {
            setSpendError(errorMessage(e));
          }
        }}
      />

      <ProposeDialog
        goodsRate={goodsRate}
        currencyName={currencyName}
        visible={proposeOpen}
        onClose={() => setProposeOpen(false)}
        onSubmit={async (name, reward) => {
          try {
            await client.proposeChore(user.household, user.id, name, reward);
            setProposeOpen(false);
            setSnack("Idea sent — fingers crossed! 💡");
          } catch (e) {
            setSnack(errorMessage(e));
          }
        }}
      />

      <ReplyDialog
        assignment={replyFor}
        onClose={() => setReplyFor(null)}
        onSubmit={async (message) => {
          if (!replyFor) return;
          try {
            await client.respondToRejection(replyFor.id, message);
            setReplyFor(null);
            setSnack("Reply sent!");
            await reload();
          } catch (e) {
            setSnack(errorMessage(e));
          }
        }}
      />

      <RemindDialog
        assignment={remindFor}
        onClose={() => setRemindFor(null)}
        onPick={async (when) => {
          if (!remindFor) return;
          try {
            await client.setKidReminder(remindFor.id, when);
            setRemindFor(null);
            setSnack("Reminder set! ⏰");
            await reload();
          } catch (e) {
            setSnack(errorMessage(e));
          }
        }}
      />

      <SwapDialog
        assignment={swapFor}
        siblings={siblings}
        onClose={() => setSwapFor(null)}
        onPick={async (siblingId) => {
          if (!swapFor) return;
          try {
            await client.offerSwap(swapFor.id, siblingId);
            setSwapFor(null);
            setSnack("Swap offered! 🔄");
            await reload();
          } catch (e) {
            setSnack(errorMessage(e));
          }
        }}
      />

      <Snackbar visible={!!snack} onDismiss={() => setSnack("")} duration={5000}>
        {snack}
      </Snackbar>

      <Celebration trigger={celebrate} />
    </SafeAreaView>
  );
}

function GoalList({
  goals,
  balance,
  currencyName,
  goodsRate,
  onCreate,
  onEdit,
  onDelete,
}: {
  goals: SavingsGoal[];
  balance: number;
  currencyName: string;
  goodsRate: number;
  onCreate: (name: string, target: GoalTarget) => Promise<void>;
  onEdit: (goal: SavingsGoal, name: string, details: string, target?: GoalTarget) => Promise<void>;
  onDelete: (goal: SavingsGoal) => void;
}) {
  const readOnly = !!useKidPreview();
  const [name, setName] = useState("");
  const [draft, setDraft] = useState(emptyGoalTarget);
  const [editing, setEditing] = useState<SavingsGoal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preview = previewGoalTarget(Number(draft.raw), draft.unit, goodsRate);
  const [open, setOpen] = useState<string | null>(null);

  async function add() {
    if (!preview || !name.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await onCreate(name.trim(), preview);
      setName("");
      setDraft(emptyGoalTarget);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.goalList}>
      {goals.map((g) => {
        const target = goalProgressTarget(g, goodsRate);
        const progress = g.achieved ? 1 : Math.max(0, Math.min(balance / target, 1));
        return (
          <Card key={g.id} style={styles.choreCard}>
            <Card.Content>
              <View style={styles.choreRow}>
                <Text
                  variant="titleSmall"
                  style={{ flex: 1 }}
                  numberOfLines={open === g.id ? undefined : 1}
                  onPress={() => setOpen(open === g.id ? null : g.id)}
                >
                  {g.achieved ? "🏆 " : ""}
                  {g.name}
                </Text>
                <View style={styles.goalRight}>
                  <IconButton disabled={readOnly} icon="pencil-outline" size={18} accessibilityLabel={`Edit goal ${g.name}`} onPress={() => setEditing(g)} />
                  <IconButton disabled={readOnly} icon="close" size={18} accessibilityLabel={`Delete goal ${g.name}`} onPress={() => onDelete(g)} />
                </View>
              </View>
              <Text variant="bodySmall">
                {g.achieved ? "Done · " : `${roundGrit(balance)} / `}{goalTargetLabel(target, g.target_dollars, currencyName, goodsRate)}
              </Text>
              <ProgressBar progress={progress} style={styles.goalBar} />
              <Text variant="bodySmall">{goalBadgeStatus(g, currencyName)}</Text>
              {open === g.id && g.details ? (
                <Text variant="bodySmall" style={{ marginTop: 6 }}>
                  {g.details}
                </Text>
              ) : null}
            </Card.Content>
          </Card>
        );
      })}
      <View style={styles.goalForm}>
        <TextInput
          dense
          editable={!readOnly}
          placeholder="New goal (e.g. LEGO set)"
          value={name}
          onChangeText={setName}
          maxLength={GOAL_NAME_MAX}
        />
        <View style={styles.goalFormActions}>
          <GoalTargetInput currencyName={currencyName} goodsRate={goodsRate} value={draft} onChange={setDraft} style={styles.goalTargetInput} />
          <Button compact mode="contained-tonal" loading={busy} disabled={readOnly || busy || !name.trim() || !preview} onPress={add}>
            Add
          </Button>
        </View>
      </View>
      {error ? <Text accessibilityLiveRegion="polite">{error}</Text> : null}
      {editing && <GoalEditor goal={editing} title={`Editing ${editing.name}`} currencyName={currencyName} goodsRate={goodsRate}
        onClose={() => setEditing(undefined)} onSave={(name, details, target) => onEdit(editing, name, details, target)} />}
    </View>
  );
}

function SpendDialog({
  currencyName,
  goodsRate,
  screenRate: rate,
  balance,
  visible,
  onClose,
  error,
  onDismissError,
  onSubmit,
  onScreenTime,
}: {
  currencyName: string;
  goodsRate: number;
  screenRate: number;
  balance: number;
  visible: boolean;
  onClose: () => void;
  error: string | null;
  onDismissError: () => void;
  onSubmit: (amount: number, description: string) => void;
  onScreenTime: (minutes: ScreenPreset) => void;
}) {
  const [mode, setMode] = useState<"screen" | "other">("screen");
  const [amount, setAmount] = useState("10");
  const [description, setDescription] = useState("");
  const grit = Number(amount.replace(",", "."));

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onClose}>
        <Dialog.Title>Ask to spend</Dialog.Title>
        <Dialog.Content>
          <SegmentedButtons
            value={mode}
            onValueChange={(v) => setMode(v as "screen" | "other")}
            buttons={[
              { value: "screen", label: "Screen time", icon: "tablet" },
              { value: "other", label: "Something else", icon: "gift-outline" },
            ]}
            style={styles.dialogInput}
          />
          {mode === "screen" ? (
            <View style={styles.screenPresets}>
              {SCREEN_PRESETS.map((m) => {
                const cost = screenCost(m, rate);
                return (
                  <Button
                    key={m}
                    mode="contained-tonal"
                    disabled={cost > balance}
                    onPress={() => onScreenTime(m)}
                  >
                    {m} min · {cost} {currencyName}
                  </Button>
                );
              })}
              <Text variant="bodySmall" style={styles.conversion}>
                Want more? Send another request.
              </Text>
            </View>
          ) : null}
          {mode === "other" ? (
            <>
              <TextInput
                label="What do you want?"
                value={description}
                onChangeText={setDescription}
                style={styles.dialogInput}
              />
              <CurrencyAmountInput label={currencyName} currency={currencyName} goodsRate={goodsRate}
                value={amount} onChangeText={setAmount} />
              {grit > balance ? (
                <Text variant="bodySmall" style={styles.conversion}>
                  You only have {roundGrit(balance)} {currencyName}.
                </Text>
              ) : null}
            </>
          ) : null}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onClose}>Cancel</Button>
          {mode === "other" ? (
            <Button
              mode="contained"
              disabled={!description.trim() || !(grit > 0) || grit > balance}
              onPress={() => onSubmit(grit, description.trim())}
            >
              Send
            </Button>
          ) : null}
        </Dialog.Actions>
      </Dialog>
      <Dialog visible={!!error} onDismiss={onDismissError}>
        <Dialog.Title>Can't send that</Dialog.Title>
        <Dialog.Content>
          <Text variant="bodyMedium">{error}</Text>
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onDismissError}>OK</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

function ProposeDialog({
  currencyName,
  goodsRate,
  visible,
  onClose,
  onSubmit,
}: {
  currencyName: string;
  goodsRate: number;
  visible: boolean;
  onClose: () => void;
  onSubmit: (name: string, reward: number) => void;
}) {
  const [name, setName] = useState("");
  const [reward, setReward] = useState("10");
  const grit = Number(reward.replace(",", "."));

  return (
    <Portal>
      <Dialog visible={visible} onDismiss={onClose}>
        <Dialog.Title>Suggest a chore 💡</Dialog.Title>
        <Dialog.Content>
          <TextInput
            label="What will you do?"
            value={name}
            onChangeText={setName}
            style={styles.dialogInput}
          />
          <CurrencyAmountInput label={`Asking ${currencyName}`} currency={currencyName} goodsRate={goodsRate}
            value={reward} onChangeText={setReward} />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            mode="contained"
            disabled={!name.trim() || !Number.isFinite(grit) || grit <= 0}
            onPress={() => onSubmit(name.trim(), grit)}
          >
            Send
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

function ReplyDialog({
  assignment,
  onClose,
  onSubmit,
}: {
  assignment: Expanded | null;
  onClose: () => void;
  onSubmit: (message: string) => void;
}) {
  const [message, setMessage] = useState("");

  return (
    <Portal>
      <Dialog visible={!!assignment} onDismiss={onClose}>
        <Dialog.Title>Reply about {assignment?.expand?.chore?.name ?? "this chore"}</Dialog.Title>
        <Dialog.Content>
          {assignment?.rejection_message ? (
            <Text variant="bodySmall" style={styles.dialogContext}>
              Parent said: {assignment.rejection_message}
            </Text>
          ) : null}
          <TextInput
            label="Your reply"
            value={message}
            onChangeText={setMessage}
            multiline
          />
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onClose}>Cancel</Button>
          <Button
            mode="contained"
            disabled={!message.trim()}
            onPress={() => {
              onSubmit(message.trim());
              setMessage("");
            }}
          >
            Send
          </Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

function RemindDialog({
  assignment,
  onClose,
  onPick,
}: {
  assignment: Expanded | null;
  onClose: () => void;
  onPick: (when: Date) => void;
}) {
  const [customTime, setCustomTime] = useState("");
  const [customError, setCustomError] = useState("");

  function reset() {
    setCustomTime("");
    setCustomError("");
  }

  function pickCustom() {
    const match = customTime.trim().match(/^(\d{1,2}):(\d{2})$/);
    if (!match) {
      setCustomError("Use HH:MM format (e.g. 17:30)");
      return;
    }
    const h = parseInt(match[1], 10);
    const m = parseInt(match[2], 10);
    if (h > 23 || m > 59) {
      setCustomError("Invalid time");
      return;
    }
    const d = nextHouseholdTime(`${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`);
    reset();
    onPick(d);
  }

  const presets: Array<[string, () => Date]> = [
    ["In 30 min", () => new Date(Date.now() + 30 * 60e3)],
    ["In 1 hour", () => new Date(Date.now() + 3600e3)],
    ["In 3 hours", () => new Date(Date.now() + 3 * 3600e3)],
    [
      "Tomorrow morning",
      () => {
        return nextHouseholdTime("09:00", true);
      },
    ],
  ];

  return (
    <Portal>
      <Dialog visible={!!assignment} onDismiss={() => { reset(); onClose(); }}>
        <Dialog.Title>Remind me ⏰</Dialog.Title>
        <Dialog.Content>
          {presets.map(([label, make]) => (
            <Button key={label} style={styles.presetBtn} mode="outlined" onPress={() => { reset(); onPick(make()); }}>
              {label}
            </Button>
          ))}
          <View style={styles.customTimeRow}>
            <TextInput
              mode="outlined"
              label="Custom time (HH:MM)"
              placeholder="e.g. 17:30"
              value={customTime}
              onChangeText={(v) => { setCustomTime(v); setCustomError(""); }}
              keyboardType="numbers-and-punctuation"
              dense
              style={styles.customTimeInput}
              error={!!customError}
            />
            <Button mode="contained-tonal" onPress={pickCustom} style={styles.customTimeBtn}>
              Set
            </Button>
          </View>
          {!!customError && (
            <Text variant="bodySmall" style={styles.customTimeError}>{customError}</Text>
          )}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={() => { reset(); onClose(); }}>Cancel</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

function SwapDialog({
  assignment,
  siblings,
  onClose,
  onPick,
}: {
  assignment: Expanded | null;
  siblings: User[];
  onClose: () => void;
  onPick: (siblingId: string) => void;
}) {
  return (
    <Portal>
      <Dialog visible={!!assignment} onDismiss={onClose}>
        <Dialog.Title>Offer to… 🔄</Dialog.Title>
        <Dialog.Content>
          {siblings.map((s) => (
            <Button key={s.id} style={styles.presetBtn} mode="outlined" onPress={() => onPick(s.id)}>
              {s.display_name}
            </Button>
          ))}
        </Dialog.Content>
        <Dialog.Actions>
          <Button onPress={onClose}>Cancel</Button>
        </Dialog.Actions>
      </Dialog>
    </Portal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 10 },

  balanceCard: { marginBottom: 4, borderRadius: 20, overflow: "hidden" },
  balanceHeader: {
    alignItems: "center",
    paddingTop: 16,
    paddingBottom: 12,
    flexDirection: "row",
    justifyContent: "center",
    gap: 10,
  },
  balanceHeaderEmoji: { fontSize: 32 },
  balanceHeaderName: { fontSize: 18, fontWeight: "800", color: "#fff" },
  balanceContent: { paddingTop: 12 },
  balanceCurrencyLabel: { opacity: 0.7, marginBottom: 2 },
  balance: { fontSize: 56, fontWeight: "900", lineHeight: 62, marginVertical: 2 },
  todoLine: { marginBottom: 10, opacity: 0.65 },
  dollarValue: { opacity: 0.6, marginBottom: 4 },
  spendButtonContent: { paddingVertical: 4 },
  spendButtonLabel: { fontWeight: "700" },

  heading: { marginTop: 8, marginBottom: 4, fontWeight: "700" },
  headingRow: { flexDirection: "row", flexWrap: "wrap", columnGap: 8, justifyContent: "space-between", alignItems: "center" },

  choreCard: { borderRadius: 16, marginBottom: 2 },
  historyCard: { opacity: 0.75 },
  historyAccordion: { marginTop: 8, paddingVertical: 0 },
  historyRow: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", columnGap: 8, rowGap: 4 },
  historyText: { maxWidth: "100%" },
  choreRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  rejected: { marginTop: 4 },
  kidSaid: { marginTop: 2, fontStyle: "italic" },
  earned: { fontWeight: "700" },
  date: { opacity: 0.5, marginTop: 2 },
  doneBtn: { marginTop: 10, borderRadius: 12 },
  doneBtnContent: { paddingVertical: 6 },
  doneBtnLabel: { fontSize: 15, fontWeight: "700" },
  buttonRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
  utilityRow: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 4, marginTop: 2 },
  offeredNote: { opacity: 0.6 },
  dueChip: { alignSelf: "flex-start", marginTop: 4 },
  overdueChip: { alignSelf: "flex-start", marginTop: 4 },

  goalList: { gap: 8 },
  goalRight: { flexDirection: "row", alignItems: "center" },
  goalBar: { marginTop: 6, height: 10, borderRadius: 5 },
  goalForm: { gap: 8 },
  goalFormActions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  goalTargetInput: { width: 70 },
  dialogInput: { marginBottom: 8 },
  dialogContext: { marginBottom: 8, opacity: 0.7 },
  conversion: { marginTop: 6, opacity: 0.7 },
  screenPresets: { gap: 8 },
  presetBtn: { marginBottom: 8 },

  sibCard: { marginBottom: 4 },
  sibRow: { flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 4 },
  sibWins: { gap: 2, marginTop: 4 },

  customTimeRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  customTimeInput: { flex: 1 },
  customTimeBtn: { borderRadius: 12 },
  customTimeError: { color: "red", marginTop: 2 },
});
