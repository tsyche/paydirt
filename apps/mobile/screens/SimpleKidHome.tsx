import { KidScreenHeader } from "../components/KidScreenHeader";
import { useKidPreview } from "../lib/kidPreview";
import { ShoppingListButton } from "../components/ShoppingList";
import { BadgeShelf } from "../components/BadgeShelf";
import { computeBadges, type EarnedBadge } from "@paydirt/shared";
import { StreakHistory } from "../components/StreakHistory";
import { createRefreshQueue, kidBankSummary } from "@paydirt/shared";
import { useGrantStatusRefresh } from "../lib/useGrantStatusRefresh";
import { ConversationButton } from "../components/ChoreConversation";
import { EarnedTimeBank } from "../components/EarnedTimeBank";
import { KidActivity } from "../components/KidActivity";
import { KidTimeAsk } from "../components/TimeAsks";
import { assignmentPayLabel } from "@paydirt/shared";
import { chooseTimeReward } from "../lib/chooseTimeReward";
import { OccurrenceLabel } from "../components/OccurrenceLabel";
import { HelpRequestButton } from "../components/HelpRequestButton";
import { useEffect, useMemo, useRef, useState } from "react";
import { householdDateTime } from "@paydirt/shared";
import { BackHandler, View, ScrollView, StyleSheet, RefreshControl } from "react-native";
import {
  Text,
  Button,
  Dialog,
  Portal,
  Surface,
  Snackbar,
  useTheme,
} from "react-native-paper";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Assignment, Broadcast, Chore, Household, KudosAward, ScreenPreset, User } from "@paydirt/shared";
import {
  currencyDisplayName,
  DEFAULT_CURRENCY_NAME,
  DEFAULT_SCREEN_RATE,
  SCREEN_PRESETS,
  screenCost,
  bankView,
  screenRate,
  shouldCelebrate, errorMessage, kidAccent, effectiveGoodsRate } from "@paydirt/shared";
import { client } from "../lib/client";
import { choosePhotoProof, completeWithoutPhoto, takePhotoAndComplete } from "../lib/completeWithPhoto";
import { useRealtimeResume } from "../lib/useRealtimeResume";
import { SimpleBalanceHero } from "../components/SimpleBalanceHero";
import { changeAvatar } from "../lib/uploadAvatar";
import { BroadcastReplies } from "../components/BroadcastReplies";
import { Celebration } from "../components/Celebration";
import { GritButton } from "../components/GritButton";
import { OfflineBanner } from "../components/OfflineBanner";
import { HeaderMenu } from "../components/HeaderMenu";
import { GritTransfers } from "../components/GritTransfers";
import { KudosHistory } from "../components/KudosHistory";
import { ChoreNotes } from "../components/ChoreNotes";
import { MyBank } from "../components/MyBank";
import { ChoreTimer } from "../components/ChoreTimer";
import type { SavingsGoal, SpendRequest } from "@paydirt/shared";
import type { TimeGrant } from "@paydirt/shared";

type Expanded = Assignment & { expand?: { chore?: Chore } };

