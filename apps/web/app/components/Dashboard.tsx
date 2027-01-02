"use client";

import { CurrencyAmountInput } from "./CurrencyAmountInput";
import { ActivityHeatmap } from "./ActivityHeatmap";
import { roundGrit } from "@paydirt/shared";
import { useGrantStatusRefresh } from "../lib/useGrantStatusRefresh";


import { createTrackedRefresh, initialRefreshStatus } from "@paydirt/shared";

import { ShoppingList } from "./ShoppingList";
import { StreakHistory } from "./StreakHistory";
import { DeliverNowButton } from "./DeliverNowButton";
import { timerEvidence } from "@paydirt/shared";

import { EarnedTimeBank } from "./EarnedTimeBank";
import { ArchiveButton, useArchives } from "./ArchiveActions";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { localDateKey, householdDateTime, householdDateTimeInput, localDateInstant, householdWallDate } from "@paydirt/shared";
import type {
  TimeGrant,
  PayMode,
  Assignment,
  Chore,
  ChoreProposal,
  ChoreTemplate,
  CurrencyTransaction,
  Household,
  SavingsGoal,
  MonthActivity,
  RecentAssignmentRow,
  SpendRequest,
  User,
} from "@paydirt/shared";
import { kidsAtLimit, knownChoreNames, GOAL_NAME_MAX, GOAL_DETAILS_MAX, parseAssignDraft, serializeAssignDraft, assignState, takeOffQuestion, type AssignState, AVATAR_COLORS, REACTIONS, undoApprovalPrompt, avatarUrl, currencyDisplayName, effectiveGoodsRate, kidAccent, kudosDefaultBucks, KUDOS_REASON_MAX, bankedTimeLabel, errorMessage, limitLabel, limitUnit, payLabel, approveTimePrompt, summarizeMonthActivity, waitingActionCount, payMode, validatePay, MINUTES_STEP, MAX_REWARD_MINUTES, validateBalanceAdjustment, validKudosReward, featureTip, submitAdjustBonus, partialBonusMessage, filterChoresByName } from "@paydirt/shared";
import { dollarBankWarningLevel, dollarBankWarningTitle, adjustmentToGrit, currencyAmountPreview, goalBadgeMinimumWarning, goalBadgeStatus, goalProgressTarget, goalTargetLabel, previewGoalTarget, type AdjustmentUnit, type BonusMode } from "@paydirt/shared";
import { client } from "../lib/client";
import { HouseholdSettings } from "./HouseholdSettings";
import { RecurringDueFields } from "./RecurringDueFields";
import { ResubmissionInfo } from "./ResubmissionInfo";
import { PartialCredit } from "./PartialCredit";
import { ConversationButton, RejectChoreButton } from "./ChoreConversation";
import { PastScreenGrants } from "./PastScreenGrants";
import { useHistoryFeed } from "../lib/useHistoryFeed";
import { KidSettings } from "./KidSettings";
import { leaveSettingsEditor, useAppBarHeight, useStickyTop } from "./SettingsSection";
import { AppearanceControls } from "./AppearanceControls";
import { GritChip } from "./GritChip";
import { OverviewModalButton } from "./OverviewView";
import { LedgerView } from "./LedgerView";
import { InboxView } from "./InboxView";
import { StarterChores } from "./StarterChores";
import { Celebration } from "./Celebration";
import { ParentBadgeSummary } from "./ParentBadgeSummary";
import { TimeAsks } from "./TimeAsks";
import { assignmentPayLabel, type TimeAsk } from "@paydirt/shared";

const ASSIGN_DRAFT_KEY = "paydirt.assignDraft";

type TabKey = "approvals" | "kids" | "chores" | "ledger" | "alerts" | "shopping";
const TABS: { key: TabKey; label: string }[] = [
  { key: "approvals", label: "📥 Approvals" },
  { key: "kids", label: "🧒 Kids" },
  { key: "chores", label: "📋 Chores" },
  { key: "ledger", label: "📒 Ledger" },
  { key: "alerts", label: "🔔 Alerts" },
  { key: "shopping", label: "🛒 Shopping" },
];

type Expanded<T> = T & { expand?: Record<string, User | Chore> };

const TX_LABEL: Record<string, string> = {
  earn: "Chore reward",
  spend: "Spent",
  manual_adjustment: "Adjustment",
  kudos: "Great work",
  transfer: "Transfer",
};


export function buildLedgerCsv(
  txns: CurrencyTransaction[],
  labels: Record<string, string>,
): string {
  const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
  const rows = [
    ["Date", "Type", "Amount", "Reason"],
    ...txns.map((t) => [
      localDateKey(t.created),
      labels[t.type] ?? t.type,
      String(t.amount),
      t.reason ?? "",
    ]),
  ];
  return rows.map((r) => r.map(esc).join(",")).join("\n");
}

