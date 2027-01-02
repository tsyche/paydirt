import type { GoalTarget } from "./goalTarget";
import type { EarnedBadge } from "./badges";
import type { TraceGrant, TraceLedgerEntry } from "./grantTrace";
import { errorMessage } from "./errors";
import { timeBankCapMinutes, type DeliveryBatchItem, type DeliveryBatchResult } from "./timeBank";
import PocketBase from "pocketbase";
import { expiryForecast, expiryLapse } from "./scheduling";
import { Collections } from "./collections";
import { resumeRealtime as forceRealtimeResume, type RealtimeLike } from "./realtime";
import { choreLimit, limitWindowDays, limitWindowStart, type LimitWarning, type RecentAssignmentRow } from "./choreLimit";
import { localDateInstant, localDateKey, householdMonthRange, setHouseholdTimeZone } from "./dates";
import { activityQueryRange, bucketByDay, type ActivityDay, type ActivityRange } from "./activity";
import { screenCost, screenDescription, type ScreenPreset } from "./screenTime";
import type { ArchivedItem, ArchiveKind } from "./archives";
import { visibleHistoryPage, type HistoryPage, type ScreenGrantHistoryRow } from "./history";
import type {
  StreakHistoryEntry,
  ShoppingItem,
  Assignment,
  Broadcast,
  BroadcastReply,
  Chore,
  ChoreProposal,
  ChoreMessage,
  ChoreTemplate,
  CurrencyTransaction,
  Household,
  InboxItem,
  KudosAward,
  SavingsGoal,
  SpendRequest,
  TimeAsk,
  TimeAskDenial,
  TimeOfferSuggestion,
  TimeGrant,
  TimeRedemption,
  User,
} from "./types";

/**
 * Typed PayDirt client wrapping the PocketBase SDK. Both web and mobile
 * construct their own PocketBase instance (each platform stores auth
 * differently) and hand it to this class.
 */
/**
 * Household date keys as `{:s}`/`{:e}` filter values. They must be Dates: PocketBase
 * stores timestamps with a space, not "T", and compares them as text.
 */
function localDayBounds(start: string, end: string): { s: Date; e: Date } {
  return { s: new Date(localDateInstant(start)), e: new Date(localDateInstant(end)) };
}

export class PaydirtClient {
  readonly pb: PocketBase;
  private sessionRefresh: Promise<void> | null = null;
  private grantRefresh: Promise<{ changed: number; queued: number }> | null = null;

  constructor(urlOrClient: string | PocketBase) {
    this.pb =
      typeof urlOrClient === "string" ? new PocketBase(urlOrClient) : urlOrClient;
    // The SDK auto-cancels duplicate in-flight requests by key. With React
    // strict mode (dev) firing effects twice and our parallel dashboard loads,
    // that cancels legitimate requests — they surface as "cancelled" in the
    // network tab and can reject the load. We don't rely on dedup, so disable it.
    this.pb.autoCancellation(false);
  }

  // ── Auth ───────────────────────────────────────────────────────────────────

  async login(email: string, password: string): Promise<User> {
    try {
      const auth = await this.pb
        .collection(Collections.Users)
        .authWithPassword(email, password);
      return auth.record as unknown as User;
    } catch (e) {
      console.error("[PaydirtClient.login] Full error:", e);
      const error = e as Record<string, unknown> & { response?: Record<string, unknown> };
      const msg = (error?.response?.message as string) || (error?.message as string) || String(e) || "Auth failed";
      const status = (error?.status as string) || (error?.response?.status as string) || "";
      const fullMsg = `${msg}${status ? ` (${status})` : ""}`;
      console.error("[PaydirtClient.login] Throwing:", fullMsg);
      throw new Error(fullMsg);
    }
  }

  logout(): void {
    this.pb.authStore.clear();
  }

  // Refresh the persisted account as well as the token. Network/server failures
  // must not sign the family out; only an authentication rejection does that.
  refreshSession(): Promise<void> {
    if (this.sessionRefresh) return this.sessionRefresh;
    if (!this.pb.authStore.token || !this.currentUser) return Promise.resolve();
    const token = this.pb.authStore.token;
    // Refresh in an isolated store so a late response cannot undo logout or
    // overwrite a different account that signed in while the request ran.
    const refreshClient = new PocketBase(this.pb.baseURL);
    refreshClient.authStore.save(token, this.pb.authStore.record);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    this.sessionRefresh = refreshClient.collection(Collections.Users).authRefresh({ signal: controller.signal })
      .then((auth) => {
        if (this.pb.authStore.token === token) this.pb.authStore.save(auth.token, auth.record);
      })
      .catch((error: { status?: number }) => {
        if ((error.status === 401 || error.status === 403) && this.pb.authStore.token === token) {
          this.logout();
        }
      })
      .finally(() => { clearTimeout(timeout); this.sessionRefresh = null; });
    return this.sessionRefresh;
  }

  get currentUser(): User | null {
    return (this.pb.authStore.record as unknown as User) ?? null;
  }

  get isParent(): boolean {
    return this.currentUser?.role === "parent";
  }

  // ── Households ─────────────────────────────────────────────────────────────

  async getHousehold(id: string): Promise<Household> {
    const household = await this.pb.collection(Collections.Households).getOne<Household>(id);
    setHouseholdTimeZone(household.grant_timezone);
    return household;
  }

  /** Read-only estimate using the same oldest-first replay as scheduled expiry. */
  async previewExpiry(householdId: string, days: number) {
    if (!this.isParent || this.currentUser?.household !== householdId) throw new Error("Only household parents can preview expiry.");
    if (!Number.isFinite(days) || days < 0) throw new Error("Expiry days must be zero or greater.");
    const kids = await this.listChildren(householdId);
    const ledgers = await Promise.all(kids.map((kid) => days > 0 ? this.listTransactions(kid.id) : Promise.resolve([])));
    const now = new Date();
    return { days, asOf: now.toISOString(), children: kids.map((kid, i) => ({
      id: kid.id, display_name: kid.display_name,
      lapse: expiryLapse(ledgers[i]!.map((row) => ({ ...row, created: new Date(row.created.replace(" ", "T")) })), now, days, kid.balance).lapse,
    })) };
  }

  async updateHousehold(id: string, data: Partial<Household>): Promise<Household> {
    const household = await this.pb.collection(Collections.Households).update<Household>(id, data);
    setHouseholdTimeZone(household.grant_timezone);
    return household;
  }

  // ── Chores ──────────────────────────────────────────────────────────────────

  listChildren(householdId: string): Promise<User[]> {
    return this.pb.collection(Collections.Users).getFullList<User>({
      filter: this.pb.filter("household = {:hh} && role = 'child'", { hh: householdId }),
      sort: "display_name",
    });
  }

  listParents(householdId: string): Promise<User[]> {
    return this.pb.collection(Collections.Users).getFullList<User>({
      filter: this.pb.filter("household = {:hh} && role = 'parent'", { hh: householdId }),
      sort: "display_name",
    });
  }

  async createCoParent(
    email: string,
    displayName: string,
    password: string,
    ntfyTopic?: string,
  ): Promise<User> {
    const householdId = this.currentUser?.household;
    if (!householdId) throw new Error("Not logged in");
    return this.pb.collection(Collections.Users).create<User>({
      email,
      password,
      passwordConfirm: password,
      emailVisibility: false,
      display_name: displayName,
      role: "parent",
      household: householdId,
      ...(ntfyTopic ? { ntfy_topic: ntfyTopic } : {}),
    });
  }

  listChores(householdId: string): Promise<Chore[]> {
    return this.listChoresByActive(householdId, true);
  }

  listArchivedChores(householdId: string): Promise<Chore[]> {
    return this.listChoresByActive(householdId, false);
  }

