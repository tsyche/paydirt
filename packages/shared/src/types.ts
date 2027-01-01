// PayDirt MVP data model.
// Mirrors the PocketBase collections defined in pocketbase/pb_migrations/.
// Keep this file and the migrations in lockstep.

/** Common timestamped collection fields; immutable minute records omit updated. */
export interface BaseRecord {
  id: string;
  created: string; // ISO datetime
  updated: string; // ISO datetime
}

// ─── Households ──────────────────────────────────────────────────────────────

export interface Household extends BaseRecord {
  name: string;
  /** Display name for the virtual currency, e.g. "GoldCoins". Defaults to "Grit" when empty. */
  currency_name?: string;
  /** Notify a kid when their balance crosses this. 0/unset = off. */
  bank_threshold?: number;
  /** Warn parents when a kid's weekly potential in dollars exceeds this. 0/unset = off. */
  weekly_potential_alert_dollars?: number;
  /** Warn parents when a kid's weekly chore earnings in dollars exceed this. 0/unset = off. */
  weekly_earned_alert_dollars?: number;
  /** Warn parents when a kid's weekly bought and earned screen minutes exceed this. 0/unset = off. */
  weekly_screen_alert_minutes?: number;
  /** Earned rewards lapse after this many days (daily cron). 0/unset = off. */
  expiry_days?: number;
  /** Bucks per $1 for physical-goods conversion display. 0/unset = off. */
  goods_rate?: number;
  /** Remind parents when a completion waits this many hours. 0/unset = off. */
  nudge_hours?: number;
  /** Vacation mode: cron reminders/nudges/digest/expiry are suspended. */
  paused?: boolean;
  /** "HH:MM" start of nightly quiet window (no push notifications sent). */
  quiet_start?: string;
  /** "HH:MM" end of nightly quiet window. Wrap-around midnight is supported. */
  quiet_end?: string;
  /** Override streak milestone bonus amounts. 0/unset = use hardcoded default. */
  streak_bonus_3?: number;
  streak_bonus_7?: number;
  streak_bonus_14?: number;
  streak_bonus_30?: number;
  /** Recurring allowance amount per kid. 0/unset = off. */
  allowance_amount?: number;
  /** Allowance cadence. */
  allowance_cadence?: "daily" | "weekly";
  /** Last time the allowance was paid. */
  allowance_last_paid?: string;
  /** Kids may see their siblings' balances. Unset/false = private between kids (enforced server-side). */
  kids_see_balances?: boolean;
  /** Kids may see siblings' streaks and chores. Unset/false = private (enforced server-side). */
  kids_see_stats?: boolean;
  /** Kids may see siblings’ daily chore counts and earnings. Unset/false = private. */
  kids_see_heatmaps?: boolean;
  direct_time_bonus_excluded?: string[];
  /** parentBucks per minute of screen time. 0/unset = DEFAULT_SCREEN_RATE. */
  screen_rate?: number;
  /** Suggested amount for a parent "Great work" kudos award. */
  kudos_default_bucks?: number;
  /** Household-time HH:MM-HH:MM delivery windows; blank means all day. */
  grant_weekday_window?: string;
  /** JSON sparse Sunday=0…Saturday=6 overrides; 'all', 'none', or time ranges. */
  grant_day_windows?: string;
  grant_weekend_window?: string;
  /** Household calendar timezone; blank defaults to America/Los_Angeles. */
  grant_timezone?: string;
  grant_expiry_days?: number;
  time_bank_cap_minutes?: number;
  time_offer_daily_cap_minutes?: number;
  time_offer_nudges_enabled?: boolean;
  time_offer_nudge_daily_limit?: number;
}

// ─── Users ───────────────────────────────────────────────────────────────────

export type UserRole = "parent" | "child";