export function Dashboard({
  user,
  onLogout,
}: {
  user: User;
  onLogout: () => void;
}) {
  const householdId = user.household;
  const appBarRef = useRef<HTMLElement>(null);
  useAppBarHeight(appBarRef);
  const [household, setHousehold] = useState<Household | null>(null);
  const [kids, setKids] = useState<User[]>([]);
  const [recentAssignments, setRecentAssignments] = useState<RecentAssignmentRow[]>([]);
  const [activeAssignments, setActiveAssignments] = useState<Expanded<Assignment>[]>([]);
  const [assignmentOwners, setAssignmentOwners] = useState<Pick<Assignment, "chore" | "child">[]>([]);
  const [goalsByKid, setGoalsByKid] = useState<Record<string, SavingsGoal[]>>({});
  const [chores, setChores] = useState<Chore[]>([]);
  const [archivedChores, setArchivedChores] = useState<Chore[]>([]);
  const [choreQuery, setChoreQuery] = useState("");
  const visibleChores = filterChoresByName(chores, choreQuery);
  const [approvals, setApprovals] = useState<Expanded<Assignment>[]>([]);
  const [timeAsks, setTimeAsks] = useState<TimeAsk[]>([]);
  const [selectedApprovals, setSelectedApprovals] = useState<Set<string>>(new Set());
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [spend, setSpend] = useState<Expanded<SpendRequest>[]>([]);
  const [screenGrants, setScreenGrants] = useState<Expanded<SpendRequest>[]>([]);
  const [bonusGrants, setBonusGrants] = useState<Expanded<TimeGrant>[]>([]);
  const [proposals, setProposals] = useState<Expanded<ChoreProposal>[]>([]);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const approvedPage = useCallback((after: Assignment | undefined, limit: number) =>
    client.listApprovedHistoryPage(householdId, after, limit), [householdId]);
  const { version: archiveVersion } = useArchives();
  const approvedHistory = useHistoryFeed(approvedPage, historyReloadKey + archiveVersion);
  const recentApproved = approvedHistory.items as Expanded<Assignment>[];
  const [error, setError] = useState("");
  const [refreshStatus, setRefreshStatus] = useState(initialRefreshStatus);
  const [templateFill, setTemplateFill] = useState<ChoreTemplate | null>(null);
  const [proposalFill, setProposalFill] = useState<Expanded<ChoreProposal> | null>(null);
  const [tab, setTabState] = useState<TabKey>("approvals");
  // Tabs are browser history entries so Back/Forward move between them instead of leaving the app.
  const setTab = (next: TabKey) => {
    setTabState(next);
    try {
      const url = new URL(window.location.href);
      url.searchParams.set("tab", next);
      window.history.pushState({ ...window.history.state, tab: next }, "", url);
    } catch {}
  };
  useEffect(() => {
    const saved = new URL(window.location.href).searchParams.get("tab") ?? window.history.state?.tab;
    const initial = TABS.some((x) => x.key === saved) ? saved as TabKey : "approvals";
    setTabState(initial);
    try { window.history.replaceState({ ...window.history.state, tab: initial }, ""); } catch {}
    const onPop = (e: PopStateEvent) => {
      const t = (e.state as { tab?: TabKey } | null)?.tab;
      setTabState(TABS.some((x) => x.key === t) ? (t as TabKey) : "approvals");
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [ledgerKid, setLedgerKid] = useState<string | undefined>();
  const [celebrate, setCelebrate] = useState(0);
  const party = () => setCelebrate((n) => n + 1);
  /** True to proceed; asks first only when an approval grants screen time (irreversible). */
  const confirmApprove = (list: Expanded<Assignment>[]) => {
    const msg = approveTimePrompt(
      list.map((x) => ({
        assignment: x,
        chore: x.expand?.chore as Chore | undefined,
        kidName: (x.expand?.child as User | undefined)?.display_name,
        timeChoice: x.time_choice,
        photoHalfCredit: x.photo_half_credit,
      })),
    );
    return msg === null || window.confirm(msg);
  };

  const currencyName = currencyDisplayName(household);
  const goodsRate = household?.goods_rate ?? 0;
  const kidRate = (kid: User) => effectiveGoodsRate(kid.goods_rate, goodsRate);

  const reload = useMemo(() => createTrackedRefresh(async () => {
    const [hh, k, c, archived, a, s, p, grants, bonus, active, recent, asks, owners] = await Promise.all([
      client.getHousehold(householdId),
      client.listChildren(householdId),
      client.listChores(householdId),
      client.listArchivedChores(householdId),
      client.listPendingApprovals(householdId),
      client.listSpendRequestsNeedingAction(householdId),
      client.listPendingProposals(householdId),
      client.listScreenTimeGrants(householdId, 0),
      client.listBonusGrants(householdId, 0),
      client.listActiveAssignmentsForHousehold(householdId),
      client.listRecentAssignmentsForHousehold(householdId),
      client.listPendingTimeAsks(householdId),
      client.listAssignmentOwnersForHousehold(householdId),
    ]);
    const goals = await Promise.all(k.map((kid) => client.listGoals(kid.id)));
    setHousehold(hh);
    setKids(k);
    setGoalsByKid(Object.fromEntries(k.map((kid, i) => [kid.id, goals[i]])));
    setChores(c);
    setArchivedChores(archived);
    setActiveAssignments(active as Expanded<Assignment>[]);
    setRecentAssignments(recent);
    setAssignmentOwners(owners);
    setApprovals(a as Expanded<Assignment>[]);
    setTimeAsks(asks);
    const approvable = new Set(a.map(({ id }) => id));
    setSelectedApprovals((selected) => new Set([...selected].filter((id) => approvable.has(id))));
    setSpend(s as Expanded<SpendRequest>[]);
    setScreenGrants(grants as Expanded<SpendRequest>[]);
    setBonusGrants(bonus as Expanded<TimeGrant>[]);
    setProposals(p as Expanded<ChoreProposal>[]);
    setHistoryReloadKey((key) => key + 1);
  }, setRefreshStatus), [householdId]);

  useGrantStatusRefresh(screenGrants.filter((grant) => grant.grant_status === "queued").length + bonusGrants.filter((grant) => grant.grant_status === "queued").length, reload);

  useEffect(() => {
    void reload();
    const reconnect = () => { void reload(); };
    window.addEventListener("online", reconnect);
    let unsub: (() => void) | undefined;
    let disposed = false;
    client
      .subscribeToDashboardUpdates(householdId, () => void reload())
      .then((fn) => {
        if (disposed) fn();
        else unsub = fn;
      })
      .catch(() => {});
    return () => {
      disposed = true;
      window.removeEventListener("online", reconnect);
      unsub?.();
    };
  }, [reload, householdId]);

  const act = async (fn: () => Promise<unknown>) => {
    setError("");
    try {
      await fn();
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  // Holding a recurring chore keeps its Assign box ticked between occurrences.
  // Open rows lock the box (and drive activeByKid / overview).
  const standingByChore: Record<string, Set<string>> = {};
  for (const o of assignmentOwners) {
    (standingByChore[o.chore] ??= new Set()).add(o.child);
  }
  const openByChore: Record<string, Set<string>> = {};
  const activeByKid: Record<string, Expanded<Assignment>[]> = {};
  for (const a of activeAssignments) {
    (openByChore[a.chore] ??= new Set()).add(a.child);
    (activeByKid[a.child] ??= []).push(a);
  }

  const waitingCount = waitingActionCount({ approvals, spend, proposals, screenGrants, bonusGrants, timeAsks });

  return (
    <div className="app-shell">
      {/* ── App Bar ── */}
      <header className="app-bar" ref={appBarRef}>
        <div className="app-bar-inner">
          {/* Plain <a>, not next/link: a full reload is the point. */}
          <a className="app-bar-title" href="/" aria-label="PayDirt home">
            <img className="app-bar-logo" src="/bag.svg" alt="" />
            <span className="app-bar-brand">
              <span>
                Pay<span className="brand-dirt">Dirt</span>
              </span>
              <span className="app-bar-tagline">Do. The. Thing.</span>
            </span>
          </a>
          <div className="inline app-bar-actions">
            {kids.length > 0 && <GritChip household={household} kids={kids} />}
            <AppearanceControls />
            <OverviewModalButton household={household} kids={kids} chores={chores} activeAssignments={activeAssignments} />
            {household && (
              <HouseholdSettings household={household} onSaved={reload} />
            )}
            <button className="outlined sm" onClick={onLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main>
        {error && <p className="error" style={{ marginBottom: 12 }}>⚠️ {error}</p>}

        {refreshStatus.failed && <div className="card row">
          <p role="status">{refreshStatus.lastSuccess
            ? `Dashboard refresh failed. Showing data from ${householdDateTime(refreshStatus.lastSuccess)}.`
            : "Dashboard data could not load. No successful refresh yet."}</p>
          <button className="outlined sm" disabled={refreshStatus.refreshing} onClick={() => void reload()}>Retry refresh</button>
        </div>}

        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              className={`tab${tab === t.key ? " tab-active" : ""}`}
              onClick={() => { if (leaveSettingsEditor()) setTab(t.key); }}
            >
              {t.label}
              {t.key === "approvals" && waitingCount > 0 && (
                <span className="tab-badge" aria-label={`${waitingCount} waiting`}>{waitingCount}</span>
              )}
            </button>
          ))}
        </div>

        {tab === "shopping" && <ShoppingList />}

        {tab === "kids" && (<>
        {/* ── Kids ── */}
        <h2>Kids</h2>
        {kids.length === 0 && (
          <p className="muted">No kids in this household yet.</p>
        )}
        {kids.map((kid) => {
          const warning = dollarBankWarningLevel(kid.balance, kidRate(kid));
          return <div
            className="card"
            key={kid.id}
            data-testid={`kid-card-${kid.id}`}
            style={{ borderLeft: `4px solid ${kidAccent(kid.color, "#2f7d4f")}` }}
          >
            <div className="row">
              <div className="inline" style={{ gap: 12 }}>
                <AvatarPicker kid={kid} onSaved={reload} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: 15 }}>
                    {kid.display_name}
                    {(kid.streak_count ?? 0) >= 2 && (
                      <span className="chip chip-primary" style={{ marginLeft: 8, fontSize: 11 }}>
                        🔥 {kid.streak_count}-day streak
                      </span>
                    )}
                  </div>
                  <ParentBadgeSummary kid={kid} goals={goalsByKid[kid.id] ?? []} />
                </div>
              </div>
              <div className="kid-summary-balance">
                <div style={{ textAlign: "right" }}>
                  <div className="balance kid-balance" style={{ fontSize: 18 }}>
                    {roundGrit(kid.balance)}
                    <span style={{ fontWeight: 400, fontSize: 13, marginLeft: 4 }}>
                      {currencyName}
                    </span>
                  </div>
                  {kidRate(kid) > 0 && (
                    <div className="muted" style={{ fontSize: 12 }}>
                      ${(kid.balance / kidRate(kid)).toFixed(2)}
                    </div>
                  )}
                </div>
                <details className="balance-action-help">
                  <summary aria-label="About balance adjustments and Kudos" title="About balance adjustments and Kudos">ⓘ</summary>
                  <p>{featureTip("balance_actions")}</p>
                </details>
              </div>
            </div>
            {warning !== 0 && <strong style={warning === 100 ? { color: "var(--danger)" } : undefined}>
              {dollarBankWarningTitle(warning)}
            </strong>}
            <div className="kid-balance-actions">
              <AdjustControl canGiveTime={!household?.direct_time_bonus_excluded?.includes(client.currentUser?.id ?? "")} kid={kid} goodsRate={kidRate(kid)} currencyName={currencyName} onAdjusted={reload} />
              <KudosControl
                kid={kid}
                household={household}
                currencyName={currencyName}
                onGiven={reload}
              />
            </div>
            <div className="kid-account-details">
              <StreakHistory child={kid.id} />
              <EarnedTimeBank childId={kid.id} />
            </div>
            <div className="inline kid-toolbar">
              <GoalControl kid={kid} goodsRate={kidRate(kid)} currencyName={currencyName} onChanged={reload} />
            </div>
            <KidChores assignments={activeByKid[kid.id] ?? []} currencyName={currencyName} />
            <GoalList kid={kid} goodsRate={kidRate(kid)} currencyName={currencyName} goals={goalsByKid[kid.id] ?? []} onChanged={reload} />
            <KidEarnings
              kid={kid}
              currencyName={currencyName}
              onMore={() => {
                if (!leaveSettingsEditor()) return;
                setLedgerKid(kid.id);
                setTab("ledger");
              }}
            />
            <div className="inline kid-toolbar">
              <KidSettings kid={kid} household={household} colors={AVATAR_COLORS} onSaved={reload} />
              <LedgerToggle kidId={kid.id} kidName={kid.display_name} currencyName={currencyName} />
            </div>
          </div>;
        })}

        {kids.length > 0 && (
          <BroadcastControl householdId={householdId} senderId={user.id} />
        )}
        <CoParentsPanel householdId={householdId} selfId={user.id} />
        </>)}

        {tab === "approvals" && (<>
        <TimeAsks asks={timeAsks} kids={kids} nudgesEnabled={household?.time_offer_nudges_enabled} onChanged={reload} />
        {/* ── Pending approvals — priority section ── */}
        <div className="section-priority">
          <div className="row" style={{ flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ margin: "28px 0 12px" }}>
              ✅ Pending approvals ({approvals.length})
            </h2>
            {approvals.length > 1 && (
              <div className="inline">
                {selectedApprovals.size > 0 && (
                  <button
                    className="primary sm"
                    onClick={() => {
                      if (!confirmApprove(approvals.filter((a) => selectedApprovals.has(a.id)))) return;
                      act(() =>
                        Promise.all(
                          [...selectedApprovals].map((id) => client.approveAssignment(id))
                        ).then(party)
                      );
                    }}
                  >
                    Approve selected ({selectedApprovals.size})
                  </button>
                )}
                <button
                  className="primary sm"
                  onClick={() => {
                    if (!confirmApprove(approvals)) return;
                    act(() =>
                      Promise.all(approvals.map((a) => client.approveAssignment(a.id))).then(party)
                    );
                  }}
                >
                  Approve all
                </button>
                <label className="inline" style={{ fontSize: 13, gap: 6, cursor: "pointer" }}>
                  <input
                    type="checkbox"
                    checked={selectedApprovals.size === approvals.length}
                    onChange={(e) =>
                      setSelectedApprovals(
                        e.target.checked ? new Set(approvals.map((a) => a.id)) : new Set()
                      )
                    }
                  />
                  Select all
                </label>
              </div>
            )}
          </div>
          {approvals.length === 0 && (
            <p className="muted" style={{ paddingBottom: 8 }}>Nothing waiting. 🎉</p>
          )}
          {approvals.map((a) => (
            <div className="card row" key={a.id} style={{ alignItems: "flex-start" }}>
              <div className="inline" style={{ gap: 10, alignItems: "flex-start", flex: 1 }}>
                {approvals.length > 1 && (
                  <input
                    type="checkbox"
                    style={{ marginTop: 2 }}
                    checked={selectedApprovals.has(a.id)}
                    onChange={(e) => {
                      const next = new Set(selectedApprovals);
                      if (e.target.checked) { next.add(a.id); } else { next.delete(a.id); }
                      setSelectedApprovals(next);
                    }}
                  />
                )}
                <div>
                  <div style={{ fontWeight: 600 }}>
                    {(a.expand?.chore as Chore | undefined)?.name ?? "Chore"}
                  </div>
                  {(a.expand?.chore as Chore | undefined)?.description && (
                    <details><summary>Instructions</summary><p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{(a.expand?.chore as Chore).description}</p></details>
                  )}
                  {a.expand?.chore && (!!a.time_offer_bonus_minutes || payMode(a.expand.chore as Chore) !== "bucks") && <div className="muted">{a.time_choice === "use" && !a.time_offer_bonus_minutes ? "Use now in 15-minute blocks; remainder saved" : "Bank earned minutes"}</div>}
                  {a.due_at && <div className="muted">Due {householdDateTime(a.due_at)}</div>}
                  {!!a.timer_minutes && !!a.submission_note && <p>Kid explanation: {a.submission_note}</p>}
                  {!!a.timer_minutes && <div className="muted">⏱ {a.timer_minutes} min · {timerEvidence(a)}</div>}
                  <div className="muted">
                    {(a.expand?.child as User | undefined)?.display_name ?? "child"}
                    {a.expand?.chore && (
                      <> · <span className="balance" style={{ fontSize: 13 }}>{assignmentPayLabel(a, a.expand.chore as Chore, currencyName)}</span></>
                    )}
                  </div>
                  {a.needs_help && (
                    <div className="muted" style={{ fontSize: 12, marginTop: 2, color: "#c0392b" }}>
                      🆘 Kid asked for help
                    </div>
                  )}
                  {a.photo_half_credit && <p className="muted">No photo · Up to 50% credit</p>}
                  {(a.rejection_message || a.kid_response) && <ResubmissionInfo previousFeedback={a.rejection_message} childReply={a.kid_response} />}
                  {a.photo && (
                    <button
                      type="button"
                      onClick={() => setPhotoPreview(client.getPhotoUrl(a))}
                      style={{ marginTop: 6, padding: 0, border: "none", background: "none", cursor: "zoom-in", display: "block" }}
                      title="Click to enlarge"
                    >
                      <img
                        src={client.getPhotoUrl(a)}
                        alt="Photo proof"
                        style={{ maxWidth: 160, maxHeight: 160, borderRadius: 8, display: "block", objectFit: "cover" }}
                      />
                    </button>
                  )}
                </div>
              </div>
              <div className="approval-card-actions">
                <button
                  className="primary sm"
                  onClick={() => {
                    if (!confirmApprove([a])) return;
                    act(() => client.approveAssignment(a.id, a.photo_half_credit ? 50 : 100).then(party));
                  }}
                >
                  {a.photo_half_credit ? "Approve 50%" : "Approve"}
                </button>
                {a.expand?.chore && <PartialCredit assignment={a} chore={a.expand.chore as Chore} currency={currencyName} maxPercent={a.photo_half_credit ? 50 : 99} onApprove={(percent, photos) => act(() => client.approveAssignment(a.id, percent, undefined, photos))} />}
                <ConversationButton assignmentId={a.id} />

                <RejectChoreButton assignmentId={a.id} />
              </div>
            </div>
          ))}
        </div>

        {/* ── Spend requests ── */}
        <h2>💸 Spend requests ({spend.length})</h2>
        {spend.length === 0 && <p className="muted">Nothing waiting.</p>}
        {spend.map((s) => {
          const spendKid = kids.find((k) => k.id === s.child);
          const spendRate = kidRate(spendKid ?? {} as User);
          return (
          <div className="card row" key={s.id} style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontWeight: 600 }}>
                {(s.expand?.child as User | undefined)?.display_name ?? "child"}
                <span style={{ fontWeight: 400 }}> — {s.description}</span>
              </div>
              <div className="muted">
                <span className="balance" style={{ fontSize: 13 }}>{s.amount}</span>
                {" "}{currencyName}
                {spendRate > 0 && ` (≈ $${(s.amount / spendRate).toFixed(2)})`}
              </div>
            </div>
            <div className="inline" style={{ flexShrink: 0 }}>
              {s.status === "approved" ? <button className="primary sm" onClick={() => act(() => client.confirmSpendFulfillment(s.id))}>Mark delivered</button> : <>
              <button
                className="primary sm"
                onClick={() => act(() => client.approveSpendRequest(s.id, user.id))}
              >
                Approve
              </button>
              <button
                className="danger sm"
                onClick={() => {
                  const reason = window.prompt("Reason (optional):") ?? "";
                  void act(() => client.denySpendRequest(s.id, user.id, reason));
                }}
              >
                Deny
              </button>
              </>}
            </div>
          </div>
          );
        })}

        {/* ── Chore proposals ── */}
        {proposals.length > 0 && (
          <>
            <h2>💡 Chore ideas from the kids ({proposals.length})</h2>
            {proposals.map((p) => (
              <ProposalRow
                key={p.id}
                proposal={p}
                parentId={user.id}
                currencyName={currencyName}
                onActed={reload}
                onApproveToForm={(p2) => {
                  setTemplateFill(null);
                  setProposalFill(p2);
                  setTab("chores");
                }}
              />
            ))}
          </>
        )}

        {<>
          <h2>Pending screen-time grants</h2>
          {screenGrants.length === 0 && bonusGrants.length === 0 && <p className="muted">Nothing waiting.</p>}
          {bonusGrants.map((g) => (
            <div className="card row" key={g.id}>
              <div>
                <div style={{ fontWeight: 600 }}>
                  {(g.expand?.child as User | undefined)?.display_name ?? "child"} — {g.description}
                </div>
                <div>{bankedTimeLabel(g)}</div>
                {g.grant_error && <div role="status" className="muted">{g.grant_error}</div>}
              </div>
              {g.grant_status === "queued" && <DeliverNowButton id={g.id} collection="time_grants" overridden={g.grant_window_override} onQueued={reload} />}
              {g.grant_status === "manual" && <button className="sm" onClick={() => {
                if (window.confirm("Check Family Link first. Confirm this bonus time has been granted manually?")) {
                  void act(() => client.confirmBonusGrant(g.id));
                }
              }}>Mark granted manually</button>}
            </div>
          ))}
          {screenGrants.map((s) => (
            <div className="card row" key={s.id}>
              <div>
                <div style={{ fontWeight: 600 }}>
                  {(s.expand?.child as User | undefined)?.display_name ?? "child"} — {s.description}
                </div>
                <div>{bankedTimeLabel(s)}</div>
                {s.grant_error && <div role="status" className="muted">{s.grant_error}</div>}
              </div>
              {s.grant_status === "queued" && <DeliverNowButton id={s.id} collection="spend_requests" overridden={s.grant_window_override} onQueued={reload} />}
              {s.grant_status === "manual" && <button className="sm" onClick={() => {
                if (window.confirm("Check Family Link first. Confirm this purchased time has been granted manually?")) {
                  void act(() => client.confirmManualGrant(s.id));
                }
              }}>Mark granted manually</button>}
            </div>
          ))}
        </>}

        <PastScreenGrants householdId={householdId} reloadKey={historyReloadKey} />

        {/* ── Recently approved ── */}
        <h2>🏆 Recently approved ({recentApproved.length})</h2>
        {recentApproved.length === 0 && <p className="muted">No approved chores yet.</p>}
        {recentApproved.map((a) => {
          const chore = a.expand?.chore as Chore | undefined;
          const kid = a.expand?.child as User | undefined;
          return (
            <div className="card row" key={a.id} style={{ display: "block" }}>
              <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
                <div style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                  <div style={{ fontWeight: 600 }}>{chore?.name ?? "Chore"}</div>
                  <div className="muted">
                    {kid?.display_name ?? "child"} ·{" "}
                    <span className="balance" style={{ fontSize: 13 }}>
                      +{chore ? assignmentPayLabel(a, chore, currencyName, a.credit_percent) : "?"}
                      {a.credit_percent && a.credit_percent < 100 ? ` (${a.credit_percent}% credit)` : ""}
                    </span>
                  </div>
                  <div className="muted">{householdDateTime(a.approved_at || a.updated)}</div>
                  {a.approval_comment && <p style={{ marginBottom: 0 }}>Feedback: {a.approval_comment}</p>}
                </div>
                <div style={{ display: "flex", flexShrink: 0, gap: 6 }}>
                  {a.reaction ? (
                    <span style={{ fontSize: 22 }}>{a.reaction}</span>
                  ) : (
                    REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        className="reaction-btn"
                        title="Send a reaction"
                        onClick={() => act(() => client.reactToAssignment(a.id, emoji))}
                      >
                        {emoji}
                      </button>
                    ))
                  )}
                </div>
              </div>
              <div className="inline" style={{ marginTop: 10 }}>
                <ConversationButton assignmentId={a.id} />
                <ArchiveButton kind="assignment" id={a.id} label={chore?.name ?? "chore"} />
                {!a.time_offer_bonus_minutes && (!chore || payMode(chore) === "bucks") && <button
                  className="danger sm"
                  onClick={() => {
                    const prompt = undoApprovalPrompt(chore?.name, chore?.reward, kid?.display_name, currencyName);
                    if (!window.confirm(prompt)) return;
                    void act(() => client.undoApproval(a.id));
                  }}
                >
                  Undo approval
                </button>}
              </div>
            </div>
          );
        })}
        {approvedHistory.error && <p className="error" role="alert">{approvedHistory.error}</p>}
        {approvedHistory.error && <button disabled={approvedHistory.busy} onClick={() => void approvedHistory.reload()}>Retry history</button>}
        {approvedHistory.hasMore && <button disabled={approvedHistory.busy} onClick={() => void approvedHistory.loadMore()}>
          {approvedHistory.busy ? "Loading…" : "Show more"}
        </button>}
        </>)}

        {tab === "chores" && (<>
        {/* ── Activity report ── */}
        <ActivityReport kids={kids} currencyName={currencyName} />

        {/* ── Chores ── */}
        <h2>📋 Chores</h2>
        <div className="assign-key muted">
          <span><span className="ico-ok">✓</span> Already assigned</span>
          <span><span className="ico-warn">⚠</span> At repeat limit (can still override)</span>
        </div>
        <ChoreTemplatesPanel
          householdId={householdId}
          onUse={(t) => setTemplateFill(t)}
        />
        <StarterChores
          householdId={householdId}
          parentId={user.id}
          existingNames={knownChoreNames(chores)}
          onAdded={reload}
        />
        <CreateChore
          goodsRate={goodsRate}
          currencyName={currencyName}
          household={householdId}
          parentId={user.id}
          onCreated={reload}
          template={templateFill}
          onTemplateClear={() => setTemplateFill(null)}
          proposal={proposalFill}
          onProposalClear={() => setProposalFill(null)}
        />
        {chores.length > 0 && (
          <input
            type="search"
            className="chore-filter"
            placeholder="Filter chores"
            aria-label="Filter chores"
            value={choreQuery}
            onChange={(e) => setChoreQuery(e.target.value)}
          />
        )}
        {visibleChores.length > 0 && <div className="chore-grid-header" aria-hidden="true">
          <span>Chore</span><span>Reward / schedule</span><span>Assign to kids</span><span />
        </div>}
        {visibleChores.map((c) => (
          <ChoreRow
            key={c.id}
            chore={c}
            goodsRate={goodsRate}
            kids={kids}
            assignedKidIds={standingByChore[c.id]}
            openKidIds={openByChore[c.id]}
            atLimit={kidsAtLimit(c, recentAssignments)}
            currencyName={currencyName}
            onChanged={reload}
          />
        ))}
        {chores.length > 0 && visibleChores.length === 0 && (
          <p className="muted">No chores match “{choreQuery.trim()}”.</p>
        )}
        <ArchivedChores chores={archivedChores} onRestored={reload} />
        </>)}

        {tab === "ledger" && (
          <>
            <LedgerView household={household} initialKidId={ledgerKid} />
          </>
        )}
        {tab === "alerts" && <InboxView userId={user.id} onOpenTimeAsks={() => setTab("approvals")} />}
      </main>