  private listChoresByActive(householdId: string, active: boolean): Promise<Chore[]> {
    return this.pb.collection(Collections.Chores).getFullList<Chore>({
      filter: this.pb.filter("household = {:hh} && active = {:active}", { hh: householdId, active }),
      sort: "name,id",
    });
  }

  createChore(data: Partial<Chore>): Promise<Chore> {
    return this.pb.collection(Collections.Chores).create<Chore>(data);
  }

  updateChore(id: string, data: Partial<Chore>): Promise<Chore> {
    return this.pb.collection(Collections.Chores).update<Chore>(id, data);
  }

  /** Soft delete — keep history intact, drop it from active lists. */
  deactivateChore(id: string): Promise<Chore> {
    return this.pb.collection(Collections.Chores).update<Chore>(id, { active: false });
  }

  // ── Assignments ──────────────────────────────────────────────────────────────

  /** Assign a chore to one child. Call once per child for multi-kid chores. */
  assignChore(choreId: string, childId: string): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).create<Assignment>({
      chore: choreId,
      child: childId,
      status: "assigned",
    });
  }

  /**
   * Take one kid off a recurring chore: closes their unfinished occurrence and
   * stops new ones. Submitted work still waits for approval, and other kids
   * keep the chore. assignChore puts the kid back on.
   */
  unassignChore(choreId: string, childId: string): Promise<Chore> {
    return this.pb.send<Chore>(`/api/paydirt/chores/${encodeURIComponent(choreId)}/unassign`, {
      method: "POST", body: { child: childId },
    });
  }

  /**
   * Kids who already have this chore at or over its normal limit within the
   * window. Empty when the chore has no limit. Call before assigning and ask
   * the parent to confirm; assignChore itself never blocks.
   */
  async assignLimitWarnings(choreId: string, childIds: string[]): Promise<LimitWarning[]> {
    const chore = await this.pb.collection(Collections.Chores).getOne<Chore>(choreId);
    const max = choreLimit(chore);
    if (!max) return [];
    const windowDays = limitWindowDays(chore);
    const cutoff = limitWindowStart(chore);
    const out: LimitWarning[] = [];
    for (const childId of childIds) {
      const { totalItems } = await this.pb.collection(Collections.Assignments).getList(1, 1, {
        filter: this.pb.filter("chore = {:c} && child = {:k} && time_offer_bonus_minutes = 0 && status != 'closed' && created >= {:t}", {
          c: choreId,
          k: childId,
          t: cutoff,
        }),
        fields: "id",
      });
      if (totalItems >= max) out.push({ childId, count: totalItems, max, windowDays });
    }
    return out;
  }

  listAssignmentsForChild(childId: string): Promise<Assignment[]> {
    return this.pb.collection(Collections.Assignments).getFullList<Assignment>({
      filter: this.pb.filter("child = {:c}", { c: childId }),
      sort: "-created",
      expand: "chore",
    });
  }

  /** A kid's actionable list: everything except settled (approved/closed) items. */
  listActiveAssignmentsForChild(childId: string): Promise<Assignment[]> {
    return this.pb.collection(Collections.Assignments).getFullList<Assignment>({
      filter: this.pb.filter("child = {:c} && status != 'approved' && status != 'closed'", {
        c: childId,
      }),
      sort: "-created",
      expand: "chore",
    });
  }

  /** Every not-yet-settled assignment in the household (assigned, waiting on approval, or sent back). */
  listActiveAssignmentsForHousehold(householdId: string): Promise<Assignment[]> {
    return this.pb.collection(Collections.Assignments).getFullList<Assignment>({
      filter: this.pb.filter("chore.household = {:hh} && status != 'approved' && status != 'closed'", {
        hh: householdId,
      }),
      sort: "-created",
      expand: "chore",
    });
  }

  /**
   * Who holds each active recurring chore: every (chore, child) pair with a
   * non-bonus occurrence in any status, which is also how the daily scheduler
   * picks who gets the next one. Finished one-offs are left out on purpose, and
   * so are kids a parent took off the chore (unassignChore).
   */
  listAssignmentOwnersForHousehold(householdId: string): Promise<Pick<Assignment, "chore" | "child">[]> {
    return this.pb.collection(Collections.Assignments).getFullList<Pick<Assignment, "chore" | "child">>({
      filter: this.pb.filter("chore.household = {:hh} && chore.active = true && chore.type = 'recurring' && time_offer_bonus_minutes = 0 && chore.stopped_kids !~ child", {
        hh: householdId,
      }),
      fields: "chore,child",
    });
  }

  /** Non-closed assignments from the last 31 days (the longest limit window), for at-limit hints. */
  listRecentAssignmentsForHousehold(householdId: string): Promise<RecentAssignmentRow[]> {
    const since = new Date(Date.now() - 31 * 86400e3);
    return this.pb.collection(Collections.Assignments).getFullList<RecentAssignmentRow>({
      filter: this.pb.filter("chore.household = {:hh} && time_offer_bonus_minutes = 0 && status != 'closed' && created >= {:t}", { hh: householdId, t: since }),
      fields: "chore,child,created",
    });
  }

  /** A kid's approved history, newest first, capped (default 50). */
  async listApprovedHistory(childId: string, limit = 50, archiveUserId?: string): Promise<Assignment[]> {
    const hidden = new Set(await this.listArchivedIds("assignment", archiveUserId));
    const page = await visibleHistoryPage<Assignment>(async (after, count) => {
      const result = await this.pb.collection(Collections.Assignments).getList<Assignment>(1, count + 1, {
        filter: this.pb.filter("child = {:c} && status = 'approved'" +
          (after ? " && (approved_at < {:at} || (approved_at = {:at} && id < {:id}))" : ""),
          { c: childId, at: after?.approved_at || "", id: after?.id || "" }),
        sort: "-approved_at,-id", expand: "chore",
      });
      return { items: result.items.slice(0, count), hasMore: result.items.length > count };
    }, (item) => !hidden.has(item.id), undefined, limit);
    return page.items;
  }

  listPendingApprovals(householdId: string): Promise<Assignment[]> {
    return this.pb.collection(Collections.Assignments).getFullList<Assignment>({
      filter: this.pb.filter("status = 'completed' && chore.household = {:hh}", {
        hh: householdId,
      }),
      sort: "completed_at",
      expand: "chore,child",
    });
  }

  /** Resolve the viewable URL for an assignment's photo proof file, if any. */
  getPhotoUrl(assignment: Assignment): string {
    if (!assignment.photo) return "";
    return this.pb.files.getURL(assignment, assignment.photo);
  }

  /** Child marks a chore done. Optional photo proof (FormData on the platform side). */
  markComplete(assignmentId: string, photo?: Blob, timeChoice: "bank" | "use" = "bank", note = "", acceptPhotoHalfCredit = false): Promise<Assignment> {
    const data: Record<string, unknown> = {
      status: "completed",
      completed_at: new Date().toISOString(),
      time_choice: timeChoice,
      submission_note: note.trim(),
      needs_help: false,
    };
    if (photo) data.photo = photo;
    if (acceptPhotoHalfCredit) {
      data.photo_half_credit = true;
      data.photo = null;
    }
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, data);
  }

  getConversationAssignment(id: string): Promise<Assignment & { expand?: { chore?: Chore } }> {
    return this.pb.collection(Collections.Assignments).getOne(id, { expand: "chore" });
  }

  listChoreMessages(assignmentId: string, childId?: string): Promise<ChoreMessage[]> {
    return this.pb.collection(Collections.ChoreMessages).getFullList<ChoreMessage>({
      filter: this.pb.filter("assignment = {:id}" + (childId ? " && child = {:child}" : ""), { id: assignmentId, child: childId || "" }), sort: "sequence",
    });
  }

  sendChoreMessage(assignmentId: string, body: string, requestKey: string): Promise<{ id: string }> {
    return this.pb.send(`/api/paydirt/assignments/${encodeURIComponent(assignmentId)}/messages`, {
      method: "POST", body: { body, request_key: requestKey },
    });
  }

  async subscribeToConversation(assignmentId: string, onChange: () => void): Promise<() => void> {
    const stops = await Promise.all([
      this.pb.collection(Collections.ChoreMessages).subscribe("*", onChange, { filter: this.pb.filter("assignment = {:id}", { id: assignmentId }) }),
      this.pb.collection(Collections.Assignments).subscribe(assignmentId, onChange),
    ]);
    return () => { for (const stop of stops) void stop(); };
  }

  setHelpRequested(assignmentId: string, requested: boolean): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, { needs_help: requested });
  }

  startChoreTimer(assignmentId: string): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      timer_started_at: new Date().toISOString(),
    });
  }

  /** Parent approval — the hook creates the earn transaction and bumps balance. */
  approveAssignment(assignmentId: string, creditPercent = 100, comment?: string, photos?: FormData): Promise<Assignment> {
    if (photos) {
      photos.set("reason", comment?.trim() ?? "");
      photos.set("credit_percent", String(creditPercent));
      return this.pb.send<Assignment>(`/api/paydirt/assignments/${encodeURIComponent(assignmentId)}/approve-with-photos`, {
        method: "POST", body: photos,
      });
    }
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      status: "approved",
      credit_percent: creditPercent,
      approved_at: new Date().toISOString(),
      needs_help: false,
      ...(comment !== undefined ? { approval_comment: comment.trim() } : {}),
    });
  }

  rejectAssignment(assignmentId: string, message?: string, photos?: FormData): Promise<Assignment> {
    if (photos) {
      photos.append("reason", message ?? "");
      return this.pb.send<Assignment>(`/api/paydirt/assignments/${encodeURIComponent(assignmentId)}/reject-with-photos`, {
        method: "POST", body: photos,
      });
    }
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      status: "rejected",
      rejection_message: message ?? "",
    });
  }

  async denialPhotoUrls(message: ChoreMessage): Promise<string[]> {
    if (!message.denial_photos?.length) return [];
    const token = await this.pb.files.getToken({ requestKey: null });
    return message.denial_photos.map((name) => this.pb.files.getURL({ collectionName: "chore_messages", id: message.id }, name, { token }));
  }

  /** Kid replies to a rejection; parents get notified by the hook. */
  respondToRejection(assignmentId: string, message: string): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      kid_response: message,
    });
  }

  /** Parent reacts to an approved chore with an emoji; the kid gets pinged. */
  reactToAssignment(assignmentId: string, emoji: string): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      reaction: emoji,
    });
  }

  /** Kid sets a one-shot reminder; the cron fires and clears it. */
  setKidReminder(assignmentId: string, when: Date): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      kid_reminder_at: when.toISOString(),
    });
  }

  // ── Swaps ────────────────────────────────────────────────────────────────────

  /** Kid offers their assignment to a sibling (guard validates the target). */
  offerSwap(assignmentId: string, siblingId: string): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      swap_to: siblingId,
    });
  }

  /** The swap target takes over (accept) or passes (decline). */
  respondToSwap(assignment: Assignment, myId: string, accept: boolean): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignment.id, {
      child: accept ? myId : assignment.child,
      swap_to: "",
    });
  }

  /** Swap offers waiting on this kid's answer. */
  listIncomingSwaps(childId: string): Promise<Assignment[]> {
    return this.pb.collection(Collections.Assignments).getFullList<Assignment>({
      filter: this.pb.filter("swap_to = {:c} && status = 'assigned'", { c: childId }),
      sort: "-created",
      expand: "chore,child",
    });
  }

  // ── Races ────────────────────────────────────────────────────────────────────

  /** Assign a race chore to several kids at once; first approval wins. */
  async startRace(choreId: string, kidIds: string[]): Promise<Assignment[]> {
    const out: Assignment[] = [];
    for (const kidId of kidIds) {
      out.push(await this.assignChore(choreId, kidId));
    }
    return out;
  }

  // ── Currency ─────────────────────────────────────────────────────────────────

  async getBalance(userId: string): Promise<number> {
    const user = await this.pb.collection(Collections.Users).getOne<User>(userId);
    return user.balance;
  }

  sendGrit(recipient: string, amount: number, requestKey: string): Promise<{ id: string }> {
    return this.pb.send("/api/paydirt/grit-transfers", {
      method: "POST", body: { recipient, amount, request_key: requestKey }, requestKey: null,
    });
  }

  async listGritTransfers(userId: string): Promise<CurrencyTransaction[]> {
    const page = await this.pb.collection(Collections.CurrencyTransactions).getList<CurrencyTransaction>(1, 10, {
      filter: this.pb.filter("user = {:user} && type = 'transfer'", { user: userId }),
      sort: "-created",
    });
    return page.items;
  }

  listTransactions(userId: string): Promise<CurrencyTransaction[]> {
    return this.pb.collection(Collections.CurrencyTransactions).getFullList<CurrencyTransaction>({
      filter: this.pb.filter("user = {:u}", { u: userId }),
      sort: "-created",
    });
  }

  async getExpiringGrit(child: Pick<User, "id" | "balance">, household: Household): Promise<number> {
    const days = household.expiry_days ?? 0;
    if (household.paused || days <= 0) return 0;
    const now = new Date();
    const start = Date.parse(localDateKey(now));
    const rows = (await this.listTransactions(child.id)).map((row) => ({
      ...row, created: new Date(row.created.replace(" ", "T")),
    }));
    return expiryForecast(rows, now, days, child.balance)
      .filter((lot) => Date.parse(localDateKey(lot.expires)) - start <= 7 * 86400_000)
      .reduce((total, lot) => total + lot.amount, 0);
  }

  /** Transactions for a given calendar month (year/month are 1-based). */
  listTransactionsForMonth(userId: string, year: number, month: number): Promise<CurrencyTransaction[]> {
    const { start, end } = householdMonthRange(year, month);
    return this.pb.collection(Collections.CurrencyTransactions).getFullList<CurrencyTransaction>({
      filter: this.pb.filter("user = {:u} && created >= {:s} && created < {:e}", { u: userId, s: new Date(start), e: new Date(end) }),
      sort: "-created",
    });
  }

  /** Ledger rows for several kids in one calendar month, newest first (for the "All kids" ledger view). */
  async listTransactionsForMonthMulti(userIds: string[], year: number, month: number): Promise<CurrencyTransaction[]> {
    const lists = await Promise.all(userIds.map((id) => this.listTransactionsForMonth(id, year, month)));
    return lists.flat().sort((a, b) => b.created.localeCompare(a.created));
  }

  /** Approved assignments for a given calendar month (year/month are 1-based). */
  listApprovedAssignmentsForMonth(childId: string, year: number, month: number): Promise<Assignment[]> {
    const { start, end } = householdMonthRange(year, month);
    return this.pb.collection(Collections.Assignments).getFullList<Assignment>({
      filter: this.pb.filter(
        "child = {:c} && status = 'approved' && approved_at >= {:s} && approved_at < {:e}",
        { c: childId, s: new Date(start), e: new Date(end) }
      ),
      sort: "-approved_at",
      expand: "chore",
    });
  }

  /** Ledger rows for several kids in [start, end) (YYYY-MM-DD local dates), for the overview. */
  async listTransactionsInRange(userIds: string[], start: string, end: string): Promise<CurrencyTransaction[]> {
    const range = localDayBounds(start, end);
    const lists = await Promise.all(
      userIds.map((id) =>
        this.pb.collection(Collections.CurrencyTransactions).getFullList<CurrencyTransaction>({
          filter: this.pb.filter("user = {:u} && created >= {:s} && created < {:e}", { u: id, ...range }),
          sort: "-created",
        }),
      ),
    );
    return lists.flat();
  }

  /** Approved assignments (chore expanded) for several kids in [start, end), for the overview. */
  async listApprovedInRange(childIds: string[], start: string, end: string): Promise<Assignment[]> {
    const range = localDayBounds(start, end);
    const lists = await Promise.all(
      childIds.map((id) =>
        this.pb.collection(Collections.Assignments).getFullList<Assignment>({
          filter: this.pb.filter(
            "child = {:c} && status = 'approved' && approved_at >= {:s} && approved_at < {:e}",
            { c: id, ...range },
          ),
          expand: "chore",
        }),
      ),
    );
    return lists.flat();
  }

  /** Calendar data includes only current approvals and their posted Grit. */
  async getActivityDays(childIds: readonly string[], range: ActivityRange) {
    const user = this.currentUser;
    const ids = user?.role === "child" ? [user.id] : [...new Set(childIds)];
    const { start, end } = activityQueryRange(range);
    const results = await Promise.all(ids.map(async (child) => {
      const parameters = { child, start, end };
      return Promise.all([
        this.pb.collection(Collections.Assignments).getFullList<Assignment>({
          filter: this.pb.filter(
            "child = {:child} && status = 'approved' && approved_at >= {:start} && approved_at < {:end}",
            parameters,
          ),
          fields: "id,child,approved_at",
        }),
        this.pb.collection(Collections.CurrencyTransactions).getFullList<CurrencyTransaction>({
          filter: this.pb.filter(
            "user = {:child} && related_assignment.status = 'approved' && related_assignment.approved_at >= {:start} && related_assignment.approved_at < {:end}",
            parameters,
          ),
          fields: "id,user,related_assignment,amount",
        }),
      ]);
    }));
    return bucketByDay(results.flatMap(([assignments]) => assignments), results.flatMap(([, transactions]) => transactions), range);
  }

  async getSiblingActivityDays(childId: string, range: ActivityRange) {
    return this.pb.send<ActivityDay[]>(`/api/paydirt/sibling-activity/${encodeURIComponent(childId)}`, {
      query: range,
      requestKey: null,
    });
  }

  /** Approved spend requests resolved in [start, end) for several kids, for the overview's screen-vs-goods split. */
  async listSpendRequestsInRange(childIds: string[], start: string, end: string): Promise<SpendRequest[]> {
    const range = localDayBounds(start, end);
    const lists = await Promise.all(
      childIds.map((id) =>
        this.pb.collection(Collections.SpendRequests).getFullList<SpendRequest>({
          filter: this.pb.filter(
            "child = {:c} && status = 'approved' && resolved_at >= {:s} && resolved_at < {:e}",
            { c: id, ...range },
          ),
        }),
      ),
    );
    return lists.flat();
  }

  /** Parent-only subjective "Great work" award. The server creates its ledger row. */
  async giveKudos(childId: string, bucks: number, reason = "", minutes = 0, requestKey = ""): Promise<KudosAward> {
    const parent = this.currentUser;
    if (!parent) throw new Error("Not logged in");
    const awards = this.pb.collection(Collections.Kudos);
    const note = reason.trim();
    try {
      return await awards.create<KudosAward>({
        household: parent.household, child: childId, given_by: parent.id, bucks, reason: note,
        ...(minutes ? { minutes } : {}), ...(requestKey ? { request_key: requestKey } : {}),
      });
    } catch (error) {
      if (!requestKey) throw error;
      const result = await awards.getList<KudosAward>(1, 1, {
        filter: this.pb.filter("given_by = {:p} && request_key = {:k}", { p: parent.id, k: requestKey }),
      }).catch(() => null);
      const previous = result?.items[0];
      if (!previous) throw error;
      if (previous.child !== childId || previous.bucks !== bucks || (previous.minutes || 0) !== minutes || (previous.reason || "") !== note) {
        throw new Error("This Kudos was already sent with different details. Reopen the form to give another.");
      }
      return previous;
    }
  }

  deductSavedTime(childId: string, minutes: number, reason: string, requestKey: string): Promise<{ ok: true }> {
    return this.pb.send(`/api/paydirt/time-bank/deduct/${encodeURIComponent(childId)}`, {
      method: "POST", body: { minutes, reason: reason.trim(), request_key: requestKey },
    });
  }

  listShoppingItems(previewChildId?: string): Promise<ShoppingItem[]> {
    if (this.isParent && !previewChildId) {
      return this.pb.collection(Collections.ShoppingItems).getFullList<ShoppingItem>({
        sort: "-updated", expand: "requested_by", requestKey: null,
      });
    }
    return this.pb.send<ShoppingItem[]>("/api/paydirt/shopping-items/mine", { requestKey: null, query: { child: previewChildId } });
  }

  subscribeToShoppingList(refresh: () => void): Promise<() => void> {
    return this.pb.collection(Collections.ShoppingItems).subscribe("*", refresh);
  }

  requestShoppingItem(name: string): Promise<{ id: string }> {
    return this.pb.send("/api/paydirt/shopping-items", { method: "POST", body: { name }, requestKey: null });
  }

  resolveShoppingItem(id: string, status: "bought" | "dismissed"): Promise<{ ok: boolean }> {
    return this.pb.send(`/api/paydirt/shopping-items/${encodeURIComponent(id)}/resolve`, {
      method: "POST", body: { status }, requestKey: null,
    });
  }

  listEarnedBadges(childId: string): Promise<EarnedBadge[]> {
    return this.pb.collection("earned_badges").getFullList<EarnedBadge>({
      filter: this.pb.filter("child = {:child}", { child: childId }),
    });
  }

  /** All-time approved chore total, uncapped (history lists are capped, so badge stats must not use their length). */
  async countApprovedChores(childId: string): Promise<number> {
    const page = await this.pb.collection(Collections.Assignments).getList(1, 1, {
      filter: this.pb.filter("child = {:c} && status = 'approved'", { c: childId }), fields: "id",
    });
    return page.totalItems;
  }

  /** Everything a parent-side badge count needs for one kid: approved total, earned rows and kudos count. */
  async getBadgeInputs(childId: string): Promise<{ approvedCount: number; earned: EarnedBadge[]; kudosCount: number }> {
    const [approved, earned, kudos] = await Promise.all([
      this.countApprovedChores(childId),
      this.listEarnedBadges(childId),
      this.listKudosForChild(childId),
    ]);
    return { approvedCount: approved, earned, kudosCount: kudos.length };
  }

  listStreakHistory(childId: string): Promise<StreakHistoryEntry[]> {
    return this.pb.collection("streak_history").getFullList<StreakHistoryEntry>({
      filter: this.pb.filter("child = {:child}", { child: childId }),
      sort: "-first_day",
    });
  }

  /** A kid's private kudos history, newest first. */
  listKudosForChild(childId: string): Promise<KudosAward[]> {
    return this.pb.collection(Collections.Kudos).getFullList<KudosAward>({
      filter: this.pb.filter("child = {:c}", { c: childId }),
      sort: "-created",
    });
  }

  /** Acknowledges a celebration once; the server stamps the actual time. */
  markKudosSeen(id: string): Promise<KudosAward> {
    return this.pb.collection(Collections.Kudos).update<KudosAward>(id, {
      seen_at: new Date().toISOString(),
    });
  }

  /** Parent grants or docks parentBucks outside of chores. */
  adjustBalance(userId: string, amount: number, reason: string): Promise<CurrencyTransaction> {
    return this.pb.collection(Collections.CurrencyTransactions).create<CurrencyTransaction>({
      user: userId,
      amount,
      type: "manual_adjustment",
      reason,
    });
  }

  /**
   * Undo an approval by moving the assignment back to "completed". A server
   * hook writes the compensating negative ledger entry, so the balance and
   * the assignment status can't drift apart (and a double-undo is impossible —
   * the second attempt finds the status already changed).
   */
  undoApproval(assignmentId: string): Promise<Assignment> {
    return this.pb.collection(Collections.Assignments).update<Assignment>(assignmentId, {
      status: "completed",
      approved_at: "",
    });
  }

  /** Returns the N most recently approved assignments in a household, newest first. */
  async listRecentlyApproved(householdId: string, limit = 8): Promise<Assignment[]> {
    const result = await this.pb
      .collection(Collections.Assignments)
      .getList<Assignment>(1, limit, {
        filter: this.pb.filter("status = 'approved' && chore.household = {:hh}", {
          hh: householdId,
        }),
        sort: "-approved_at",
        expand: "chore,child",
      });
    return result.items;
  }

  async listApprovedHistoryPage(householdId: string, after?: Assignment, limit = 5): Promise<HistoryPage<Assignment>> {
    const hidden = new Set(await this.listArchivedIds("assignment"));
    return visibleHistoryPage((cursor, count) => this.rawApprovedHistoryPage(householdId, cursor, count),
      (item) => !hidden.has(item.id), after, limit);
  }

  async listScreenGrantHistoryPage(householdId: string, after?: ScreenGrantHistoryRow, limit = 5): Promise<HistoryPage<ScreenGrantHistoryRow>> {
    const [bonuses, purchases] = await Promise.all([this.listArchivedIds("time_grant"), this.listArchivedIds("spend_request")]);
    const hidden = new Set([...bonuses.map((id) => "bonus:" + id), ...purchases.map((id) => "purchase:" + id)]);
    return visibleHistoryPage((cursor, count) => this.rawScreenGrantHistoryPage(householdId, cursor, count),
      (item) => !hidden.has((item.bonus ? "bonus:" : "purchase:") + item.id), after, limit);
  }

  /** Keyset paging: five initially, then ten per request, including timestamp ties. */
  private async rawApprovedHistoryPage(
    householdId: string, after?: Assignment, limit = 5,
  ): Promise<HistoryPage<Assignment>> {
    const result = await this.pb.collection(Collections.Assignments).getList<Assignment>(1, limit + 1, {
      filter: this.pb.filter(
        "status = 'approved' && chore.household = {:hh}" +
        (after ? " && (approved_at < {:at} || (approved_at = {:at} && id < {:id}))" : ""),
        { hh: householdId, at: after?.approved_at || "", id: after?.id || "" },
      ),
      sort: "-approved_at,-id", expand: "chore,child",
    });
    return { items: result.items.slice(0, limit), hasMore: result.items.length > limit };
  }

  /** One chronological feed across completed purchases and bonus grants. */
  private async rawScreenGrantHistoryPage(
    householdId: string, after?: ScreenGrantHistoryRow, limit = 5,
  ): Promise<HistoryPage<ScreenGrantHistoryRow>> {
    const batches = await Promise.all([false, true].map(async (bonus) => {
      // Purchases sort ahead of bonuses if both timestamp and ID happen to tie.
      const comparison = bonus && after && !after.bonus ? "<=" : "<";
      const result = await this.pb.collection(bonus ? Collections.TimeGrants : Collections.SpendRequests)
        .getList<SpendRequest | TimeGrant>(1, limit + 1, {
          filter: this.pb.filter(
            "child.household = {:hh} && (grant_status = 'granted' || grant_status = 'manual_done')" +
            (bonus ? "" : " && status = 'approved' && screen_minutes > 0") +
            (after ? ` && (updated < {:at} || (updated = {:at} && id ${comparison} {:id}))` : ""),
            { hh: householdId, at: after?.updated || "", id: after?.id || "" },
          ),
          sort: "-updated,-id", expand: "child",
        });
      return result.items.map((row) => ({ ...row, bonus })) as ScreenGrantHistoryRow[];
    }));
    const rows = batches.flat().sort((a, b) =>
      b.updated.localeCompare(a.updated) || b.id.localeCompare(a.id) || Number(a.bonus) - Number(b.bonus));
    return { items: rows.slice(0, limit), hasMore: rows.length > limit };
  }

  // ── Spend requests ───────────────────────────────────────────────────────────

  submitSpendRequest(
    childId: string,
    amount: number,
    description: string,
  ): Promise<SpendRequest> {
    return this.pb.collection(Collections.SpendRequests).create<SpendRequest>({
      child: childId,
      amount,
      description,
      status: "pending",
    });
  }

  /** Screen-time request; the server prices it (amount sent is a preview only). */
  submitScreenTimeRequest(childId: string, minutes: ScreenPreset, rate: number): Promise<SpendRequest> {
    return this.pb.collection(Collections.SpendRequests).create<SpendRequest>({
      child: childId,
      amount: screenCost(minutes, rate),
      description: screenDescription(minutes),
      screen_minutes: minutes,
      status: "pending",
    });
  }

  listSpendRequestsForChild(childId: string): Promise<SpendRequest[]> {
    return this.pb.collection(Collections.SpendRequests).getFullList<SpendRequest>({
      filter: this.pb.filter("child = {:c}", { c: childId }),
      sort: "-created",
      requestKey: null,
    });
  }

  listPendingSpendRequests(householdId: string): Promise<SpendRequest[]> {
    return this.pb.collection(Collections.SpendRequests).getFullList<SpendRequest>({
      filter: this.pb.filter("status = 'pending' && child.household = {:hh}", {
        hh: householdId,
      }),
      sort: "created",
      expand: "child",
    });
  }

  listSpendRequestsNeedingAction(householdId: string): Promise<SpendRequest[]> {
    return this.pb.collection(Collections.SpendRequests).getFullList<SpendRequest>({
      filter: this.pb.filter("child.household = {:hh} && (status = 'pending' || (status = 'approved' && screen_minutes = 0 && fulfilled_at = ''))", { hh: householdId }),
      sort: "created",
      expand: "child",
    });
  }

  confirmSpendFulfillment(id: string): Promise<{ fulfilled: boolean }> {
    return this.pb.send(`/api/paydirt/spend-requests/${encodeURIComponent(id)}/fulfill`, { method: "POST" });
  }

  /** Outstanding manual/queued grants plus the latest completed grants. */
  async listScreenTimeGrants(householdId: string, historyLimit = 10): Promise<SpendRequest[]> {
    const options = {
      sort: "-resolved_at",
      expand: "child",
    };
    const scope = "status = 'approved' && screen_minutes > 0 && child.household = {:hh}";
    const [outstanding, recent] = await Promise.all([
      this.pb.collection(Collections.SpendRequests).getFullList<SpendRequest>({
        ...options,
        filter: this.pb.filter(`${scope} && (grant_status = 'queued' || grant_status = 'manual')`, { hh: householdId }),
      }),
      historyLimit ? this.pb.collection(Collections.SpendRequests).getList<SpendRequest>(1, historyLimit, {
        ...options,
        filter: this.pb.filter(`${scope} && (grant_status = 'granted' || grant_status = 'manual_done')`, { hh: householdId }),
      }) : Promise.resolve({ items: [] }),
    ]);
    return [...outstanding, ...recent.items];
  }

  /** Bonus minutes from approved chores: outstanding first, then the latest completed. */
  async listBonusGrants(householdId: string, historyLimit = 10): Promise<TimeGrant[]> {
    const options = { sort: "-created", expand: "child" };
    const scope = "child.household = {:hh}";
    const [outstanding, recent] = await Promise.all([
      this.pb.collection(Collections.TimeGrants).getFullList<TimeGrant>({
        ...options,
        filter: this.pb.filter(`${scope} && (grant_status = 'queued' || grant_status = 'manual')`, { hh: householdId }),
      }),
      historyLimit ? this.pb.collection(Collections.TimeGrants).getList<TimeGrant>(1, historyLimit, {
        ...options,
        filter: this.pb.filter(`${scope} && (grant_status = 'granted' || grant_status = 'manual_done')`, { hh: householdId }),
      }) : Promise.resolve({ items: [] }),
    ]);
    return [...outstanding, ...recent.items];
  }

  deliverGrantNow(collection: "time_grants" | "spend_requests", id: string): Promise<{ id: string }> {
    return this.pb.send(`/api/paydirt/grants/${collection}/${encodeURIComponent(id)}/deliver-now`, { method: "POST" });
  }

  async deliverTimeGrantBatch(items: DeliveryBatchItem[]): Promise<DeliveryBatchResult[]> {
    const results: DeliveryBatchResult[] = [];
    for (const { id, minutes, created } of items) {
      try {
        await this.deliverGrantNow("time_grants", id);
        results.push({ id, minutes, created });
      } catch (error) {
        results.push({ id, minutes, created, error: errorMessage(error) });
      }
    }
    return results;
  }

  /** Server-computed delivery window for today; "" or "all" means unrestricted. */
  getDeliveryWindow(childId: string): Promise<{ open: boolean; window: string; next: string; validUntil: string; nextAt?: string; temporaryUntil?: string }> {
    return this.pb.send(`/api/paydirt/grants/window/${encodeURIComponent(childId)}`, { method: "GET" });
  }

  setTemporaryDeliveryWindow(childId: string, minutes: number): Promise<{ until: string }> {
    return this.pb.send(`/api/paydirt/grants/window/${encodeURIComponent(childId)}/temporary`, {
      method: "POST", body: { minutes },
    });
  }

  confirmBonusGrant(id: string): Promise<TimeGrant> {
    return this.pb.collection(Collections.TimeGrants).update<TimeGrant>(id, { grant_status: "manual_done" });
  }

  listTimeAsks(child: string, limit = 1): Promise<TimeAsk[]> {
    return this.pb.collection(Collections.TimeAsks).getList<TimeAsk>(1, limit, {
      filter: this.pb.filter("child = {:child}", { child }),
      sort: "-updated,-id",
    }).then((page) => page.items);
  }

  async listCurrentTimeAsks(child: string): Promise<TimeAsk[]> {
    const [pending, latest] = await Promise.all([
      this.pb.collection(Collections.TimeAsks).getList<TimeAsk>(1, 1, {
        filter: this.pb.filter("child = {:child} && status = 'pending'", { child }),
      }).then((page) => page.items),
      this.listTimeAsks(child),
    ]);
    return [...pending, ...latest.filter((row) => row.id !== pending[0]?.id)];
  }

  listPendingTimeAsks(household: string): Promise<TimeAsk[]> {
    return this.pb.collection(Collections.TimeAsks).getFullList<TimeAsk>({
      filter: this.pb.filter("household = {:household} && status = 'pending'", { household }),
      sort: "created,id",
    });
  }

  subscribeToTimeAsks(child: string, onChange: () => void): Promise<() => Promise<void>> {
    return this.pb.collection(Collections.TimeAsks).subscribe("*", onChange, {
      filter: this.pb.filter("child = {:child}", { child }),
    });
  }

  askForTime(note?: string): Promise<TimeAsk> {
    return this.pb.send("/api/paydirt/time-asks", { method: "POST", body: { note } });
  }

  getTimeOfferSuggestions(child: string): Promise<TimeOfferSuggestion[]> {
    return this.pb.send(`/api/paydirt/time-asks/suggestions/${encodeURIComponent(child)}`, { method: "GET" });
  }

  offerTimeChore(id: string, chore: string, minutes: number): Promise<TimeAsk> {
    return this.pb.send(`/api/paydirt/time-asks/${encodeURIComponent(id)}/offer`, { method: "POST", body: { chore, minutes } });
  }

  denyTimeAsk(id: string, reason: TimeAskDenial): Promise<TimeAsk> {
    return this.pb.send(`/api/paydirt/time-asks/${encodeURIComponent(id)}/deny`, { method: "POST", body: { reason } });
  }

  nudgeTimeChore(child: string, chore: string, minutes: number): Promise<TimeAsk> {
    return this.pb.send("/api/paydirt/time-asks/nudge", { method: "POST", body: { child, chore, minutes } });
  }

  /** Stable requestKey lets a failed network response be retried without paying twice. */
  async giveBonusMinutes(childId: string, minutes: number, reason: string, requestKey: string): Promise<TimeGrant> {
    const parent = this.currentUser;
    if (!parent || parent.role !== "parent") throw new Error("Only parents can give bonus time");
    try {
      return await this.pb.collection(Collections.TimeGrants).create<TimeGrant>({
        child: childId, minutes, description: reason.trim(), request_key: requestKey,
      });
    } catch (error) {
      const existing = await this.pb.collection(Collections.TimeGrants).getList<TimeGrant>(1, 1, {
        filter: this.pb.filter("given_by = {:p} && request_key = {:k}", { p: parent.id, k: requestKey }),
      });
      if (existing.items[0]) {
        const previous = existing.items[0];
        if (previous.child !== childId || previous.minutes !== minutes ||
            previous.description !== (reason.trim() || "Parent bonus time")) {
          throw new Error("This bonus was already submitted with different details. Refresh before giving another bonus.");
        }
        return previous;
      }
      throw error;
    }
  }

  /** Import only this household/member's completed receipts; never dispatch jobs. */
  refreshGrantResults(): Promise<{ changed: number; queued: number }> {
    if (!this.grantRefresh) {
      this.grantRefresh = this.pb.send<{ changed: number; queued: number }>("/api/paydirt/grants/refresh", { method: "POST" })
        .finally(() => { this.grantRefresh = null; });
    }
    return this.grantRefresh;
  }

  async getTimeBank(childId: string, includeApproval = false) {
    const householdId = this.currentUser?.household;
    const [ledger, grants, purchases, household] = await Promise.all([
      this.pb.collection(Collections.TimeLedger).getFullList<TraceLedgerEntry>({ filter: this.pb.filter("child = {:c}", { c: childId }), sort: "-created,-id", requestKey: null, expand: includeApproval ? "assignment.chore" : undefined }),
      this.pb.collection(Collections.TimeGrants).getFullList<TraceGrant>({ filter: this.pb.filter("child = {:c}", { c: childId }), sort: "-created,-id", requestKey: null, expand: includeApproval ? "assignment.chore" : undefined }),
      this.listSpendRequestsForChild(childId),
      householdId ? this.pb.collection(Collections.Households).getOne<Household>(householdId, { fields: "time_bank_cap_minutes", requestKey: null }) : null,
    ]);
    return { ledger, grants, purchases, limit: timeBankCapMinutes(household?.time_bank_cap_minutes) };
  }

  redeemSavedTime(minutes: number, requestKey: string, allowQueue = false): Promise<{ id: string }> {
    return this.pb.send("/api/paydirt/time-bank/redeem", { method: "POST", body: { minutes, request_key: requestKey, allow_queue: allowQueue } });
  }

  cancelSavedTime(redemptionId: string): Promise<unknown> {
    return this.pb.send(`/api/paydirt/time-bank/cancel/${encodeURIComponent(redemptionId)}`, { method: "POST" });
  }

  getTimeRedemption(id: string): Promise<TimeRedemption> {
    return this.pb.collection(Collections.TimeRedemptions).getOne<TimeRedemption>(id);
  }

  listQueuedGrantsForChild(childId: string): Promise<TimeGrant[]> {
    return this.pb.collection(Collections.TimeGrants).getFullList<TimeGrant>({
      filter: this.pb.filter("child = {:child} && grant_status = 'queued'", { child: childId }),
      sort: "created",
    });
  }

  confirmManualGrant(id: string): Promise<SpendRequest> {
    return this.pb.collection(Collections.SpendRequests).update<SpendRequest>(id, {
      grant_status: "manual_done",
    });
  }

  /** Approval — the hook validates balance and creates the spend transaction. */
  approveSpendRequest(id: string, resolvedBy: string): Promise<SpendRequest> {
    return this.pb.collection(Collections.SpendRequests).update<SpendRequest>(id, {
      status: "approved",
      resolved_at: new Date().toISOString(),
      resolved_by: resolvedBy,
    });
  }

  denySpendRequest(id: string, resolvedBy: string, declineReason = ""): Promise<SpendRequest> {
    return this.pb.collection(Collections.SpendRequests).update<SpendRequest>(id, {
      status: "denied",
      resolved_at: new Date().toISOString(),
      resolved_by: resolvedBy,
      decline_reason: declineReason,
    });
  }

  // ── Savings goals ────────────────────────────────────────────────────────────

  listGoals(childId: string): Promise<SavingsGoal[]> {
    return this.pb.collection(Collections.SavingsGoals).getFullList<SavingsGoal>({
      filter: this.pb.filter("child = {:c}", { c: childId }),
      sort: "achieved,target",
    });
  }

  createGoal(
    childId: string,
    name: string,
    target: number | GoalTarget,
    autoSavePercent?: number,
    details?: string,
  ): Promise<SavingsGoal> {
    return this.pb.collection(Collections.SavingsGoals).create<SavingsGoal>({
      child: childId,
      name,
      ...(typeof target === "number" ? { target } : target),
      achieved: false,
      auto_save_percent: autoSavePercent ?? 0,
      ...(details?.trim() ? { details: details.trim() } : {}),
    });
  }

  updateGoal(goalId: string, name: string, details: string, target?: GoalTarget): Promise<SavingsGoal> {
    return this.pb.collection(Collections.SavingsGoals).update<SavingsGoal>(goalId, {
      name,
      details: details.trim(),
      ...target,
    });
  }

  deleteGoal(goalId: string): Promise<boolean> {
    return this.pb.collection(Collections.SavingsGoals).delete(goalId);
  }

  // ── Chore proposals ──────────────────────────────────────────────────────────

  proposeChore(
    householdId: string,
    childId: string,
    name: string,
    rewardRequested: number,
    description?: string,
  ): Promise<ChoreProposal> {
    return this.pb.collection(Collections.ChoreProposals).create<ChoreProposal>({
      household: householdId,
      child: childId,
      name,
      description: description ?? "",
      reward_requested: rewardRequested,
      status: "pending",
    });
  }

  listPendingProposals(householdId: string): Promise<ChoreProposal[]> {
    return this.pb.collection(Collections.ChoreProposals).getFullList<ChoreProposal>({
      filter: this.pb.filter("household = {:hh} && status = 'pending'", { hh: householdId }),
      sort: "created",
      expand: "child",
    });
  }

  /**
   * Parent accepts a proposal: creates the real chore (at the parent's chosen
   * reward), assigns it to the proposing kid, and marks the proposal approved.
   */
  async approveProposal(
    proposal: ChoreProposal,
    parentId: string,
    reward = proposal.reward_requested,
    choreId?: string,
  ): Promise<Chore> {
    const chore = choreId
      ? await this.pb.collection(Collections.Chores).getOne<Chore>(choreId)
      : await this.createChore({
        household: proposal.household,
        name: proposal.name,
        description: proposal.description,
        reward,
        type: "oneoff",
        created_by: parentId,
        active: true,
      });
    await this.assignChore(chore.id, proposal.child);
    await this.pb.collection(Collections.ChoreProposals).update(proposal.id, {
      status: "approved",
      added_chore: chore.id,
      resolved_by: parentId,
    });
    return chore;
  }

  declineProposal(proposalId: string, parentId: string, declineReason = ""): Promise<ChoreProposal> {
    return this.pb.collection(Collections.ChoreProposals).update<ChoreProposal>(proposalId, {
      status: "declined",
      resolved_by: parentId,
      decline_reason: declineReason,
    });
  }

  // ── Chore Templates ──────────────────────────────────────────────────────────

  listTemplates(householdId: string): Promise<ChoreTemplate[]> {
    return this.pb.collection(Collections.ChoreTemplates).getFullList<ChoreTemplate>({
      filter: this.pb.filter("household = {:hh}", { hh: householdId }),
      sort: "name",
    });
  }

  createTemplate(data: Partial<ChoreTemplate>): Promise<ChoreTemplate> {
    return this.pb.collection(Collections.ChoreTemplates).create<ChoreTemplate>(data);
  }

  deleteTemplate(id: string): Promise<boolean> {
    return this.pb.collection(Collections.ChoreTemplates).delete(id);
  }

  // ── Broadcasts ───────────────────────────────────────────────────────────────

  /** Parent sends a one-liner to every kid in the household (ntfy hook delivers it). */
  sendBroadcast(householdId: string, senderId: string, message: string): Promise<Broadcast> {
    return this.pb.collection(Collections.Broadcasts).create<Broadcast>({
      household: householdId,
      sender: senderId,
      message,
    });
  }

  /** Kid sends a canned reply to a broadcast (one per kid per broadcast; parents are pushed). */
  sendBroadcastReply(broadcastId: string, childId: string, code: string): Promise<BroadcastReply> {
    return this.pb.collection(Collections.BroadcastReplies).create<BroadcastReply>({
      broadcast: broadcastId,
      child: childId,
      code,
    });
  }

  /** A kid's own replies, so the UI can show what they already answered. */
  async listBroadcastReplies(childId: string): Promise<BroadcastReply[]> {
    return this.pb.collection(Collections.BroadcastReplies).getFullList<BroadcastReply>({
      filter: this.pb.filter("child = {:c}", { c: childId }),
      sort: "-created",
    });
  }

  /** Asks the server to push a test notification to the caller's own device. */
  sendTestNotification(): Promise<{ sent: boolean; via: "up" | "topic" }> {
    return this.pb.send("/api/paydirt/notify-test", { method: "POST" });
  }

  /** Fetch the N most recent broadcasts for a household (kid screens use this). */
  async getRecentBroadcasts(householdId: string, limit = 5): Promise<Broadcast[]> {
    const result = await this.pb.collection(Collections.Broadcasts).getList<Broadcast>(1, limit, {
      filter: this.pb.filter("household = {:hh}", { hh: householdId }),
      sort: "-created",
    });
    return result.items;
  }

  // ── Inbox ──────────────────────────────────────────────────────────────────


  archiveItem(kind: ArchiveKind, id: string): Promise<ArchivedItem> {
    return this.pb.collection("archives").create<ArchivedItem>({ user: this.currentUser?.id, [kind]: id });
  }

  restoreArchivedItem(id: string): Promise<boolean> {
    return this.pb.collection("archives").delete(id);
  }

  async listArchivedIds(kind: ArchiveKind, userId = this.currentUser?.id || ""): Promise<string[]> {
    const rows = await this.pb.collection("archives").getFullList<ArchivedItem>({
      filter: this.pb.filter("user = {:user} && " + kind + " != ''", { user: userId }), fields: kind,
    });
    return rows.map((row) => row[kind]!).filter(Boolean);
  }

  async listArchivesPage(after?: ArchivedItem, limit = 5, kind?: ArchiveKind, userId = this.currentUser?.id || ""): Promise<HistoryPage<ArchivedItem>> {
    const result = await this.pb.collection("archives").getList<ArchivedItem>(1, limit + 1, {
      filter: this.pb.filter("user = {:user}" + (kind ? ` && ${kind} != ''` : "") +
        (after ? " && (created < {:at} || (created = {:at} && id < {:id}))" : ""),
        { user: userId, at: after?.created || "", id: after?.id || "" }),
      expand: "inbox,kudos,assignment.chore,spend_request,time_grant", sort: "-created,-id",
    });
    return { items: result.items.slice(0, limit), hasMore: result.items.length > limit };
  }

  subscribeToArchives(onChange: () => void, userId = this.currentUser?.id || ""): Promise<() => void> {
    return this.pb.collection("archives").subscribe("*", onChange, {
      filter: this.pb.filter("user = {:user}", { user: userId }),
    });
  }

  async subscribeToInbox(userId: string, onChange: () => void): Promise<() => void> {
    const stops = await Promise.all([
      this.pb.collection(Collections.Inbox).subscribe("*", onChange, { filter: this.pb.filter("user = {:u}", { u: userId }) }),
      this.subscribeToArchives(onChange, userId),
    ]);
    return () => { for (const stop of stops) stop(); };
  }

  async listInboxIds(userId: string): Promise<string[]> {
    const rows = await this.pb.collection(Collections.Inbox).getFullList({
      filter: this.pb.filter("user = {:u}", { u: userId }), fields: "id",
      requestKey: `inbox-notification-ids:${userId}`,
    });
    const hidden = new Set(await this.listArchivedIds("inbox", userId));
    return rows.map((row) => row.id).filter((id) => !hidden.has(id));
  }

  /** Newest-first alert history, filtered by the requested user’s archives. */
  async listInbox(userId: string, limit = 50): Promise<InboxItem[]> {
    const hidden = new Set(await this.listArchivedIds("inbox", userId));
    const page = await visibleHistoryPage<InboxItem>(async (after, count) => {
      const result = await this.pb.collection(Collections.Inbox).getList<InboxItem>(1, count + 1, {
        filter: this.pb.filter("user = {:u}" + (after ? " && (created < {:at} || (created = {:at} && id < {:id}))" : ""),
          { u: userId, at: after?.created || "", id: after?.id || "" }),
        sort: "-created,-id", requestKey: `inbox-list:${userId}:${count}:${after?.id || ""}`,
      });
      return { items: result.items.slice(0, count), hasMore: result.items.length > count };
    }, (item) => !hidden.has(item.id), undefined, limit);
    return page.items;
  }

  deleteInboxItem(id: string): Promise<boolean> {
    return this.pb.collection(Collections.Inbox).delete(id);
  }

  /** Deletes every inbox item for the user (one request per item; lists are short and pruned). */
  async clearInbox(userId: string): Promise<void> {
    const items = await this.listInbox(userId, 200);
    await Promise.all(items.map((i) => this.deleteInboxItem(i.id)));
  }

  // ── Realtime ─────────────────────────────────────────────────────────────────
  // PocketBase realtime rides on SSE. On React Native there is no native
  // EventSource — the mobile app installs the react-native-sse polyfill before
  // constructing the client (see apps/mobile/lib/client.ts).

  /**
   * Force the realtime SSE connection to rebuild. The SDK auto-reconnects on
   * EventSource errors, but RN half-open sockets (backgrounded app, network
   * switches) die silently — no error fires, the SDK thinks it's connected,
   * and events stop flowing. Registered subscription listeners survive the
   * rebuild, so existing subscribe() callers keep receiving events.
   */
  resumeRealtime(): void {
    // The SDK's RealtimeService.connect() is runtime-public but typed
    // private — cast to the structural shape realtime.ts works against.
    forceRealtimeResume({
      realtime: this.pb.realtime as unknown as RealtimeLike,
    });
  }

  /**
   * Subscribe to everything a kid's home screen shows: their assignments
   * (including swap offers aimed at them), goals, kudos, and their own user
   * record (balance/streak). Fires `onChange` on any event; callers are
   * expected to re-fetch. Returns an unsubscribe function.
   */
  async subscribeToKidUpdates(childId: string, onChange: () => void, archiveUserId?: string): Promise<() => void> {
    const householdId = this.currentUser?.household;
    const unsubs = await Promise.all([
      this.pb.collection(Collections.TimeLedger).subscribe("*", onChange, { filter: this.pb.filter("child = {:c}", { c: childId }) }),
      this.pb.collection(Collections.TimeRedemptions).subscribe("*", onChange, { filter: this.pb.filter("child = {:c}", { c: childId }) }),
      this.subscribeToArchives(onChange, archiveUserId),
      this.pb.collection(Collections.Assignments).subscribe("*", onChange, {
        filter: this.pb.filter("child = {:c} || swap_to = {:c}", { c: childId }),
      }),
      this.pb.collection(Collections.SavingsGoals).subscribe("*", onChange, {
        filter: this.pb.filter("child = {:c}", { c: childId }),
      }),
      this.pb.collection(Collections.Kudos).subscribe("*", onChange, {
        filter: this.pb.filter("child = {:c}", { c: childId }),
      }),
      this.pb.collection(Collections.SpendRequests).subscribe("*", onChange, {
        filter: this.pb.filter("child = {:c}", { c: childId }),
      }),
      this.pb.collection(Collections.TimeGrants).subscribe("*", onChange, {
        filter: this.pb.filter("child = {:c}", { c: childId }),
      }),
      this.pb.collection(Collections.Users).subscribe(childId, onChange),
      ...(householdId ? [this.pb.collection(Collections.Households).subscribe(householdId, onChange)] : []),
    ]);
    return () => {
      for (const unsub of unsubs) void unsub();
    };
  }

  /**
   * Subscribe to everything the parent dashboard shows: assignments, spend
   * requests, proposals, kudos, chores, kids' balances, and the household record.
   * Fires `onChange` on any event; caller re-fetches. Returns an unsubscribe
   * function.
   */
  async subscribeToDashboardUpdates(
    householdId: string,
    onChange: () => void,
  ): Promise<() => void> {
    const hhFilter = this.pb.filter("household = {:hh}", { hh: householdId });
    const unsubs = await Promise.all([
      this.pb.collection(Collections.TimeLedger).subscribe("*", onChange),
      this.pb.collection(Collections.TimeRedemptions).subscribe("*", onChange),
      this.subscribeToArchives(onChange),
      this.pb.collection(Collections.Assignments).subscribe("*", onChange, {
        filter: this.pb.filter("chore.household = {:hh}", { hh: householdId }),
      }),
      this.pb.collection(Collections.SpendRequests).subscribe("*", onChange, {
        filter: hhFilter,
      }),
      this.pb.collection(Collections.ChoreProposals).subscribe("*", onChange, {
        filter: hhFilter,
      }),
      this.pb.collection(Collections.TimeAsks).subscribe("*", onChange, { filter: hhFilter }),
      this.pb.collection(Collections.TimeGrants).subscribe("*", onChange, {
        filter: this.pb.filter("child.household = {:hh}", { hh: householdId }),
      }),
      this.pb.collection(Collections.Kudos).subscribe("*", onChange, {
        filter: hhFilter,
      }),
      this.pb.collection(Collections.Chores).subscribe("*", onChange, {
        filter: hhFilter,
      }),
      this.pb.collection(Collections.Users).subscribe("*", onChange, {
        filter: hhFilter,
      }),
      this.pb.collection(Collections.Households).subscribe(householdId, onChange),
    ]);
    return () => {
      for (const unsub of unsubs) void unsub();
    };
  }
}