export function SimpleKidHome({ user, onLogout }: { user: User; onLogout: () => void }) {
  const previewChild = useKidPreview();
  const readOnly = !!previewChild;
  useEffect(() => {
    if (!readOnly) return;
    const back = BackHandler.addEventListener("hardwareBackPress", () => { onLogout(); return true; });
    return () => back.remove();
  }, [readOnly, onLogout]);
  const theme = useTheme();
  const [me, setMe] = useState<User>(user);
  const [balance, setBalance] = useState(user.balance);
  const [history, setHistory] = useState<Expanded[]>([]);
  const [approvedTotal, setApprovedTotal] = useState<number | null>(null);
  const [historyLimit, setHistoryLimit] = useState(5);
  const [assignments, setAssignments] = useState<Expanded[]>([]);
  const [currencyName, setCurrencyName] = useState(DEFAULT_CURRENCY_NAME);
  const [badgeHousehold, setBadgeHousehold] = useState<Household | null>(null);
  const [householdRate, setHouseholdRate] = useState<number | null>(null);
  const [rate, setRate] = useState(DEFAULT_SCREEN_RATE);
  const [broadcasts, setBroadcasts] = useState<Broadcast[]>([]);
  const [kudos, setKudos] = useState<KudosAward[]>([]);
  const [earnedBadges, setEarnedBadges] = useState<EarnedBadge[]>([]);
  const [bankGoals, setBankGoals] = useState<SavingsGoal[]>([]);
  const [expiringGrit, setExpiringGrit] = useState(0);
  const [bankRequests, setBankRequests] = useState<SpendRequest[]>([]);
  const [bankGrants, setBankGrants] = useState<TimeGrant[]>([]);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [refreshing, setRefreshing] = useState(false);
  const [snack, setSnack] = useState("");
  const [askError, setAskError] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(0);
  const prevBalance = useRef<number | null>(null);
  const acknowledgedKudos = useRef(new Set<string>());

  const goodsRate = effectiveGoodsRate(me.goods_rate, householdRate);
  const calm = !!me.calm_mode;
  const bank = bankView(balance, goodsRate, rate);

  const reload = useMemo(() => createRefreshQueue(async () => {
    setRefreshing(true);
    try {
      const [freshMe, bal, list, household, bcs, reps, awards, goals, requests, grants, past] = await Promise.all([
        client.pb.collection("users").getOne<User>(user.id),
        client.getBalance(user.id),
        client.listActiveAssignmentsForChild(user.id),
        client.getHousehold(user.household),
        client.getRecentBroadcasts(user.household, 3),
        client.listBroadcastReplies(user.id),
        client.listKudosForChild(user.id).then((rows) => {
          // Keep the award history current even if another home-screen read fails.
          setKudos(rows);
          return rows;
        }),
        client.listGoals(user.id),
        client.listSpendRequestsForChild(user.id),
        client.listQueuedGrantsForChild(user.id),
        client.listApprovedHistory(user.id, 50, previewChild),
      ]);
      await Promise.all([
        client.listEarnedBadges(user.id).then(setEarnedBadges).catch(() => {}),
        client.countApprovedChores(user.id).then(setApprovedTotal).catch(() => {}),
        client.getExpiringGrit({ id: user.id, balance: bal }, household).then(setExpiringGrit).catch(() => setExpiringGrit(0)),
      ]);
      setMe(freshMe);
      setBalance(bal);
      setAssignments(list as Expanded[]);
      setCurrencyName(currencyDisplayName(household));
      setBadgeHousehold(household);
      setHouseholdRate(household.goods_rate ?? 0);
      setRate(screenRate(household));
      setBroadcasts(bcs);
      setReplies(Object.fromEntries(reps.map((r) => [r.broadcast, r.code])));
      setBankGoals(goals);
      setBankRequests(requests);
      setBankGrants(grants);
      setHistory(past as Expanded[]);
      if (readOnly) return;
      const unseen = awards.filter((award) => !award.seen_at && !acknowledgedKudos.current.has(award.id));
      if (
        unseen.length === 0 &&
        shouldCelebrate(prevBalance.current, bal, !!freshMe.calm_mode)
      ) {
        setCelebrate((n) => n + 1);
      }
      prevBalance.current = bal;
      if (unseen.length > 0) {
        unseen.forEach((award) => acknowledgedKudos.current.add(award.id));
        if (!freshMe.calm_mode) setCelebrate((n) => n + 1);
        void Promise.all(unseen.map((award) => client.markKudosSeen(award.id))).catch(() => {
          unseen.forEach((award) => acknowledgedKudos.current.delete(award.id));
        });
      }
    } catch (e) {
      setSnack(errorMessage(e));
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

  async function askScreenTime(minutes: ScreenPreset) {
    if (readOnly) return;
    try {
      await client.submitScreenTimeRequest(user.id, minutes, rate);
      setSnack(`Asked for ${minutes} minutes! Waiting for Mom/Dad 📱`);
    } catch (e) {
      setAskError(errorMessage(e));
    }
  }

  async function markDone(id: string, note = "") {
    if (readOnly) return;
    const choice = await chooseTimeReward(assignments.find((a) => a.id === id)?.expand?.chore);
    if (!choice) return;
    try {
      await completeWithoutPhoto(id, choice, note);
      setSnack("Woohoo! Waiting for Mom/Dad to check!");
      await reload();
    } catch (e) {
      setSnack(errorMessage(e));
    }
  }

  async function markDoneWithPhoto(id: string, note = "") {
    if (readOnly) return;
    try {
      const assignment = assignments.find((a) => a.id === id);
      const chore = assignment?.expand?.chore;
      const proof = assignment?.status === "rejected" ? "photo" : await choosePhotoProof(chore, currencyName, assignment);
      if (!proof) return;
      const choice = await chooseTimeReward(chore);
      if (!choice) return;
      const result = proof === "half"
        ? await completeWithoutPhoto(id, choice, note, true).then(() => "done" as const)
        : await takePhotoAndComplete(id, choice, note);
      if (result === "no-permission") {
        setSnack("Need camera permission for this chore!");
        return;
      }
      if (result === "cancelled") return;
      setSnack(proof === "half" ? "Submitted for up to half credit." : "Woohoo! Waiting for Mom/Dad to check!");
      await reload();
    } catch (e) {
      setSnack(errorMessage(e));
    }
  }

  const activeChores = assignments.filter((a) => a.status === "assigned");
  const waitingChores = assignments.filter((a) => a.status === "completed");
  const redoChores = assignments.filter((a) => a.status === "rejected");

  const accentColor = kidAccent(user.color, theme.colors.primary);

  return (
    <SafeAreaView style={styles.container} edges={readOnly ? [] : ["top"]}>
      <KidScreenHeader name={me.display_name} greeting={`Hi ${user.display_name}! 👋`} onClose={onLogout}>
        <GritButton
          rows={[{ id: user.id, display_name: "You", balance, goods_rate: me.goods_rate }]}
          currency={currencyName}
          goodsRate={householdRate ?? 0}
          screenRate={rate}
        />
        <HeaderMenu userId={user.id} onLogout={onLogout} />
      </KidScreenHeader>
      <OfflineBanner />

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} />}
      >
        <ShoppingListButton simple />
        <SimpleBalanceHero user={me} balance={balance} currency={currencyName} bank={bank}
          accent={accentColor} animated={!calm}
          onAvatarPress={readOnly ? undefined : () => void changeAvatar(user.id, setSnack).then((ok) => { if (ok) void reload(); })} />

        <KudosHistory awards={kudos} currencyName={currencyName} simple />
        <GritTransfers user={me} goodsRate={goodsRate} available={kidBankSummary(balance, [], bankRequests).available} currency={currencyName} onSent={reload} />
        <StreakHistory child={user.id} days={me.streak_count ?? 0} />
        {badgeHousehold && <KidActivity user={user} household={badgeHousehold} currencyName={currencyName} monthOnly revision={history} />}
        {!calm && <BadgeShelf childId={user.id} badges={computeBadges({
          approvedCount: approvedTotal ?? history.length,
          streakDays: me.streak_count ?? 0,
          goalsAchieved: bankGoals.filter((goal) => goal.badge_qualified_at).length,
          balance,
        }, earnedBadges)} streakDays={me.streak_count ?? 0} kudos={kudos} currency={currencyName} household={badgeHousehold} />}
        <MyBank childId={householdRate === null ? undefined : user.id} expiringGrit={expiringGrit} earnedTime={<EarnedTimeBank childId={user.id} kidControl />} balance={balance} currency={currencyName} goodsRate={goodsRate} screenRate={rate} assignments={assignments} goals={bankGoals} requests={bankRequests} grants={bankGrants} simple />
        {!readOnly && <KidTimeAsk key={user.id} childId={user.id} simple />}

        <Surface style={styles.choreCard} elevation={2}>
          <Text style={styles.choreEmoji}>📱</Text>
          <Text style={[styles.choreName, { color: theme.colors.onSurface }]}>Screen time</Text>
          <View style={styles.presetGrid}>
            {SCREEN_PRESETS.map((m) => {
              const cost = screenCost(m, rate);
              return (
                <Button
                  key={m}
                  mode="contained-tonal"
                  disabled={readOnly || cost > balance}
                  style={styles.presetButton}
                  contentStyle={styles.doneButtonContent}
                  labelStyle={styles.doneButtonLabel}
                  onPress={() => void askScreenTime(m)}
                >
                  {m} min
                </Button>
              );
            })}
          </View>
        </Surface>

        {activeChores.length === 0 && waitingChores.length === 0 && redoChores.length === 0 && (
          <Surface style={styles.emptyCard} elevation={1}>
            <Text style={styles.emptyEmoji}>🎉</Text>
            <Text style={[styles.emptyText, { color: theme.colors.onSurface }]}>
              All done! Great job!
            </Text>
          </Surface>
        )}

        {activeChores.map((a) => (
          <Surface key={a.id} style={styles.choreCard} elevation={2}>
            <Text style={styles.choreEmoji}>⭐</Text>
            <Text style={[styles.choreName, { color: theme.colors.onSurface }]}>
              {a.expand?.chore?.name ?? "Chore"}
            </Text>
            {a.expand?.chore ? (
              <ChoreNotes text={a.expand.chore.description} />
            ) : null}
            <OccurrenceLabel assignment={a} />
                <ConversationButton assignmentId={a.id} />
            {!!a.due_at && <Text>Due {householdDateTime(a.due_at)}</Text>}
            {a.expand?.chore ? (
              <Text style={[styles.choreReward, { color: accentColor }]}>
                +{assignmentPayLabel(a, a.expand.chore, user.avatar_emoji || "💰")}
              </Text>
            ) : null}
            {a.timer_minutes ? <ChoreTimer assignment={a} onStarted={reload} onComplete={async (note) => {
              if (a.expand?.chore?.photo_required) await markDoneWithPhoto(a.id, note);
              else await markDone(a.id, note);
            }} /> : <Button
              mode="contained"
              disabled={readOnly}
              style={styles.doneButton}
              contentStyle={styles.doneButtonContent}
              labelStyle={styles.doneButtonLabel}
              icon={a.expand?.chore?.photo_required ? "camera" : "check-circle"}
              onPress={() =>
                a.expand?.chore?.photo_required ? markDoneWithPhoto(a.id) : markDone(a.id)
              }
            >
              {a.expand?.chore?.photo_required && !a.expand.chore.photo_half_credit ? "Take photo! 📷" : "I did it! ✓"}
            </Button>}
            <HelpRequestButton requested={!!a.needs_help} onChange={(requested) => requestHelp(a.id, requested)} />
          </Surface>
        ))}

        {redoChores.map((a) => (
          <Surface
            key={a.id}
            style={[styles.choreCard, { backgroundColor: theme.colors.errorContainer }]}
            elevation={2}
          >
            <Text style={styles.choreEmoji}>😅</Text>
            <Text style={[styles.choreName, { color: theme.colors.onErrorContainer }]}>
              {a.expand?.chore?.name ?? "Chore"}
            </Text>
            <OccurrenceLabel assignment={a} />
                <ConversationButton assignmentId={a.id} />
            {a.rejection_message ? (
              <Text style={[styles.waitingText, { color: theme.colors.onErrorContainer }]}>
                {a.rejection_message}
              </Text>
            ) : null}
            {a.timer_minutes ? <ChoreTimer assignment={a} onStarted={reload} onComplete={async (note) => {
              await markDoneWithPhoto(a.id, note);
            }} /> : <Button
              mode="contained"
              buttonColor={theme.colors.error}
              disabled={readOnly}
              style={styles.doneButton}
              contentStyle={styles.doneButtonContent}
              labelStyle={styles.doneButtonLabel}
              icon="camera"
              onPress={() => markDoneWithPhoto(a.id)}
            >
              Try again! 📷
            </Button>}
          </Surface>
        ))}

        {waitingChores.map((a) => (
          <Surface key={a.id} style={[styles.choreCard, styles.waitingCard]} elevation={1}>
            <Text style={styles.choreEmoji}>⏳</Text>
            <Text style={[styles.choreName, { color: theme.colors.onSurface }]}>
              {a.expand?.chore?.name ?? "Chore"}
            </Text>
            <OccurrenceLabel assignment={a} />
                <ConversationButton assignmentId={a.id} />
            <Text style={[styles.waitingText, { color: theme.colors.onSurfaceVariant }]}>
              Waiting for Mom/Dad…
            </Text>
          </Surface>
        ))}

        {history.length > 0 && <View style={{ gap: 8 }}>
          <Text variant="titleLarge">Past chores</Text>
          {history.slice(0, historyLimit).map((a) => <Surface key={a.id} style={styles.choreCard}>
            <Text style={styles.choreName}>{a.expand?.chore?.name || "Chore"}</Text>
            {!!a.time_offer_bonus_minutes && a.expand?.chore && <Text>{assignmentPayLabel(a, a.expand.chore, currencyName, a.credit_percent)}</Text>}
            <ConversationButton assignmentId={a.id} />
          </Surface>)}
          {history.length > historyLimit && <Button onPress={() => setHistoryLimit(historyLimit + 10)}>Show more past chores</Button>}
        </View>}

        {broadcasts.map((b) => (
          <Surface
            key={b.id}
            style={[styles.choreCard, { backgroundColor: theme.colors.secondaryContainer }]}
            elevation={1}
          >
            <Text style={styles.choreEmoji}>📣</Text>
            <Text style={[styles.broadcastText, { color: theme.colors.onSecondaryContainer }]}>
              {b.message}
            </Text>
            <BroadcastReplies big sent={replies[b.id]} onReply={(c) => void sendReply(b.id, c)} />
          </Surface>
        ))}
      </ScrollView>

      <Snackbar visible={!!snack} onDismiss={() => setSnack("")} duration={5000}>
        {snack}
      </Snackbar>

      <Portal>
        <Dialog visible={!!askError} onDismiss={() => setAskError(null)}>
          <Dialog.Title>Can't ask for that</Dialog.Title>
          <Dialog.Content>
            <Text variant="bodyLarge">{askError}</Text>
          </Dialog.Content>
          <Dialog.Actions>
            <Button onPress={() => setAskError(null)}>OK</Button>
          </Dialog.Actions>
        </Dialog>
      </Portal>

      <Celebration trigger={celebrate} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: 16, gap: 14, alignItems: "center" },

  emptyCard: {
    width: "100%",
    borderRadius: 20,
    padding: 36,
    alignItems: "center",
    gap: 10,
  },
  emptyEmoji: { fontSize: 64 },
  emptyText: { fontSize: 24, fontWeight: "800", textAlign: "center" },

  choreCard: {
    width: "100%",
    borderRadius: 20,
    padding: 24,
    alignItems: "center",
    gap: 10,
  },
  waitingCard: { opacity: 0.6 },
  choreEmoji: { fontSize: 44 },
  choreName: { fontSize: 26, fontWeight: "800", textAlign: "center" },
  choreReward: { fontSize: 20, fontWeight: "700" },
  doneButton: { marginTop: 4, width: "100%", borderRadius: 16 },
  doneButtonContent: { paddingVertical: 14 },
  doneButtonLabel: { fontSize: 20, fontWeight: "800" },
  waitingText: { fontSize: 17, textAlign: "center" },
  presetGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10, width: "100%" },
  presetButton: { flexBasis: "47%", flexGrow: 1, borderRadius: 16 },
  broadcastText: { fontSize: 20, fontWeight: "600", textAlign: "center" },
});