<Celebration trigger={celebrate} />
      {photoPreview && (
        <div
          onClick={() => setPhotoPreview(null)}
          style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.7)",
            display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, cursor: "zoom-out",
          }}
        >
          <img
            src={photoPreview}
            alt="Photo proof (full size)"
            style={{ maxWidth: "90vw", maxHeight: "90vh", borderRadius: 12 }}
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

    </div>
  );
}

function ArchivedChores({ chores, onRestored }: { chores: Chore[]; onRestored: () => void }) {
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  if (!chores.length) return null;

  async function restore(chore: Chore) {
    setBusyId(chore.id);
    setError("");
    try {
      await client.updateChore(chore.id, { active: true });
      onRestored();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusyId("");
    }
  }

  return <details className="archived-chores">
    <summary>Archived chores ({chores.length})</summary>
    <section aria-label="Archived chores">
      {error && <p className="error" role="alert">{error}</p>}
      {chores.map((chore) => <div className="card row" key={chore.id}>
        <span>{chore.name}</span>
        <button className="sm" aria-label={`Restore ${chore.name}`} disabled={!!busyId}
          onClick={() => void restore(chore)}>{busyId === chore.id ? "Restoring…" : "Restore"}</button>
      </div>)}
    </section>
  </details>;
}

/* ─── Sub-components ─────────────────────────────────────────────────────── */