/** Extends PocketBase's built-in auth collection. */
export interface User extends BaseRecord {
  /** Blank inherits household windows; 'all' explicitly allows all day. */
  grant_weekday_window?: string;
  grant_day_windows?: string;
  grant_weekend_window?: string;
  email: string;
  role: UserRole;
  display_name: string;
  household: string; // -> households.id
  /** PocketBase record metadata (present on records fetched from the API). */
  collectionId?: string;
  collectionName?: string;
  /** Uploaded avatar image filename (built-in file field). Preferred over avatar_emoji. */
  avatar?: string;
  /** Emoji avatar shown on both apps (e.g. "🦊"). Set by parent. */
  avatar_emoji?: string;
  /** Accent color hex for the avatar badge (e.g. "#8e24aa"). Set by parent. */
  color?: string;
  /** ntfy topic this user's devices subscribe to. */
  ntfy_topic?: string;
  /** UnifiedPush endpoint URL from the ntfy distributor. Set by the app on login. */
  up_endpoint?: string;
  /** Cached parentBucks balance (children). Maintained by a PocketBase hook on transaction create. */
  balance: number;
  /** Larger tap targets, icon-heavy UI, minimal reading. Default on for youngest. */
  simplified_mode: boolean;
  /** Parent dial-back: silences playful extras (count-up, celebration, badges). Default off. */
  calm_mode?: boolean;
  /** Consecutive days with an approved chore. Maintained by hooks + daily cron. */
  streak_count?: number;
  /** Per-kid goods rate override (bucks per $1). 0/unset = use household rate. */
  goods_rate?: number;
  /** "HH:MM" time for the kid's daily chore summary push on weekdays. Blank = off. */
  digest_weekday?: string;
  /** Same, for Saturday/Sunday. */
  digest_weekend?: string;
  /** Local YYYY-MM-DD of the last summary sent (server dedupe marker). */
  digest_sent?: string;
  /** Family Link child ID for automatic screen-time grants. Set by parent. */
  fl_child_id?: string;
  /** Family Link device ID of the kid's tablet. Set by parent. */
  fl_device_id?: string;
}

// ─── Chores ──────────────────────────────────────────────────────────────────

export type ChoreType = "oneoff" | "recurring";

export type PayMode = "bucks" | "time" | "both";

export interface Chore extends BaseRecord {
  /** Continuous duration required before submitting; 0 disables the timer. */
  timer_minutes?: number;
  household: string; // -> households.id
  name: string;
  description?: string;
  /** parentBucks awarded on parent approval. */
  reward: number;
  type: ChoreType;
  /** "daily" | "weekly" | "monthly"; only meaningful when type === "recurring". */
  cadence?: string;
  /** Name of the starter chore this was created from (survives renames). */
  starter_key?: string;
  photo_required: boolean;
  photo_half_credit?: boolean;
  created_by: string; // -> users.id (parent)
  active: boolean;
  /** Optional deadline (one-offs). Cron escalates reminders: 24h → 2h → overdue. */
  due_at?: string;
  /** Recurring deadline in server-local time (HH:MM); blank disables it. */
  due_time?: string;
  /** Weekly: Sunday=0..Saturday=6. Monthly: 1..31 (clamped to month end). */
  due_day?: number;
  /** Race chore: assigned to several kids; first approval wins, others close. */
  race?: boolean;
  /** "HH:MM" server-local; cron reminds assigned kids daily at this time. */
  reminder_time?: string;
  /** Normal repeat limit per kid per cadence window (0/unset = none); assigning past it warns. */
  max_per_period?: number;
  /** What approval pays: bucks (default when empty), screen minutes, or both. */
  pay_mode?: PayMode | "";
  /** Screen minutes granted on approval (pay_mode time/both); multiples of 5. */
  reward_minutes?: number;
  /** Kids a parent took off this recurring chore; the scheduler skips them. */
  stopped_kids?: string[]; // -> users.id
}

// ─── Chore Templates ─────────────────────────────────────────────────────────

/** Household-level reusable chore definition. Apply to create a new Chore. */
export interface ChoreTemplate extends BaseRecord {
  timer_minutes?: number;
  household: string;
  name: string;
  description?: string;
  reward: number;
  type: ChoreType;
  cadence?: string;
  due_time?: string;
  due_day?: number;
  photo_required: boolean;
  photo_half_credit?: boolean;
  race?: boolean;
  reminder_time?: string;
  max_per_period?: number;
  pay_mode?: PayMode | "";
  reward_minutes?: number;
}

// ─── Assignments ─────────────────────────────────────────────────────────────

export type AssignmentStatus = "assigned" | "completed" | "approved" | "rejected" | "closed";

/**
 * A chore assigned to one child. Status flows:
 * assigned → completed (child marks done) → approved | rejected (parent).
 * rejected → completed again (resubmit; server requires a fresh photo).
 * "closed" = race lost; set by the race hook, terminal and non-actionable.
 * One chore can have multiple assignments (one per child).
 */
export interface Assignment extends BaseRecord {
  time_offer_bonus_minutes?: number;
  time_offer_pay_mode?: "bucks" | "time" | "both";
  time_offer_bucks?: number;
  time_offer_normal_minutes?: number;
  time_offer_awarded_minutes?: number;
  time_offer_awarded_at?: string;
  submission_note?: string;
  time_choice?: "bank" | "use";
  /** Duration snapshotted when assigned; server clock owns the start. */
  timer_minutes?: number;
  timer_started_at?: string;
  chore: string; // -> chores.id
  child: string; // -> users.id
  status: AssignmentStatus;
  /** Parent approval percentage; empty/0 on legacy rows means full credit. */
  credit_percent?: number;
  /** Submitted without the normally required photo, at no more than half credit. */
  photo_half_credit?: boolean;
  /** Server-computed deadline for this recurring cycle. */
  due_at?: string;
  completed_at?: string;
  approved_at?: string;
  /** Optional parent feedback captured with this approval (up to 500 characters). */
  approval_comment?: string;
  /** PocketBase file name; present when photo proof was attached. */
  photo?: string;
  rejection_message?: string;
  /** Kid's reply to a rejection; parents are notified and see it on approval. */
  kid_response?: string;
  /** Parent's emoji reaction to an approved chore. */
  reaction?: string;
  /** Deadline escalation progress (cron-managed): 0 none, 1 24h, 2 2h, 3 overdue. */
  reminder_stage?: number;
  /** Kid-set one-shot reminder; cron fires and clears it. */
  kid_reminder_at?: string;
  /** Kid flagged "I need help" on this chore. */
  needs_help?: boolean;
  /** Last scheduled-reminder send (cron dedupe marker). */
  last_reminded?: string;
  /** Last approval-nudge send (cron dedupe marker). */
  nudged_at?: string;
  /** Pending swap offer to a sibling; they accept (take over) or decline. */
  swap_to?: string; // -> users.id
}

export const TIME_ASK_NOTE_MAX = 240;
export const TIME_ASK_DENIALS = ["Not today", "Try again later", "Screen time is done for today"] as const;
export type TimeAskDenial = (typeof TIME_ASK_DENIALS)[number];

export interface TimeAsk extends BaseRecord {
  household: string;
  child: string;
  origin: "ask" | "nudge";
  status: "pending" | "offered" | "denied";
  note?: string;
  assignment?: string;
  bonus_minutes?: number;
  denial_reason?: TimeAskDenial;
  resolved_at?: string;
  resolved_by?: string;
}

export interface TimeOfferSuggestion {
  id: string;
  name: string;
  minutes: number;
  last_approved_at: string;
}

// ─── Savings Goals ───────────────────────────────────────────────────────────

/** Kid-owned target; a hook marks it achieved when the balance crosses target. */
export interface SavingsGoal extends BaseRecord {
  child: string; // -> users.id
  name: string;
  target: number;
  /** Locked dollar amount to two decimal places. Empty or missing when unavailable. */
  target_dollars?: string;
  target_goods_rate?: number;
  achieved: boolean;
  achieved_at?: string;
  badge_saved_grit?: number;
  badge_ready_at?: string;
  badge_qualified_at?: string;
  /** Percentage of each approved earn auto-allocated to this goal. 0/unset = off. */
  auto_save_percent?: number;
  /** Optional free-text notes so the goal name can stay short. */
  details?: string;
}

/** Input caps for goal text (name is client-enforced; details is also a PocketBase field max). */
export const GOAL_NAME_MAX = 100;
export const GOAL_DETAILS_MAX = 500;

// ─── Chore Proposals ─────────────────────────────────────────────────────────

export type ChoreProposalStatus = "pending" | "approved" | "declined";

/** A kid pitches a chore + asking price; a parent approves or declines. */
export interface ChoreProposal extends BaseRecord {
  household: string; // -> households.id
  child: string; // -> users.id
  name: string;
  description?: string;
  reward_requested: number;
  status: ChoreProposalStatus;
  resolved_by?: string; // -> users.id (parent)
}

// ─── Currency ────────────────────────────────────────────────────────────────

export type TransactionType = "earn" | "spend" | "manual_adjustment" | "kudos" | "transfer";

/**
 * Append-only ledger. Positive amount = earn, negative = spend.
 * The sum of a user's transactions equals their balance; the cached
 * User.balance is maintained by a hook so the ledger stays the source of truth.
 */
export interface CurrencyTransaction extends BaseRecord {
  /** Grit withheld because the bank reached its dollar limit. */
  capped_amount?: number;
  /** Earn lot already handled by scheduled expiry. */
  expiry_processed?: boolean;
  user: string; // -> users.id (child)
  amount: number;
  type: TransactionType;
  reason?: string;
  related_assignment?: string; // -> assignments.id
  related_spend_request?: string; // -> spend_requests.id
  related_kudos?: string; // -> kudos.id
}