function ProposalRow({
  proposal,
  parentId,
  currencyName,
  onActed,
  onApproveToForm,
}: {
  proposal: Expanded<ChoreProposal>;
  parentId: string;
  currencyName: string;
  onActed: () => void;
  onApproveToForm: (proposal: Expanded<ChoreProposal>) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const kid = proposal.expand?.child as User | undefined;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try {
      await fn();
      onActed();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card row" style={{ flexWrap: "wrap", gap: 10 }}>
      <div style={{ flex: 1, minWidth: 160 }}>
        <div style={{ fontWeight: 600 }}>
          💡 {proposal.name}
          {proposal.description && (
            <span className="muted" style={{ fontWeight: 400 }}> — {proposal.description}</span>
          )}
        </div>
        <div className="muted">
          {kid?.display_name ?? "kid"} asks{" "}
          <span className="balance" style={{ fontSize: 13 }}>{proposal.reward_requested}</span>
          {" "}{currencyName}
        </div>
        {error && <p className="error" style={{ marginTop: 4 }}>{error}</p>}
      </div>
      <div className="inline" style={{ flexShrink: 0 }}>
        <button
          className="primary sm"
          disabled={busy}
          onClick={() => onApproveToForm(proposal)}
        >
          Approve
        </button>
        <button
          className="danger sm"
          disabled={busy}
          onClick={() => {
            const reason = window.prompt("Reason (optional):") ?? "";
            void run(() => client.declineProposal(proposal.id, parentId, reason));
          }}
        >
          Decline
        </button>
      </div>
    </div>
  );
}

function BroadcastControl({ householdId, senderId }: { householdId: string; senderId: string }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  async function send() {
    if (!message.trim()) return;
    setBusy(true);
    setStatus("");
    try {
      await client.sendBroadcast(householdId, senderId, message.trim());
      setMessage("");
      setStatus("Sent to all kids 📣");
    } catch (e) {
      setStatus(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ marginTop: 4 }}>
      <div className="inline">
        <input
          placeholder="📣 Message all kids (e.g. Dinner in 10 minutes!)"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
          style={{ flex: 1 }}
        />
        <button
          className="primary sm"
          onClick={send}
          disabled={busy || !message.trim()}
        >
          Send
        </button>
      </div>
      {status && (
        <p className="muted" style={{ margin: "8px 0 0" }}>{status}</p>
      )}
    </div>
  );
}

function LedgerToggle({ kidId, kidName, currencyName }: { kidId: string; kidName: string; currencyName: string }) {
  const [open, setOpen] = useState(false);
  const [txns, setTxns] = useState<CurrencyTransaction[]>([]);
  const [loading, setLoading] = useState(false);

  async function toggle() {
    if (open) { setOpen(false); return; }
    setLoading(true);
    try {
      const list = await client.listTransactions(kidId);
      setTxns(list);
      setOpen(true);
    } finally {
      setLoading(false);
    }
  }

  function exportCsv() {
    const csv = buildLedgerCsv(txns, TX_LABEL);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${kidName.replace(/\s+/g, "_")}_ledger.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <button className="sm" onClick={toggle} disabled={loading}>
        {loading ? "…" : open ? "Hide history" : "History"}
      </button>
      {open && (
        <div className="panel-full">
          {txns.length > 0 && (
            <button className="sm" style={{ marginBottom: 8 }} onClick={exportCsv}>
              Export CSV
            </button>
          )}
          {txns.length === 0 && <p className="muted">No transactions yet.</p>}
          {txns.map((t) => (
            <div key={t.id} className="ledger-row">
              <span className="muted">{householdDateTime(t.created)}</span>
              <span>{TX_LABEL[t.type] ?? t.type}</span>
              <span className={t.amount >= 0 ? "amount-positive" : "amount-negative"}>
                {t.amount >= 0 ? "+" : ""}{t.amount}
              </span>
              <span className="muted" style={{ fontSize: 12 }}>
                {t.reason ?? ""}
                {!!t.capped_amount && ` · ${t.capped_amount} ${currencyName} not banked due to the $100 limit`}
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function GoalList({
  kid,
  goals,
  goodsRate,
  currencyName,
  onChanged,
}: {
  kid: User;
  goals: SavingsGoal[];
  goodsRate: number;
  currencyName: string;
  onChanged: () => void;
}) {
  const [section, setSection] = useState(false);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  if (goals.length === 0) return null;

  async function remove(g: SavingsGoal) {
    if (!window.confirm(`Delete the "${g.name}" goal? Their balance isn't affected.`)) return;
    setError("");
    try {
      await client.deleteGoal(g.id);
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    }
  }

  function toggle(id: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="goal-list">
      <button
        type="button"
        className="goal-section-toggle"
        aria-expanded={section}
        onClick={() => setSection((v) => !v)}
      >
        <span className="twisty" aria-hidden="true">{section ? "▾" : "▸"}</span>
        🎯 Goals ({goals.length})
      </button>
      {section && goals.map((g) => {
        const open = expanded.has(g.id);
        const target = goalProgressTarget(g, goodsRate);
        const pct = g.achieved ? 100 : Math.max(0, Math.min(100, Math.round((kid.balance / target) * 100)));
        if (editing === g.id) return (
          <GoalControl key={g.id} goal={g} kid={kid} goodsRate={goodsRate} currencyName={currencyName}
            onChanged={onChanged} onCancel={() => setEditing(null)} />
        );
        return (
          <div className="goal-row goal-row-click" key={g.id} onClick={() => toggle(g.id)}>
            <button
              type="button"
              className={`goal-name${open ? " goal-name-open" : ""}`}
              aria-expanded={open}
              title={open ? "Click to collapse" : g.name}
              onClick={(e) => { e.stopPropagation(); toggle(g.id); }}
            >
              <span className="twisty" aria-hidden="true">{open ? "▾" : "▸"}</span>
              {g.name}
            </button>
            <span className="goal-progress muted">
              {g.achieved ? "Done · " : `${roundGrit(kid.balance)} / `}{goalTargetLabel(target, g.target_dollars, currencyName, goodsRate)}
            </span>
            <button
              className="sm"
              aria-label={`Delete goal ${g.name}`}
              title="Delete goal"
              onClick={(e) => { e.stopPropagation(); void remove(g); }}
            >
              ✕
            </button>
            <small className="muted">{goalBadgeStatus(g, currencyName)}</small>
            <div className="goal-bar" aria-hidden="true">
              <div style={{ width: `${pct}%` }} />
            </div>
            {open && (
              <div className="goal-details">
                <p className="muted">{g.details || "No details."}</p>
                <button className="sm" onClick={(e) => { e.stopPropagation(); setEditing(g.id); }}>Edit goal</button>
              </div>
            )}
          </div>
        );
      })}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function GoalControl({ kid, goodsRate, currencyName, onChanged, goal, onCancel }: {
  kid: User; goodsRate: number; currencyName: string; onChanged: () => void;
  goal?: SavingsGoal; onCancel?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(goal?.name ?? "");
  const [target, setTarget] = useState("");
  const [unit, setUnit] = useState<AdjustmentUnit>("grit");
  const [changeTarget, setChangeTarget] = useState(!goal);
  const [details, setDetails] = useState(goal?.details ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const preview = previewGoalTarget(Number(target), unit, goodsRate);
  const valid = !!name.trim() && (!changeTarget || !!preview);

  function close() {
    setError("");
    setOpen(false);
    onCancel?.();
  }

  async function save() {
    if (!valid || busy) return;
    setBusy(true);
    setError("");
    try {
      if (goal) await client.updateGoal(goal.id, name.trim(), details, changeTarget ? preview ?? undefined : undefined);
      else if (preview) await client.createGoal(kid.id, name.trim(), preview, 0, details);
      close();
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!goal && !open) return (
    <button className="sm" onClick={() => { setName(""); setTarget(""); setDetails(""); setUnit("grit"); setOpen(true); }}>
      Set a goal
    </button>
  );

  return (
    <div className="stack panel-full">
      {goal && <EditHeader title={`Editing ${goal.name}`} busy={busy} saveDisabled={!valid} error={error} onSave={save} onCancel={close} />}
      <div className="inline">
        <input
          placeholder="What are they saving for?"
          aria-label="Goal name"
          maxLength={GOAL_NAME_MAX}
          value={name}
          onChange={(e) => setName(e.target.value)}
          style={{ flex: 1 }}
        />
        {changeTarget && <>
          <input
            type="number"
            min={unit === "dollars" ? 0.01 : 1}
            step={unit === "dollars" ? 0.01 : 1}
            value={target}
            onChange={(e) => setTarget(e.target.value)}
            style={{ width: 110 }}
            placeholder={unit === "dollars" ? "Target ($)" : "Target"}
            aria-label={unit === "dollars" ? "Goal target ($)" : `Goal target (${currencyName})`}
          />
          <button className="sm" disabled={unit === "grit" && !(goodsRate > 0)}
            aria-label={unit === "grit" ? "Enter target in dollars" : `Enter target in ${currencyName}`}
            onClick={() => { setTarget(""); setUnit(unit === "grit" ? "dollars" : "grit"); }}>
            {unit === "grit" ? "$" : currencyName}
          </button>
        </>}
        {!goal && <>
          <button className="primary sm" onClick={save} disabled={busy || !valid}>Add goal</button>
          <button className="sm" onClick={close} disabled={busy}>Cancel</button>
        </>}
      </div>
      {goal && <label>
        <input type="checkbox" checked={changeTarget} onChange={(e) => setChangeTarget(e.target.checked)} /> Change target
        {" · "}{goalTargetLabel(goalProgressTarget(goal, goodsRate), goal.target_dollars, currencyName, goodsRate)}
      </label>}
      {changeTarget && preview && <p role="status">{goalTargetLabel(preview.target, preview.target_dollars, currencyName, goodsRate)}
        {goalBadgeMinimumWarning(preview.target, currencyName) && <> · {goalBadgeMinimumWarning(preview.target, currencyName)}</>}
      </p>}
      <textarea
        placeholder="Details (optional)"
        maxLength={GOAL_DETAILS_MAX}
        rows={2}
        value={details}
        onChange={(e) => setDetails(e.target.value)}
      />
      {!goal && error && <p className="error">{error}</p>}
    </div>
  );
}

function CoParentsPanel({ householdId, selfId }: { householdId: string; selfId: string }) {
  const [parents, setParents] = useState<User[]>([]);
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  const load = useCallback(async () => {
    try {
      setParents(await client.listParents(householdId));
    } catch (e) {
      setStatus(errorMessage(e));
    }
  }, [householdId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    if (!email.trim() || !name.trim() || !pass) return;
    setBusy(true);
    setStatus("");
    try {
      await client.createCoParent(email.trim(), name.trim(), pass);
      setEmail("");
      setName("");
      setPass("");
      setOpen(false);
      setStatus("Co-parent added ✅");
      await load();
    } catch (e) {
      setStatus(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const others = parents.filter((p) => p.id !== selfId);
  return (
    <div className="card" style={{ marginTop: 4 }}>
      <div style={{ fontWeight: 700, marginBottom: 6 }}>Co-parents</div>
      {others.length === 0 ? (
        <p className="muted" style={{ margin: "0 0 8px" }}>
          No co-parents yet. Add one so another parent can log in.
        </p>
      ) : (
        others.map((p) => (
          <div key={p.id} style={{ marginBottom: 4 }}>
            {p.display_name}
            {p.email ? ` — ${p.email}` : ""}
          </div>
        ))
      )}
      {!open ? (
        <button className="sm" onClick={() => setOpen(true)}>
          Add co-parent
        </button>
      ) : (
        <div className="inline">
          <input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <input placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input
            type="password"
            placeholder="Password"
            autoComplete="new-password"
            value={pass}
            onChange={(e) => setPass(e.target.value)}
          />
          <button className="primary sm" onClick={add} disabled={busy || !email.trim() || !name.trim() || !pass}>
            Add
          </button>
          <button className="sm" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      )}
      {status && <p className="muted" style={{ margin: "8px 0 0" }}>{status}</p>}
    </div>
  );
}

function AdjustControl({ canGiveTime, kid, goodsRate, currencyName, onAdjusted }: { canGiveTime: boolean; kid: User; goodsRate: number; currencyName: string; onAdjusted: () => void }) {
  const [open, setOpen] = useState(false);
  const [selectedMode, setMode] = useState<BonusMode>("grit");
  const mode = canGiveTime ? selectedMode : "grit";
  const [removing, setRemoving] = useState(false);
  const [requestKey, setRequestKey] = useState("");
  const [amount, setAmount] = useState(0);
  const [amountUnit, setAmountUnit] = useState<AdjustmentUnit>("grit");
  const [minutes, setMinutes] = useState(0);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Partial success: the time half already landed; a retry must only send grit.
  const [timeApplied, setTimeApplied] = useState(false);

  const grit = (removing ? -1 : 1) * adjustmentToGrit(amount, amountUnit, goodsRate);
  const preview = currencyAmountPreview(Math.abs(grit), amountUnit, goodsRate, currencyName);
  const invalid = validateBalanceAdjustment({ mode, grit, minutes, reason }, removing) !== null;

  function resetForm() {
    setMode("grit");
    setRemoving(false);
    setAmount(0);
    setAmountUnit("grit");
    setMinutes(0);
    setReason("");
    setError("");
    setTimeApplied(false);
    setRequestKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
  }

  async function submit() {
    if (invalid) return;
    if (!removing && mode !== "grit" && !timeApplied) {
      const what = mode === "both"
        ? `${minutes} bonus minutes and ${grit} grit`
        : `${minutes} bonus minutes`;
      if (!window.confirm(`Give ${what} to ${kid.display_name}? Delivery of time follows their time window and cannot be undone.`)) return;
    }
    setBusy(true);
    setError("");
    const result = await submitAdjustBonus(
      {
        giveTime: timeApplied
          ? async () => {}
          : () => removing
            ? client.deductSavedTime(kid.id, minutes, reason, requestKey)
            : client.giveBonusMinutes(kid.id, minutes, reason, requestKey),
        giveGrit: () => client.adjustBalance(kid.id, grit, reason.trim() || "Manual adjustment"),
      },
      mode,
    );
    setBusy(false);
    if (result.error) {
      const detail = errorMessage(result.error);
      const partial = partialBonusMessage(result.applied, detail);
      if (result.applied === "time") setTimeApplied(true);
      setError(partial ? `${partial}. Retry to send only the missing half.` : detail);
      return;
    }
    resetForm();
    setOpen(false);
    onAdjusted();
  }

  if (!open) {
    return (
      <button className="tonal balance-action-tile" onClick={() => {
        resetForm();
        setOpen(true);
      }}>
        <span aria-hidden="true">±</span>
        Adjust balances
      </button>
    );
  }

  const showGrit = mode !== "time";
  const showTime = mode !== "grit";

  return (
    <div className="stack panel-full">
      <div className="inline">
        <strong>Adjust balances for {kid.display_name}</strong>
        <button className="primary sm" onClick={submit} disabled={busy || invalid}>Apply</button>
        <button className="sm" disabled={busy} onClick={() => { resetForm(); setOpen(false); }}>Cancel</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>Ledger adjustment only</p>
      <div className="inline">
        <select aria-label="Adjustment action" value={removing ? "remove" : "add"} disabled={busy || timeApplied}
          onChange={(event) => {
            const remove = event.target.value === "remove";
            setRemoving(remove);
            if (remove && mode === "both") setMode("grit");
          }}>
          <option value="add">Add</option>
          <option value="remove">Remove</option>
        </select>
        {canGiveTime && <select
          aria-label="Balance to adjust"
          value={mode}
          disabled={busy || timeApplied}
          onChange={(e) => { setMode(e.target.value as BonusMode); setAmount(0); setMinutes(0); setError(""); }}
        >
          <option value="grit">{currencyName}</option>
          <option value="time">Screen time</option>
          {!removing && <option value="both">Both</option>}
        </select>}
        {showGrit && (
          <>
            <select
              aria-label="Amount unit"
              value={amountUnit}
              disabled={busy}
              onChange={(e) => { setAmountUnit(e.target.value as AdjustmentUnit); setAmount(0); }}
            >
              <option value="grit">Grit</option>
              <option value="dollars" disabled={!(goodsRate > 0)}>Dollars ($)</option>
            </select>
            <input
              type="number"
              aria-label={amountUnit === "dollars" ? "Dollar amount" : "Grit amount"}
              step={amountUnit === "dollars" ? "0.01" : "any"}
              value={amount}
              onChange={(e) => setAmount(Number(e.target.value))}
              style={{ width: 100 }}
              min={0}
              disabled={busy}
            />
          </>
        )}
        {showTime && (
          <input
            type="number"
            value={minutes}
            onChange={(e) => setMinutes(Number(e.target.value))}
            style={{ width: 100 }}
            aria-label={removing ? "Saved minutes to remove" : "Minutes to give"}
            placeholder={removing ? "Saved minutes" : "Minutes (5–120)"}
            disabled={busy || timeApplied}
          />
        )}
        <input
          aria-label="Adjustment reason"
          placeholder={removing ? "Reason" : "Reason (optional)"}
          maxLength={500}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          style={{ flex: 1 }}
          disabled={busy || timeApplied}
        />
      </div>
      {showGrit && preview && <p role="status" className="muted" style={{ margin: 0 }}>{preview}</p>}
      {showGrit && amountUnit === "dollars" && !Number.isFinite(grit) && (
        <p role="status" className="muted" style={{ margin: 0 }}>Enter a dollar amount with no more than two decimal places.</p>
      )}
      {showTime && <p className="muted" style={{ margin: 0 }}>{removing ? "Removes saved minutes only." : "Delivery follows the time window."}</p>}
      {timeApplied && <p className="muted" style={{ margin: 0 }}>Time already sent. Retry to apply the Grit adjustment.</p>}
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function KudosControl({
  kid,
  household,
  currencyName,
  onGiven,
}: {
  kid: User;
  household: Household | null;
  currencyName: string;
  onGiven: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [minutes, setMinutes] = useState(0);
  const [requestKey, setRequestKey] = useState("");
  const canGiveTime = !household?.direct_time_bonus_excluded?.includes(client.currentUser?.id ?? "");
  const rewardMinutes = canGiveTime ? minutes : 0;
  const valid = validKudosReward(amount, rewardMinutes);
  const goodsRate = effectiveGoodsRate(kid.goods_rate, household?.goods_rate);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function close() {
    setOpen(false);
    setReason("");
    setError("");
  }

  async function submit() {
    if (!valid || busy) return;
    if (rewardMinutes && !window.confirm(`Give ${rewardMinutes} minutes with Kudos to ${kid.display_name}? Delivery follows the allowed window.`)) return;
    setBusy(true);
    setError("");
    try {
      await client.giveKudos(kid.id, amount, reason, rewardMinutes, requestKey);
      close();
      onGiven();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        className="tonal balance-action-tile"
        aria-label="⭐ Kudos"
        onClick={() => {
          setAmount(0);
          setMinutes(0);
          setRequestKey(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
          setOpen(true);
        }}
      >
        <span aria-hidden="true">★</span>
        Kudos
      </button>
    );
  }

  return (
    <div className="stack panel-full">
      <div className="inline">
        <strong>Kudos for {kid.display_name}</strong>
        <button className="primary sm" onClick={submit} disabled={busy || !valid}>Give</button>
        <button className="sm" disabled={busy} onClick={close}>Cancel</button>
      </div>
      <p className="muted" style={{ margin: 0 }}>Adds 1 Kudos</p>
      <input aria-label="What did they do well?" placeholder="What did they do well?"
        maxLength={KUDOS_REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} disabled={busy} />
      <div className="inline">
        <CurrencyAmountInput label={`Kudos amount for ${kid.display_name}`} currency={currencyName}
          goodsRate={goodsRate} min={0} value={amount} onChange={setAmount} style={{ width: 100 }} disabled={busy} />
        <button className="sm" type="button" disabled={busy} onClick={() => setAmount(kudosDefaultBucks(household))}>Use usual {currencyName} amount</button>
        {canGiveTime && <input type="number" aria-label="Kudos screen minutes" placeholder="Minutes (optional)"
          min={0} max={120} step={5} value={minutes || ""} onChange={(event) => setMinutes(Number(event.target.value))} disabled={busy} />}
      </div>
      <p className="muted" style={{ margin: 0 }}>{canGiveTime ? "Rewards are optional. Give 5–120 minutes in five-minute steps." : "Grit reward is optional."}</p>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

/** PocketBase UTC timestamp -> value for <input type="datetime-local"> (local time). */
function toLocalInput(due?: string): string {
  if (!due) return "";
  return householdDateTimeInput(due);
}

function ChoreRow({
  chore,
  kids,
  assignedKidIds,
  openKidIds,
  goodsRate,
  atLimit,
  currencyName,
  onChanged,
}: {
  chore: Chore;
  kids: User[];
  assignedKidIds?: Set<string>;
  openKidIds?: Set<string>;
  goodsRate: number;
  atLimit?: Map<string, number>;
  currencyName: string;
  onChanged: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(chore.name);
  const [notes, setNotes] = useState(chore.description ?? "");
  const [timerMinutes, setTimerMinutes] = useState(chore.timer_minutes ?? 0);
  const [dueTime, setDueTime] = useState(chore.due_time ?? "");
  const [dueDay, setDueDay] = useState(chore.due_day ?? 1);
  const [reward, setReward] = useState(chore.reward);
  const [mode, setMode] = useState<PayMode>(payMode(chore));
  const [minutes, setMinutes] = useState(chore.reward_minutes ?? 0);
  const [type, setType] = useState<"oneoff" | "recurring">(chore.type);
  const [cadence, setCadence] = useState<"daily" | "weekly" | "monthly">(
    (chore.cadence as "daily" | "weekly" | "monthly") ?? "weekly"
  );
  const [photoRequired, setPhotoRequired] = useState(chore.photo_required);
  const [photoHalfCredit, setPhotoHalfCredit] = useState(!!chore.photo_half_credit);
  const [race, setRace] = useState(chore.race ?? false);
  const [remindAt, setRemindAt] = useState(chore.reminder_time ?? "");
  const [limit, setLimit] = useState(chore.max_per_period ?? 0);
  const [dueAt, setDueAt] = useState(toLocalInput(chore.due_at));
  const [advanced, setAdvanced] = useState(Boolean(chore.reminder_time || chore.max_per_period || chore.due_at));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function cancelEdit() {
    setName(chore.name);
    setNotes(chore.description ?? "");
    setTimerMinutes(chore.timer_minutes ?? 0);
    setDueTime(chore.due_time ?? "");
    setDueDay(chore.due_day ?? 1);
    setReward(chore.reward);
    setMode(payMode(chore));
    setMinutes(chore.reward_minutes ?? 0);
    setType(chore.type);
    setCadence((chore.cadence as "daily" | "weekly" | "monthly") ?? "weekly");
    setPhotoRequired(chore.photo_required);
    setPhotoHalfCredit(!!chore.photo_half_credit);
    setRace(chore.race ?? false);
    setRemindAt(chore.reminder_time ?? "");
    setLimit(chore.max_per_period ?? 0);
    setDueAt(toLocalInput(chore.due_at));
    setError("");
    setEditing(false);
  }

  async function save() {
    if (!name.trim()) return;
    const payError = validatePay({ pay_mode: mode, reward, reward_minutes: minutes });
    if (payError) { setError(payError); return; }
    setBusy(true);
    setError("");
    try {
      await client.updateChore(chore.id, {
        description: notes.trim(),
        timer_minutes: timerMinutes,
        due_time: type === "recurring" ? dueTime : "",
        due_day: dueDay,
        name: name.trim(),
        reward: mode === "time" ? 0 : reward,
        pay_mode: mode,
        reward_minutes: minutes,
        type,
        cadence: type === "recurring" ? cadence : undefined,
        photo_required: photoRequired,
        photo_half_credit: photoRequired && photoHalfCredit,
        race,
        reminder_time: remindAt,
        max_per_period: limit,
        due_at: dueAt ? localDateInstant(dueAt) : "",
      });
      setEditing(false);
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    if (!confirm(`Archive "${chore.name}"? It won't appear in the chore list anymore.`)) return;
    setBusy(true);
    try {
      await client.deactivateChore(chore.id);
      onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="card row chore-row">
        <div className="chore-title">
          <span style={{ fontWeight: 600 }}>{chore.name}</span>
          <span className="chore-badges">
            {chore.race && <span title="Race: first to finish wins">🏁</span>}
            {chore.photo_required && <span title="Photo required">📷</span>}
            {chore.reminder_time && <span title="Daily reminder">⏰ {chore.reminder_time}</span>}
          </span>
        </div>
        <div className="muted chore-meta">
          <span className="balance" style={{ fontSize: 13 }}>{payLabel(chore, currencyName)}</span>
          <div className="chore-schedule">{chore.type}
          {chore.cadence ? ` (${chore.cadence})` : ""}
          {chore.due_at
            ? ` · due ${householdDateTime(chore.due_at)}`
            : ""}
          {limitLabel(chore) ? ` · max ${limitLabel(chore)}` : ""}
          </div>
        </div>
        <AssignControl chore={chore} kids={kids} assignedKidIds={assignedKidIds} openKidIds={openKidIds} atLimit={atLimit} onAssigned={onChanged} />
        <button className="sm chore-edit" onClick={() => setEditing(true)} title="Edit chore" aria-label="Edit chore">✏️</button>
      </div>
    );
  }

  return (
    <div className="card-filled" style={{ marginBottom: 8 }}>
      <EditHeader title={`Editing ${chore.name}`} busy={busy} saveDisabled={!name.trim()} error={error}
        onSave={() => void save()} onCancel={cancelEdit} />
      <div className="inline" style={{ marginBottom: 8 }}>
        <input
          placeholder="Chore name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void save(); }}
          style={{ flex: 1 }}
        />
        <textarea aria-label="Chore instructions" placeholder="Instructions (optional, visible to kids)" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
        <label>Timer minutes (0 = off)<input type="number" min={0} max={480} value={timerMinutes} onChange={(e) => setTimerMinutes(Number(e.target.value))} /></label>
        {type === "recurring" && <RecurringDueFields cadence={cadence} time={dueTime} day={dueDay} onTime={setDueTime} onDay={setDueDay} />}
        <PayControls currencyName={currencyName} goodsRate={goodsRate} mode={mode} reward={reward} minutes={minutes} onMode={setMode} onReward={setReward} onMinutes={setMinutes} />
        <select value={type} onChange={(e) => setType(e.target.value as "oneoff" | "recurring")}>
          <option value="oneoff">one-off</option>
          <option value="recurring">recurring</option>
        </select>
        {type === "recurring" && (
          <select value={cadence} onChange={(e) => setCadence(e.target.value as "daily" | "weekly" | "monthly")}>
            <option value="daily">daily</option>
            <option value="weekly">weekly</option>
            <option value="monthly">monthly</option>
          </select>
        )}
      </div>
      <div className="inline" style={{ fontSize: 13, gap: 12, marginBottom: 8 }}>
        <label className="inline" style={{ gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={photoRequired} onChange={(e) => setPhotoRequired(e.target.checked)} />
          📷 Photo required
        </label>
        {photoRequired && <label className="inline"><input type="checkbox" checked={photoHalfCredit} onChange={(e) => setPhotoHalfCredit(e.target.checked)} /> Allow half credit without a photo</label>}
        <label className="inline" style={{ gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={race} onChange={(e) => setRace(e.target.checked)} />
          🏁 Race
        </label>
        <button className="outlined sm" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced}>
          Advanced {advanced ? "▲" : "▼"}
        </button>
      </div>
      {advanced && (
        <div className="inline" style={{ fontSize: 13, gap: 12, marginBottom: 8 }}>
          <label className="inline" style={{ gap: 6 }}>
            Due
            <input type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
          </label>
          <label className="inline" style={{ gap: 6 }}>
            Daily reminder
            <input type="time" value={remindAt} onChange={(e) => setRemindAt(e.target.value)} />
          </label>
          <label className="inline" style={{ gap: 6 }}>
            Max per {limitUnit({ type, cadence })}
            <input
              type="number"
              min={0}
              step={1}
              aria-label="Max per period"
              value={limit || ""}
              placeholder="none"
              onChange={(e) => setLimit(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              style={{ width: 110 }}
            />
          </label>
        </div>
      )}
      <div className="inline" style={{ gap: 8 }}>
        <button className="danger sm" onClick={deactivate} disabled={busy} style={{ marginLeft: "auto" }}>
          Archive
        </button>
      </div>
      {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
    </div>
  );
}

/** Pay mode + amounts for a chore: bucks, screen minutes, or both. */
function PayControls({
  mode, reward, minutes, onMode, onReward, onMinutes, currencyName, goodsRate,
}: {
  currencyName: string;
  goodsRate: number;
  mode: PayMode;
  reward: number;
  minutes: number;
  onMode: (m: PayMode) => void;
  onReward: (n: number) => void;
  onMinutes: (n: number) => void;
}) {
  return (
    <>
      <select aria-label="Pay mode" value={mode} onChange={(e) => onMode(e.target.value as PayMode)}>
        <option value="bucks">pays bucks</option>
        <option value="time">pays time</option>
        <option value="both">bucks + time</option>
      </select>
      {mode !== "time" && (
        <CurrencyAmountInput label="Reward" currency={currencyName} goodsRate={goodsRate}
          min={0} value={reward} onChange={onReward} style={{ width: 90 }} placeholder="Reward" />
      )}
      {mode !== "bucks" && (
        <input
          type="number"
          min={MINUTES_STEP}
          max={MAX_REWARD_MINUTES}
          step={MINUTES_STEP}
          value={minutes || ""}
          onChange={(e) => onMinutes(Number(e.target.value) || 0)}
          style={{ width: 80 }}
          placeholder="min"
          aria-label="Bonus minutes"
        />
      )}
    </>
  );
}

function CreateChore({
  goodsRate,
  currencyName,
  household,
  parentId,
  onCreated,
  template,
  onTemplateClear,
  proposal,
  onProposalClear,
}: {
  household: string;
  goodsRate: number;
  currencyName: string;
  parentId: string;
  onCreated: () => void;
  template?: ChoreTemplate | null;
  onTemplateClear?: () => void;
  proposal?: Expanded<ChoreProposal> | null;
  onProposalClear?: () => void;
}) {
  const [name, setName] = useState("");
  const [reward, setReward] = useState(10);
  const [notes, setNotes] = useState("");
  const [timerMinutes, setTimerMinutes] = useState(0);
  const [dueTime, setDueTime] = useState("");
  const [dueDay, setDueDay] = useState(1);
  const [mode, setMode] = useState<PayMode>("bucks");
  const [minutes, setMinutes] = useState(0);
  const [type, setType] = useState<"oneoff" | "recurring">("oneoff");
  const [cadence, setCadence] = useState<"daily" | "weekly" | "monthly">("weekly");
  const [photoRequired, setPhotoRequired] = useState(false);
  const [photoHalfCredit, setPhotoHalfCredit] = useState(false);
  const [race, setRace] = useState(false);
  const [dueAt, setDueAt] = useState("");
  const [remindAt, setRemindAt] = useState("");
  const [limit, setLimit] = useState(0);
  const [advanced, setAdvanced] = useState(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!template) return;
    setOpen(true);
    setAdvanced(!!(template.reminder_time || template.max_per_period));
    setDueAt("");
    setCadence("weekly");
    setName(template.name);
    setNotes(template.description ?? "");
    setTimerMinutes(template.timer_minutes ?? 0);
    setDueTime(template.due_time ?? "");
    setDueDay(template.due_day ?? 1);
    setReward(template.reward);
    setMode(payMode(template));
    setMinutes(template.reward_minutes ?? 0);
    setType(template.type);
    if (template.cadence && (template.cadence === "daily" || template.cadence === "weekly" || template.cadence === "monthly")) {
      setCadence(template.cadence);
    }
    setPhotoRequired(template.photo_required ?? false);
    setPhotoHalfCredit(!!template.photo_half_credit);
    setRace(template.race ?? false);
    setRemindAt(template.reminder_time ?? "");
    setLimit(template.max_per_period ?? 0);
  }, [template]);

  useEffect(() => {
    if (!proposal) return;
    setOpen(true);
    setName(proposal.name);
    setNotes(proposal.description ?? "");
    setReward(proposal.reward_requested);
    setType("oneoff");
    setMode("bucks");
    setMinutes(0);
  }, [proposal]);

  function reset() {
    setName("");
    setNotes("");
    setTimerMinutes(0);
    setDueTime("");
    setDueDay(1);
    setReward(10);
    setMode("bucks");
    setMinutes(0);
    setType("oneoff");
    setCadence("weekly");
    setPhotoRequired(false);
    setPhotoHalfCredit(false);
    setRace(false);
    setDueAt("");
    setRemindAt("");
    setLimit(0);
    onTemplateClear?.();
    onProposalClear?.();
  }

  async function create() {
    if (!name.trim()) return;
    const payError = validatePay({ pay_mode: mode, reward, reward_minutes: minutes });
    if (payError) { setError(payError); return; }
    setBusy(true);
    setError("");
    try {
      const chore = await client.createChore({
        timer_minutes: timerMinutes,
        description: notes.trim(),
        due_time: type === "recurring" ? dueTime : "",
        due_day: dueDay,
        household,
        name: name.trim(),
        reward: mode === "time" ? 0 : reward,
        pay_mode: mode,
        reward_minutes: minutes,
        type,
        cadence: type === "recurring" ? cadence : undefined,
        photo_required: photoRequired,
        photo_half_credit: photoRequired && photoHalfCredit,
        race,
        due_at: dueAt ? localDateInstant(dueAt) : "",
        reminder_time: remindAt,
        max_per_period: limit,
        created_by: parentId,
        active: true,
      });
      if (proposal) {
        // Mark the idea approved only once the chore is saved; assignees come
        // from the form (the proposing kid is pre-checked upstream).
        await client.approveProposal(proposal, parentId, proposal.reward_requested, chore.id);
      }
      reset();
      setOpen(false);
      onCreated();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function saveTemplate() {
    if (!name.trim()) return;
    const payError = validatePay({ pay_mode: mode, reward, reward_minutes: minutes });
    if (payError) { setError(payError); return; }
    setBusy(true);
    setError("");
    try {
      await client.createTemplate({
        timer_minutes: timerMinutes,
        description: notes.trim(),
        due_time: type === "recurring" ? dueTime : "",
        due_day: dueDay,
        household,
        name: name.trim(),
        reward: mode === "time" ? 0 : reward,
        pay_mode: mode,
        reward_minutes: minutes,
        type,
        cadence: type === "recurring" ? cadence : undefined,
        photo_required: photoRequired,
        photo_half_credit: photoRequired && photoHalfCredit,
        race,
        reminder_time: remindAt,
        max_per_period: limit,
      });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card-filled chore-form" style={{ marginBottom: 12 }}>
      <button
        type="button"
        className="chore-form-toggle"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span aria-hidden="true">{open ? "▾" : "▸"}</span> Add a chore
      </button>
      {open && <>
      {template && (
        <div className="inline" style={{ marginBottom: 8, fontSize: 13 }}>
          <span style={{ color: "var(--md-primary)", fontWeight: 600 }}>📋 From template</span>
          <button className="sm" onClick={reset} style={{ fontSize: 12 }}>✕ Clear</button>
        </div>
      )}
      {proposal && (
        <div className="inline" style={{ marginBottom: 8, fontSize: 13 }}>
          <span style={{ color: "var(--md-primary)", fontWeight: 600 }}>💡 From {((proposal.expand?.child as User | undefined)?.display_name) ?? "a kid"}'s idea</span>
          <span className="muted">Save to approve it; closing leaves it pending.</span>
          <button className="sm" onClick={reset} style={{ fontSize: 12 }}>✕ Clear</button>
        </div>
      )}
      <div className="chore-form-details">
        <label>Chore name
        <input
          placeholder="New chore name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") void create(); }}
          style={{ flex: 1 }}
        />
        </label>
        <label>Instructions <span className="muted">(optional, visible to kids)</span>
        <textarea aria-label="Chore instructions" placeholder="Instructions (optional, visible to kids)" value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} />
        </label>
      </div>
      <fieldset className="chore-form-section"><legend>Reward</legend>
        <PayControls currencyName={currencyName} goodsRate={goodsRate} mode={mode} reward={reward} minutes={minutes} onMode={setMode} onReward={setReward} onMinutes={setMinutes} />
      </fieldset>
      <fieldset className="chore-form-section"><legend>Schedule</legend>
        <div className="chore-form-fields">
        <label>Type
        <select
          value={type}
          onChange={(e) => setType(e.target.value as "oneoff" | "recurring")}
        >
          <option value="oneoff">one-off</option>
          <option value="recurring">recurring</option>
        </select>
        </label>
        {type === "recurring" && (
          <label>Repeat
          <select
            value={cadence}
            onChange={(e) => setCadence(e.target.value as "daily" | "weekly" | "monthly")}
          >
            <option value="daily">daily</option>
            <option value="weekly">weekly</option>
            <option value="monthly">monthly</option>
          </select>
          </label>
        )}
        <label>Timer minutes <span className="muted">(0 = off)</span><input type="number" min={0} max={480} value={timerMinutes} onChange={(e) => setTimerMinutes(Number(e.target.value))} /></label>
        </div>
        {type === "recurring" && <RecurringDueFields cadence={cadence} time={dueTime} day={dueDay} onTime={setDueTime} onDay={setDueDay} />}
      </fieldset>
      <div className="inline" style={{ fontSize: 13, gap: 12 }}>
        <label className="inline" style={{ gap: 6, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={photoRequired}
            onChange={(e) => setPhotoRequired(e.target.checked)}
          />
          📷 Photo required
        </label>
        {photoRequired && <label className="inline"><input type="checkbox" checked={photoHalfCredit} onChange={(e) => setPhotoHalfCredit(e.target.checked)} /> Allow half credit without a photo</label>}
        <label className="inline" style={{ gap: 6, cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={race}
            onChange={(e) => setRace(e.target.checked)}
          />
          🏁 Race
        </label>
        <button className="outlined sm" onClick={() => setAdvanced((a) => !a)} aria-expanded={advanced}>
          Advanced {advanced ? "▲" : "▼"}
        </button>
      </div>
      {advanced && (
        <div className="inline" style={{ fontSize: 13, gap: 12, marginTop: 8 }}>
          <label className="inline" style={{ gap: 6 }}>
            Due
            <input
              type="datetime-local"
              value={dueAt}
              onChange={(e) => setDueAt(e.target.value)}
            />
          </label>
          <label className="inline" style={{ gap: 6 }}>
            Daily reminder
            <input
              type="time"
              value={remindAt}
              onChange={(e) => setRemindAt(e.target.value)}
            />
          </label>
          <label className="inline" style={{ gap: 6 }}>
            Max per {limitUnit({ type, cadence })}
            <input
              type="number"
              min={0}
              step={1}
              aria-label="Max per period"
              value={limit || ""}
              placeholder="none"
              onChange={(e) => setLimit(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
              style={{ width: 110 }}
            />
          </label>
        </div>
      )}
      {error && <p className="error" style={{ marginTop: 8 }}>{error}</p>}
      <div className="chore-form-actions">
        <button className="primary" onClick={create} disabled={busy || !name.trim()}>Add chore</button>
        <button className="outlined" onClick={saveTemplate} disabled={busy || !name.trim()} title="Save current fields as a reusable template">💾 Save template</button>
      </div>
      </>}
    </div>
  );
}

function ChoreTemplatesPanel({
  householdId,
  onUse,
}: {
  householdId: string;
  onUse: (t: ChoreTemplate) => void;
}) {
  const [templates, setTemplates] = useState<ChoreTemplate[]>([]);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    client.listTemplates(householdId).then(setTemplates).catch(() => {});
  }, [householdId, open]);

  async function remove(id: string, name: string) {
    if (!window.confirm(`Delete the "${name}" template? Existing chores aren't affected.`)) return;
    setBusy(true);
    try {
      await client.deleteTemplate(id);
      setTemplates((prev) => prev.filter((t) => t.id !== id));
    } finally {
      setBusy(false);
    }
  }

  if (templates.length === 0) return null;

  return (
    <div style={{ marginBottom: 10 }}>
      <button
        className="outlined sm"
        onClick={() => setOpen((o) => !o)}
        style={{ fontSize: 13 }}
      >
        📋 Templates ({templates.length}) {open ? "▲" : "▼"}
      </button>
      {open && (
        <div className="card" style={{ marginTop: 8, padding: "10px 14px", display: "flex", flexDirection: "column", gap: 6 }}>
          {templates.map((t) => (
            <div
              key={t.id}
              className="inline"
              style={{ justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}
            >
              <span style={{ fontWeight: 600, fontSize: 14 }}>
                {t.name}
                <span className="muted" style={{ fontWeight: 400, marginLeft: 8, fontSize: 13 }}>
                  {payLabel(t, "")} · {t.type}{t.cadence ? ` · ${t.cadence}` : ""}
                  {t.photo_required ? " · 📷" : ""}
                  {t.race ? " · 🏁" : ""}
                </span>
              </span>
              <div className="inline" style={{ gap: 6 }}>
                <button
                  className="tonal sm"
                  onClick={() => { onUse(t); setOpen(false); }}
                >
                  Use
                </button>
                <button
                  className="danger sm"
                  onClick={() => void remove(t.id, t.name)}
                  disabled={busy}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Kid's picture; click it to choose a new photo (uploads immediately). */
function AvatarPicker({ kid, onSaved }: { kid: User; onSaved: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  async function upload(file: File | undefined) {
    if (!file) return;
    setError("");
    try {
      const form = new FormData();
      form.append("avatar", file);
      await client.pb.collection("users").update(kid.id, form);
      onSaved();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <>
      <button
        type="button"
        className="kid-avatar avatar-picker"
        title={error || "Change photo (JPEG, PNG, WebP or GIF, up to 2 MB)"}
        aria-label={`Change ${kid.display_name}'s photo`}
        onClick={() => input.current?.click()}
        style={{ backgroundColor: `color-mix(in srgb, ${kidAccent(kid.color, "#2f7d4f")} 18%, transparent)` }}
      >
        {kid.avatar ? <img src={avatarUrl(client.pb, kid, "100x100")} alt="" /> : kid.avatar_emoji || "🧒"}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        data-testid={`avatar-file-${kid.id}`}
        accept="image/jpeg,image/png,image/webp,image/gif"
        onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }}
      />
      {error && <span className="error" style={{ fontSize: 12 }}>{error}</span>}
    </>
  );
}

/**
 * Shared header for inline edit panels: says what is being edited and keeps
 * Save/Cancel pinned at the top, so the panel never shifts them as it grows.
 */
function EditHeader({
  title,
  busy,
  saveDisabled,
  error,
  onSave,
  onCancel,
}: {
  title: string;
  busy?: boolean;
  saveDisabled?: boolean;
  error?: string;
  onSave: () => void;
  onCancel: () => void;
}) {
  const stickyTop = useStickyTop();
  return (
    <div className="edit-header" style={{ top: stickyTop }}>
      <div className="edit-header-bar">
        <strong>{title}</strong>
        <span className="edit-header-actions">
          <button className="primary sm" disabled={busy || saveDisabled} onClick={onSave}>{busy ? "Saving…" : "Save"}</button>
          <button className="sm" disabled={busy} onClick={onCancel}>Cancel</button>
        </span>
      </div>
      {error && <p className="error" style={{ margin: "6px 0 0" }}>{error}</p>}
    </div>
  );
}

/** Hint beside a kid's assign checkbox. `limit` is the chore's limit label, e.g. "1 per day". */
export function assignHint(state: AssignState, limit: string): { icon: string; text: string; title?: string } | null {
  switch (state) {
    case "open":
      return { icon: "✓", text: " assigned" };
    case "adding":
      return { icon: "＋", text: " adding another", title: "Press Assign to add another occurrence, or click the box to cancel" };
    case "at-limit":
      return { icon: "✓", text: ` done · at limit (${limit})`, title: `Already at the limit (${limit}). Assigning again will ask to override.` };
    case "standing":
      return { icon: "✓", text: " assigned", title: "Click the box to assign another occurrence" };
    default:
      return null;
  }
}

function AssignControl({
  chore,
  kids,
  assignedKidIds,
  openKidIds,
  atLimit,
  onAssigned,
}: {
  chore: Chore;
  kids: User[];
  /** Holds this recurring chore, even with no occurrence open right now. */
  assignedKidIds?: Set<string>;
  /** Open occurrence — locks the checkbox (already holding this round). */
  openKidIds?: Set<string>;
  atLimit?: Map<string, number>;
  onAssigned: () => void;
}) {
  // Picks persist immediately (localStorage) so a reload doesn't lose them before Assign is pressed.
  // Kids with an open occurrence are checked + locked. Clicking a kid who only holds
  // the chore keeps the box checked and says "adding another".
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  const held = (id: string) => openKidIds?.has(id) ?? false;

  useEffect(() => {
    try {
      const saved = parseAssignDraft(localStorage.getItem(ASSIGN_DRAFT_KEY))[chore.id];
      if (saved) setSelected((cur) => (cur.size ? cur : saved));
    } catch {}
  }, [chore.id]);

  function persist(next: Set<string>) {
    try {
      const all = parseAssignDraft(localStorage.getItem(ASSIGN_DRAFT_KEY));
      all[chore.id] = next;
      localStorage.setItem(ASSIGN_DRAFT_KEY, serializeAssignDraft(all));
    } catch {}
  }

  function toggle(kidId: string) {
    const next = new Set(selected);
    if (next.has(kidId)) next.delete(kidId);
    else next.add(kidId);
    setSelected(next);
    persist(next);
    setMsg(null);
  }

  const picks = [...selected].filter((id) => !held(id) && kids.some((k) => k.id === id));

  async function assign() {
    if (picks.length === 0) return;
    setBusy(true);
    setMsg(null);
    try {
      const over = await client.assignLimitWarnings(chore.id, picks);
      if (over.length > 0) {
        const names = over
          .map((w) => `${kids.find((k) => k.id === w.childId)?.display_name ?? "A kid"} (${w.count} already)`)
          .join(", ");
        if (!window.confirm(`"${chore.name}" is limited to ${limitLabel(chore)}. ${names}. Assign anyway?`)) return;
      }
      for (const kidId of picks) {
        await client.assignChore(chore.id, kidId);
      }
      const names = picks.map((id) => kids.find((k) => k.id === id)?.display_name ?? "kid").join(", ");
      setSelected(new Set());
      persist(new Set());
      setMsg({ text: `Assigned to ${names} ✅`, ok: true });
      onAssigned();
    } catch (e) {
      setMsg({ text: errorMessage(e), ok: false });
    } finally {
      setBusy(false);
    }
  }

  async function takeOff(kid: User) {
    if (!window.confirm(takeOffQuestion(kid.display_name, chore.name))) return;
    setBusy(true);
    setMsg(null);
    try {
      await client.unassignChore(chore.id, kid.id);
      const next = new Set([...selected].filter((id) => id !== kid.id));
      setSelected(next);
      persist(next);
      setMsg({ text: `${kid.display_name} is off this chore`, ok: true });
      onAssigned();
    } catch (e) {
      setMsg({ text: errorMessage(e), ok: false });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="chore-assignments">
      {kids.map((k) => {
        const { state, ticked } = assignState(k.id, { open: openKidIds, standing: assignedKidIds, atLimit, picked: selected });
        const open = state === "open";
        const hint = assignHint(state, limitLabel(chore));
        return (
          <div key={k.id} className="chore-assignment">
          <label
            title={open ? "Already assigned" : hint?.title}
            style={{ display: "flex", alignItems: "center", gap: 4, cursor: open ? "default" : "pointer", fontSize: 13 }}
          >
            <input type="checkbox" checked={ticked} onChange={() => toggle(k.id)} disabled={busy || open} />
            {k.avatar_emoji ? `${k.avatar_emoji} ` : ""}{k.display_name}
            {hint && <span className="muted">{" "}<span className="ico-ok">{hint.icon}</span>{hint.text}</span>}
          </label>
          {assignedKidIds?.has(k.id) && (
            <button type="button" className="more-link" disabled={busy} onClick={() => void takeOff(k)}
              aria-label={`Take ${k.display_name} off ${chore.name}`}>Take off</button>
          )}
          </div>
        );
      })}
      <button className="tonal sm" onClick={assign} disabled={busy || picks.length === 0}>
        {picks.length > 0 ? `Assign (${picks.length})` : "Assign"}
      </button>
      {msg && (
        <span role="status" className={msg.ok ? "muted" : "error"} style={{ flexBasis: "100%", fontSize: 13 }}>
          {msg.text}
        </span>
      )}
    </div>
  );
}

function KidEarnings({ kid, currencyName, onMore }: { kid: User; currencyName: string; onMore: () => void }) {
  const [rows, setRows] = useState<Expanded<Assignment>[]>([]);
  useEffect(() => {
    void client.listApprovedHistory(kid.id, 3).then((r) => setRows(r as Expanded<Assignment>[]));
  }, [kid.id, kid.balance]);
  return (
    <div className="goal-list">
      <button type="button" className="goal-section-toggle" onClick={onMore}>💰 Recent earnings</button>
      {rows.length === 0 && <p className="muted" style={{ margin: "6px 0 8px", fontSize: 13 }}>No approved chores yet.</p>}
      {rows.map((a) => {
        const chore = a.expand?.chore as Chore | undefined;
        return (
          <div className="goal-row" key={a.id}>
            <span className="goal-name-static">{chore?.name ?? "Chore"}{a.reaction ? ` ${a.reaction}` : ""}<small className="muted" style={{ display: "block" }}>{householdDateTime(a.approved_at || a.updated)}</small></span>
            <ConversationButton assignmentId={a.id} />
            <span className="goal-progress muted">+{chore ? assignmentPayLabel(a, chore, currencyName, a.credit_percent) : "?"}</span>
          </div>
        );
      })}
      {rows.length > 0 && (
        <button type="button" className="more-link" onClick={onMore}>More in ledger →</button>
      )}
    </div>
  );
}

function KidChores({ assignments, currencyName }: { assignments: Expanded<Assignment>[]; currencyName: string }) {
  const [open, setOpen] = useState(false);
  const STATUS: Record<string, string> = { assigned: "To do", completed: "Waiting", rejected: "Try again" };
  return (
    <div className="goal-list">
      <button type="button" className="goal-section-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <span className="twisty" aria-hidden="true">{open ? "▾" : "▸"}</span>
        📋 Chores ({assignments.length})
      </button>
      {open && assignments.length === 0 && <p className="muted" style={{ margin: "0 0 8px", fontSize: 13 }}>Nothing assigned right now.</p>}
      {open &&
        assignments.map((a) => {
          const chore = a.expand?.chore as Chore | undefined;
          return (
            <div className="goal-row" key={a.id}>
              <span className="goal-name-static">
                {chore?.race && !a.time_offer_bonus_minutes ? "🏁 " : ""}
                {chore?.name ?? "Chore"}
              </span>
              <ConversationButton assignmentId={a.id} />
              <span className="goal-progress muted">
                {chore ? assignmentPayLabel(a, chore, currencyName) : ""} · {STATUS[a.status] ?? a.status}
              </span>
            </div>
          );
        })}
    </div>
  );
}

function ActivityReport({
  kids,
  currencyName,
}: {
  kids: User[];
  currencyName: string;
}) {
  const now = householdWallDate();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<
    ({ kid: User } & MonthActivity)[]
  >([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || kids.length === 0) return;
    setLoading(true);
    Promise.all(
      kids.map(async (kid) => {
        const [txns, assignments] = await Promise.all([
          client.listTransactionsForMonth(kid.id, year, month),
          client.listApprovedAssignmentsForMonth(kid.id, year, month),
        ]);
        return { kid, ...summarizeMonthActivity(txns, assignments) };
      })
    )
      .then(setData)
      .finally(() => setLoading(false));
  }, [open, kids, year, month]);

  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  function shiftMonth(delta: number) {
    let m = month + delta;
    let y = year;
    if (m > 12) { m = 1; y++; }
    if (m < 1) { m = 12; y--; }
    setMonth(m);
    setYear(y);
  }

  return (
    <div style={{ marginBottom: 24 }}>
      <button
        className="sm outlined"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{ marginBottom: 12 }}
      >
        {open ? "▾" : "▸"} Monthly activity details
      </button>
      {open && (
        <div>
          <div className="inline" style={{ marginBottom: 12 }}>
            <button className="sm" onClick={() => shiftMonth(-1)}>‹</button>
            <span style={{ fontWeight: 600, minWidth: 140, textAlign: "center" }}>{monthLabel}</span>
            <button className="sm" onClick={() => shiftMonth(1)} disabled={year === now.getFullYear() && month === now.getMonth() + 1}>›</button>
          </div>
          {loading ? (
            <p className="muted">Loading…</p>
          ) : (
            <div className="inline" style={{ flexWrap: "wrap", gap: 12, alignItems: "flex-start" }}>
              {data.map(({ kid, chores, earned, spent, peak }) => (
                <div key={kid.id} className="card" style={{ minWidth: 160 }}>
                  <div style={{ fontWeight: 600, marginBottom: 6 }}>
                    {kid.avatar_emoji ? `${kid.avatar_emoji} ` : ""}{kid.display_name}
                  </div>
                  <div className="muted" style={{ lineHeight: 1.7 }}>
                    <div>✅ Chores: <strong>{chores}</strong></div>
                    <div>💰 Earned: <strong className="balance">{earned}</strong> {currencyName}</div>
                    <div>🛍️ Spent: <strong>{spent}</strong> {currencyName}</div>
                    <div>🔥 Streak peak: <strong>{peak}</strong> day{peak !== 1 ? "s" : ""}</div>
                  </div>
                </div>
              ))}
              {data.length === 0 && <p className="muted">No kids to report on.</p>}
            </div>
          )}
        </div>
      )}
      <ActivityHeatmap kids={kids} currencyName={currencyName} />
    </div>
  );
}