// ─── Kudos ───────────────────────────────────────────────────────────────────

/** A parent-only "Great work" bonus. The linked ledger row credits the grit. */
export interface KudosAward extends BaseRecord {
  household: string; // -> households.id
  child: string; // -> users.id
  given_by: string; // -> users.id (parent)
  reason?: string;
  bucks: number;
  minutes?: number;
  /** Server-written when the kid has seen the celebration. */
  seen_at?: string;
}

// ─── Broadcasts ──────────────────────────────────────────────────────────────

/**
 * A one-liner from a parent to every kid in the household. Creating a record
 * triggers the ntfy hook that fans the message out to each kid's topic.
 */
export interface Broadcast extends BaseRecord {
  household: string; // -> households.id
  sender: string; // -> users.id (parent)
  message: string;
}

/** A kid's one-tap reply to a broadcast; see `REPLY_OPTIONS`. One per kid per broadcast. */
export interface BroadcastReply extends BaseRecord {
  broadcast: string; // -> broadcasts.id
  child: string; // -> users.id
  code: string; // ReplyCode
}

/** Per-user copy of a pushed alert (server-written). The owner may delete it. */
export interface InboxItem extends BaseRecord {
  /** Server-owned action target, e.g. assignments:<id>. */
  source?: string;
  user: string; // -> users.id
  title: string;
  body?: string;
  /** Push payload type, e.g. "broadcast" (received) or "broadcast_sent" (parent's own copy). */
  type?: string;
}

// ─── Spend Requests ──────────────────────────────────────────────────────────

/** Delivery of redeemed chore earnings, a legacy chore reward, or a parent bonus. */
export interface TimeGrant extends BaseRecord {
  /** Parent-authorized bypass for this grant only; never resets the regular schedule. */
  grant_window_override?: boolean;
  /** Already delivered; the remainder stays queued for automatic delivery. */
  grant_delivered_seconds?: number;
  redemption?: string;
  /** Permanent first-publication marker; only untouched queued time can be cancelled. */
  grant_dispatch_started?: boolean;
  given_by?: string;
  request_key?: string;
  child: string; // -> users.id
  assignment?: string; // -> assignments.id
  minutes: number;
  description?: string;
  /** Server-owned automation result; manual_done is a parent's confirmation. */
  grant_status?: "queued" | "granted" | "manual" | "manual_done" | "cancelled" | "";
  grant_error?: string;
}

export type SpendRequestStatus = "pending" | "approved" | "denied";

export interface SpendRequest extends BaseRecord {
  fulfilled_at?: string;
  grant_window_override?: boolean;
  grant_delivered_seconds?: number;
  child: string; // -> users.id
  /** parentBucks to deduct on approval. */
  amount: number;
  /** What the child wants, e.g. "30 min screen time". */
  description: string;
  /** Set = a screen-time request (a SCREEN_PRESETS value); the hook prices it. */
  screen_minutes?: number;
  /** Server-owned automation result; manual_done is a parent's confirmation. */
  grant_status?: "queued" | "granted" | "manual" | "manual_done" | "";
  grant_error?: string;
  status: SpendRequestStatus;
  resolved_at?: string;
  resolved_by?: string; // -> users.id (parent)
}

/** Append-only minute accounting, separate from Grit and queued delivery. */
export interface TimeLedgerEntry extends Omit<BaseRecord, "updated"> {
  child: string;
  kind: "earn" | "badge" | "reserve" | "redeem" | "release" | "deduct";
  reason?: string;
  minutes: number;
  capped_minutes?: number;
  assignment?: string;
  redemption?: string;
  event_key: string;
}
export interface TimeRedemption extends Omit<BaseRecord, "updated"> {
  child: string;
  minutes: number;
  request_key: string;
  cancelled: boolean;
}

export interface ChoreMessage extends Omit<BaseRecord, "updated"> {
  assignment: string; child: string; author?: string; author_name: string;
  author_role: "parent" | "child" | "system";
  kind: "message" | "submitted" | "approved" | "rejected" | "reopened" | "closed" | "legacy";
  body: string; sequence: number; request_key?: string; denial_photos?: string[];
}

/** A recorded run of consecutive household calendar days with chore earnings. */
export interface StreakHistoryEntry extends BaseRecord {
  child: string;
  first_day: string;
  last_day: string;
  days: number;
  milestones?: Record<string, { amount: number; currency: string }>;
}

export interface ShoppingItem extends BaseRecord {
  name: string;
  name_key: string;
  status: "requested" | "bought" | "dismissed";
  expand?: { requested_by?: User[] };
}
