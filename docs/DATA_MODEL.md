# Data model

**TL;DR:** PocketBase collections, hooks, and cron jobs define PayDirt's business rules. Separate append-only Grit and earned-minute ledgers own balances. Only delivery jobs—redeemed or purchased time, direct parent bonuses, and preserved legacy queued grants—feed the Family Link worker; held savings never do. Private chore conversations record messages and decisions without coupling them to payment.

Authoritative spec for the PocketBase collections. The TypeScript mirror lives in
[packages/shared/src/types.ts](../packages/shared/src/types.ts); the migrations that create these live in
[pocketbase/pb_migrations/](../pocketbase/pb_migrations). Keep all three in sync.

Base collections declare their timestamps explicitly; the immutable minute ledger and redemption records use `created` only. PocketBase
v0.23+ does **not** add these automatically, so they're declared explicitly: the
original five collections got them retrofitted in [1717000002_add_timestamps.js](../pocketbase/pb_migrations/1717000002_add_timestamps.js),
and later collections (`broadcasts`, `savings_goals`, `chore_proposals`, etc.)
declare them in their own creation migration. Omitting them previously caused
`sort=created` queries to 400.

## Collections

### `households`
| Field | Type | Notes |
|-------|------|-------|
| name | text | required |
| currency_name | text | display name for the currency; empty = "Grit" (see [packages/shared/src/currency.ts](../packages/shared/src/currency.ts)) |
| bank_threshold | number | notify kid when balance crosses it; 0 = off |
| weekly_potential_alert_dollars / weekly_earned_alert_dollars | number | per-child potential and earned ceilings in dollars at each child's effective rate; 0 = off |
| weekly_screen_alert_minutes | integer | per-child ceiling on posted time-bank earnings plus paid purchases; 0 = off |
| time_offer_daily_cap_minutes | integer | maximum credited offer bonus per kid per household approval day. 0 disables the cap. |
| time_offer_nudges_enabled / time_offer_nudge_daily_limit | bool / integer | proactive offers are off by default. When enabled, an unset limit allows one per kid per household day. |
| expiry_days | number | earn entries lapse after N days (daily cron); 0 = off |
| goods_rate | number | bucks per $1 for conversion display; 0 = off |
| nudge_hours | number | nudge parents when a completion waits N hours; 0 = off |
| paused | bool | vacation mode: cron reminders/nudges/digest/expiry suspended |
| screen_rate | number | parentBucks per screen-time minute; 0 = 1:1 (see [packages/shared/src/screenTime.ts](../packages/shared/src/screenTime.ts)) |
| quiet_start / quiet_end | text | "HH:MM" quiet-hours window; pushes in it are suppressed without replay (still logged to `inbox`); wraps midnight |
| streak_bonus_3 / _7 / _14 / _30 | number | bonus granted at each streak milestone; 0 = default |
| allowance_amount / allowance_cadence / allowance_last_paid | number / select(`daily`,`weekly`) / date | scheduled allowance; paid by the daily cron, `allowance_last_paid` is the dedupe marker |
| kids_see_balances | bool | parent-controlled sibling balance visibility; default false |
| kids_see_stats | bool | parent-controlled sibling streak and chore visibility; default false. Off limits a kid to their own assignments and swap offers to them |
| kudos_default_bucks | number | default amount for a parent "Great work" bonus; unset = 100 |
| grant_weekday_window / grant_weekend_window | text | comma-separated HH:MM-HH:MM ranges in delivery timezone; blank or `all` = all day, `none` = no delivery; overnight allowed; checked before publishing |
| grant_timezone / grant_expiry_days | text / number | household IANA timezone for dates, daily limits, schedules, reminders, streaks, and reports (blank = `America/Los_Angeles`); queued expiry after N elapsed days (0 = never), routed to manual review |
| grant_day_windows | text | sparse JSON day overrides (`0` Sunday through `6` Saturday): `all`, `none`, or comma-separated `HH:MM-HH:MM` ranges; missing days use weekday/weekend defaults |

### `economy_alert_markers`

Server-only rows deduplicate parent alerts by child, metric, and household-local Monday. The marker and parent inbox rows commit together. `push_pending` tracks direct delivery by the periodic job when the notification worker has no queue configured.

### `users` (extends PocketBase auth)
| Field | Type | Notes |
|-------|------|-------|
| role | select(`parent`,`child`) | required |
| display_name | text | required |
| household | relation → households | required |
| ntfy_topic | text | optional; server fallback when `up_endpoint` is empty (setup no longer asks for it) |
| balance | number | cached parentBucks; maintained by hook (children). Household members cannot write it; superusers can, for repair |
| simplified_mode | bool | default false; on for youngest child |
| calm_mode | bool | default false; parent dial-back silences playful extras (badges, confetti, count-up) |
| digest_weekday / digest_weekend | text | "HH:MM" household time for the kid's once-a-day "Chores today" summary push on weekdays / Sat-Sun; blank = off. Parent-only (guards allowlist) |
| digest_sent | text | local YYYY-MM-DD of the last summary (dedupe marker; set by the tick) |
| streak_count | number | consecutive earn-days; maintained by hook + daily cron |
| fl_child_id / fl_device_id | text | Family Link grant target for this kid's tablet; parent-set, pattern-validated |
| up_endpoint | text | UnifiedPush endpoint the app registers; primary push target (`ntfy_topic` is the fallback) |
| avatar_emoji / color | text | kid's avatar emoji and accent color (not `avatar`, which is PocketBase's built-in file field) |
| avatar | file | optional uploaded avatar image |
| goods_rate | number | per-kid override of the household `goods_rate`; 0/unset = use the household rate |
| grant_weekday_window / grant_weekend_window | text | parent-set delivery overrides; blank inherits household; `all` allows all day |
| grant_day_windows | text | parent-set sparse day overrides, same format as household; missing days use kid defaults, then household day/default settings |

### `chores`
| Field | Type | Notes |
|-------|------|-------|
| household | relation → households | required |
| name | text | required |
| description | text | optional chore instructions; API capped at 1,000 characters; assignments show the current value |
| reward | number | parentBucks on approval; required for `bucks`/`both`, forced to 0 for `time` |
| pay_mode | select(`bucks`,`time`,`both`) | what approval pays; empty = `bucks`. Same on `chore_templates` |
| reward_minutes | number | screen minutes on approval (`time`/`both`); multiples of 5, max 120; forced to 0 for `bucks`. Same on `chore_templates` |
| type | select(`oneoff`,`recurring`) | required |
| cadence | text | only for recurring (`daily`/`weekly`/custom) |
| photo_required | bool | default false |
| photo_half_credit | bool | parent opt-in for a photo-free submission capped at 50%. Applies only if proof is required and half credit pays something |
| created_by | relation → users | parent |
| active | bool | default true |
| stopped_kids | relation → users (multi) | kids a parent took off this recurring chore; the scheduler skips them. Set by the unassign route, cleared for a kid when a parent assigns the chore to them again (migration `1717000070`) |
| due_at | date | optional deadline; cron escalates reminders 24h → 2h → overdue |
| timer_minutes | number | 0 disables; integer 1–480 sets an optional proof timer; also on templates |
| due_time / due_day | text / number | recurring deadline: HH:MM household time; weekly day 0 Sunday–6 Saturday, monthly day 1–31 clamped to month end; also on templates |
| race | bool | first approval wins; other assignments auto-close |
| reminder_time | text | "HH:MM" household time; cron reminds assigned kids daily |
| starter_key | text | catalogue identity used to skip duplicate starter chores per household |
| max_per_period | number | normal repeat limit per kid per cadence window (daily 1d, weekly 7d, monthly 30d, one-off 7d); 0/unset = none. Advisory: assigning past it warns and the parent can override (`assignLimitWarnings`, [packages/shared/src/choreLimit.ts](../packages/shared/src/choreLimit.ts)); manual assignments are not blocked, while the recurring scheduler enforces the limit. Also on `chore_templates` |

### `assignments`
One per assigned chore occurrence and child; recurring chores can have multiple rows for the same pair. Status: `assigned` → `completed` → `approved`/`rejected`;
`rejected` → `completed` again on resubmit (a fresh photo is mandatory);
`closed` = ended without approval (terminal): a race was lost, a daily occurrence was left over from
an earlier day, or a parent took the kid off the recurring chore.

| Field | Type | Notes |
|-------|------|-------|
| chore | relation → chores | required |
| child | relation → users | required |
| status | select(`assigned`,`completed`,`approved`,`rejected`,`closed`) | default `assigned` |
| auto_created | bool | scheduler-owned recurring assignment; suppresses individual assignment push |
| completed_at | date | set when child marks done; timed submissions use immutable server time |
| time_choice | select(`bank`,`use`) | new submissions are forced to Bank, including old-APK requests; stored legacy Use now rows remain honored and frozen while awaiting approval |
| time_offer_bonus_minutes / time_offer_pay_mode / time_offer_bucks / time_offer_normal_minutes | integer / select / number / integer | server-owned offer snapshot of the bonus and base pay. An offer is a private one-off assignment. |
| time_offer_awarded_minutes / time_offer_awarded_at | integer / date | credited bonus after normal minutes take priority under the bank cap, with the server approval timestamp for daily cap accounting. |
| due_at | date | server-computed recurring deadline, fixed at assignment creation; new rule applies to future assignments |
| approved_at | date | set on parent approval |
| photo_half_credit | bool | Accepted on a qualifying submission without proof. Caps approval at 50% until the chore is sent back and resubmitted with a fresh photo |
| credit_percent | number | parent-only integer 1–100 on approval; legacy 0/unset = full credit; immutable while settled. Partial approval closes the assignment |
| submission_note | text | owner-only completion note, up to 1,000 characters; captured atomically in the thread on submission, then cleared on later updates |
| thread_actor | text | private server-owned API actor used for decision attribution; ignored from client input and hidden in responses |
| approval_comment | text | optional legacy parent feedback, trimmed, max 500 characters; set only when approving, cleared on undo; visible only to parents and the assigned child |
| timer_minutes / timer_started_at | number / date | duration fixed at creation; owner may start once using server clock; swaps clear start; unused/incomplete timers require a submission explanation, not a completed countdown. Parent review compares start with server-recorded submission time |
| photo | file (single) | optional proof |
| rejection_message | text | optional |
| kid_response | text | kid's reply to a rejection; parents notified |
| reaction | text | parent's emoji reaction to an approval; kid notified |
| reminder_stage | number | deadline escalation progress (cron dedupe) |
| kid_reminder_at | date | kid-set one-shot reminder; cron fires + clears |
| last_reminded | date | scheduled-reminder dedupe marker (cron) |
| nudged_at | date | approval-nudge dedupe marker (cron) |
| swap_to | relation → users | pending swap offer to a sibling |
| needs_help | bool | kid's "I need help" flag; pings parents, cleared on mark-done/approve |

`POST /api/paydirt/chores/{id}/unassign` with body `child` takes one kid off a recurring chore:

- Only a parent in the chore's household can call it. One-off chores return 404.
- One transaction adds the kid to `chores.stopped_kids` and closes their `assigned` and `rejected` rows.
- Submitted (`completed`) work still waits for approval. Bonus offers and other kids' rows do not change.
- A manual assignment puts the kid back on. Scheduler rows and bonus offers do not ([choreOwners.pb.js](../pocketbase/pb_hooks/choreOwners.pb.js)).

### `time_asks`

Private to the kid and household parents, including when sibling stats are on.

| Field | Type | Notes |
|-------|------|-------|
| household / child | relations | identifies the request audience |
| origin | select(`ask`,`nudge`) | kid request or parent-initiated offer |
| status | select(`pending`,`offered`,`denied`) | one pending request per kid. Kid requests have a one-hour cooldown. |
| note / denial_reason | text | optional kid note up to 240 characters or a preset parent decline reason |
| assignment / bonus_minutes | relation / integer | private assignment and promised bonus, in steps of five |
| resolved_by / resolved_at | relation / date | replying parent and response timestamp |

The offer and assignment commit together. The reply removes parent action alerts and writes the kid's inbox entry in the same transaction. Approval uses the assignment snapshot, credits held minutes, and leaves delivery to explicit redemption. If the actual bonus would exceed the daily limit, approval leaves the assignment awaiting review.

### `chore_messages`

An immutable timeline per assignment occurrence. New messages are plain text,
1–1,000 characters. Corrections use a follow-up reply. Rejection events can hold protected reference photos. Clients cannot edit or delete messages. History is retained with the occurrence; personal archives never
delete it or affect another participant. Occurrence deletion is blocked while its
conversation exists. Legacy feedback is backfilled without rewriting old fields;
when the original parent author is unknown, it is labelled "Parent". Legacy
rejection/reply times use the record's last-update date and are labelled as such;
known submission/approval dates remain exact.

| Field | Type | Notes |
|-------|------|-------|
| assignment / child | relations → assignments / users | occurrence and original kid audience; reassignment does not expose old messages to the new kid |
| author / author_name / author_role | relation / text / select | server-stamped author ID plus name/role snapshots; system and unknown legacy authors are explicit |
| kind | select | `message`, `submitted`, `approved`, `rejected`, `reopened`, `closed`, or `legacy` |
| body | text | message, submission note, or decision feedback; older feedback is retained even if longer than the new-message limit |
| denial_photos | protected files | up to three JPEG, PNG, or WebP files, 5 MB each, on parent rejection events |
| sequence | integer | unique monotonic order within the occurrence, allocated inside the write transaction |
| request_key | text | unique per author when set; uncertain sends retry the same key/body/occurrence |
| created | autodate | server time, displayed in household timezone; known legacy submission/approval dates are preserved |

`POST /api/paydirt/assignments/{id}/messages` accepts `body` and `request_key`.
New messages are limited to 20 per author per occurrence in a rolling 10-minute
window, checked inside the send transaction. Existing-key retries are resolved
first; a throttled new send returns 429 with retry guidance. Limits do not apply
to submission notes, Approve, or Reject. Web/mobile keep rejected drafts editable
and saved across restart/reload.
Only the currently assigned kid or a parent in the household may send. Kids read
only their original-audience rows; parents read their household's conversation.
Collection writes are closed to clients. Message sends never update assignment
status, timers, earnings, or approvals. Assignment decisions append their own
transactional events; completion notes use the existing proof/timer checks.

Web/mobile drafts persist per user and occurrence. An uncertain send locks its
body until retry resolves; edits cannot silently reuse its key. Parent decisions
never send an unsent draft. New messages notify the other parents and the current
kid without sibling fan-out. Inbox `source` links identify the occurrence;
Android links carry an inbox ID which is fetched under the current user's access
rules before opening the thread. Migration rollback refuses populated threads.
Legacy `approval_comment`, `rejection_message`, `kid_response`, and submission
notes are hidden from sibling assignment responses. Reassignment clears these
legacy field copies while preserving the original kid's private timeline.

### `currency_transactions`
Append-only ledger. Credits are positive and debits are negative. A fully capped earning records zero credit. Sum = balance. `just verify-ledger` recomputes and diffs this invariant against every user's cached `balance`.

| Field | Type | Notes |
|-------|------|-------|
| user | relation → users | child; required |
| amount | number | signed Grit credited or debited |
| capped_amount | number | Grit withheld by the $100 bank cap |
| type | select(`earn`,`spend`,`manual_adjustment`,`kudos`,`transfer`) | required; `kudos` credits never expire |
| reason | text | optional |
| related_assignment | relation → assignments | optional |
| related_spend_request | relation → spend_requests | optional |
| related_kudos | relation → kudos | optional |
| transfer_key | text | sender-scoped idempotency key stored on the transfer debit |
| transfer_recipient | text | recipient ID on the debit, retained for retry matching |
| expiry_processed | bool | set by daily cron once an earn row is past `expiry_days` (dedupe guard; processed lots count as gone for later spends) |

The bank cap is $100 per kid at their effective dollar conversion. Automated
credits are clipped to the available room. Manual credits, Kudos, and sibling
payments must fit in full. Existing balances survive a change in the conversion.
Spending and parent deductions for manual cash-outs free room. With dollar
conversion disabled, the balance has no dollar value to cap.

`POST /api/paydirt/grit-transfers` derives the sender from child authentication.
It accepts a positive amount with up to two decimals and an idempotency key.
The recipient must be another child in the same household. The server checks
available Grit after pending purchases and writes the matching debit, credit,
and cached balance updates in one transaction. A retry with the same sender,
key, recipient, and amount returns the original debit ID. Kids can read their
own ledger entries. Parents can read both entries for their household.

Parent settings use the shared `expiryLapse` against each child’s complete
current ledger and balance to preview a proposed expiry period. Spent and
already-processed earn lots are excluded. Transfer debits consume earn lots
the same way as purchase debits. Transfer credits are non-earn credits and
do not expire.
This reads records only and does not mark lots processed or write adjustments.

### `kudos`
An immutable parent-to-child "Great work" award. The parent creates it; its
after-create hook writes one linked `kudos` ledger credit and notifies the kid.
Kids can list only their own awards and may make a single server-timestamped
acknowledgement so a celebration plays once across all of their devices.

| Field | Type | Notes |
|-------|------|-------|
| household | relation → households | required |
| child | relation → users | required recipient |
| given_by | relation → users | required parent; server-owned |
| reason | text (max 500) | optional plain-text praise |
| bucks | number | required positive award amount |
| seen_at | date | null until the child has seen the celebration; server-owned |

### `spend_requests`

Kids can read only their own requests; household parents can read their kids' requests.
| Field | Type | Notes |
|-------|------|-------|
| child | relation → users | required |
| amount | number | parentBucks to deduct; required |
| description | text | required (what they want) |
| status | select(`pending`,`approved`,`denied`) | default `pending` |
| decline_reason | text | optional parent feedback on denial |
| resolved_at | date | set on resolve |
| resolved_by | relation → users | parent |
| screen_minutes | number | set = screen-time request (15/30/45/60); the create hook sets `amount` from `screen_rate` |
| grant_status | select(`queued`,`granted`,`manual`,`manual_done`) | optional; server-owned automation state; parents may confirm `manual` → `manual_done` |
| grant_error | text | optional, max 300; safe manual-recovery message |
| grant_delivered_seconds | number | server-owned successful delivery total; remaining minutes stay queued across windows |

Submitted spending terms and settled approval decisions are immutable. Screen-time
approval queues a grant only when automation is enabled and the child has target
IDs; otherwise it becomes a manual task. Goods requests have no grant state.
The separate worker writes receipts. Foreground clients import completed results
every five seconds while queued grants are visible; the minute cron remains the
publication/recovery path. See
[deployment](DEPLOYMENT.md#queue-and-failure-handling). Neither Google credentials
nor browser responses are stored in these records.

### `time_grants`
Delivery jobs for purchased/redeemed chore time, legacy queued chore rewards, or direct parent bonuses. New chore earnings stay in `time_ledger` until redeemed. Parents may create standalone bonuses for their own kids (5–120 minutes in five-minute steps); hooks own giver/queue state. Kids read only their own jobs; household parents can read all their kids' jobs. Parents may confirm `manual` → `manual_done`; clients cannot delete jobs.

| Field | Type | Notes |
|-------|------|-------|
| child | relation → users | required |
| assignment | relation → assignments | unique when set; legacy rewards and preserved Use now redemptions |
| redemption | relation → time_redemptions | unique when set; server-created redemption delivery |
| given_by / request_key | relation → users / text | direct bonus giver (server-owned) and retry key; unique together when key is set |
| minutes | number | required; chore reward snapshot or direct parent bonus; 5–120 in steps of 5 |
| description | text | e.g. `Chore: Dishes (10 min bonus)` |
| grant_status | select(`queued`,`granted`,`manual`,`manual_done`,`cancelled`) | delivery states; cancellation only for provably unstarted saved-time reservations |
| grant_error | text | optional, max 300 |
| grant_delivered_seconds | number | server-owned successful delivery total; never changes the original reward |
| grant_dispatch_started | bool | permanent first-publication marker for redemptions; committed before any worker file is written |

Both `time_grants` and `spend_requests` have a server-owned
`grant_window_override` boolean (default false). A household parent may call
`POST /api/paydirt/grants/{time_grants|spend_requests}/{id}/deliver-now` to
persist the override on queued, approved time. Repeating an accepted action does
not replay delivery. Direct field edits and child/cross-household actions are
rejected. Only this grant's remaining delivery bypasses PayDirt's windows;
expiry and external Family Link restrictions still apply. Deferred results may
be retried safely, while live claims and uncertain receipts remain untouched.

### `earned_badges`

Each `(child, badge)` unlock stores its original `earned_at` and awarded amount.
The first approved chore, tenth, and fiftieth award 5, 10, and 25 Grit. The
first and third achieved savings goals award 10 and 25 Grit. The first balance
crossings at 100 and 500 each award 30 saved minutes. Credits use the posting
clock and a unique ledger key. Live credits use any available bank capacity and
record the amount withheld at the cap. Badge minutes take up bank capacity and
can be redeemed through the usual flow. Badge credits are excluded from chore
streaks.

### `time_ledger` and `time_redemptions`

`time_ledger` is immutable and server-written: `child`, `kind` (`earn`, `reserve`,
`redeem`, `release`, `deduct`, `badge`), integer `minutes`, optional `assignment`/`redemption`,
unique `event_key`, and `created`. Available saved minutes include chore and
badge credits plus releases, less reservations and deductions. Delivery (`redeem`) records history without charging again. An earn's
`earn:<assignment>` key snapshots the payout and prevents double awards. An
approval at the cap can record zero credited minutes and the amount withheld in
`capped_minutes`, preserving the approval for streaks.

`households.time_bank_cap_minutes` defaults to 1,440 minutes per kid when unset.
The cap includes reserved minutes until delivery. Existing minutes survive a
lower cap, and new approvals only add minutes that fit. Kids acknowledge the
75%, 95%, and 100% warnings in the app, which remembers them on each device.

`time_redemptions` stores `child`, `minutes`, `request_key`, `cancelled`, and
`created`; `(child, request_key)` is unique. Kids can read only their own records;
household parents can read their kids' records. Collection writes are closed to
clients. Authenticated kid-only routes own the transitions:

- `POST /api/paydirt/time-bank/redeem`: `minutes` (15–60 in 15-minute steps),
  `request_key`, optional `allow_queue`. A write transaction checks available
  funds, saves the reservation and creates one linked delivery grant. A retry
  returns the same redemption, including an existing pre-cap request up to 120 minutes; a reused key with a different amount is rejected.
- `POST /api/paydirt/time-bank/cancel/{id}`: releases once only for a queued
  reservation whose permanent dispatch marker is still false. Publication commits that marker before writing a worker file.
  Manual, dispatched, partial, delivered, and uncertain outcomes cannot be cancelled.

Held minutes never expire or enter the worker queue on a window opening. Parent
approval awards them without another redemption approval or Grit charge. New
submissions always bank; only stored legacy Use now choices may auto-reserve at
approval. A kid’s redemption outside allowed hours requires queue confirmation. Queue expiry starts at redemption, under the
existing household policy. Existing queued grants are left intact. Parent totals
separate saved available, manual reservations, pending purchase requests, and queued
remainders in expanded details. Main Kids cards show only banked available time;
the per-child section starts collapsed with totals stacked when expanded. Both
kid layouts persist an uncertain redemption key across restarts.
Delivery receipts append one history event per delivered portion; server-side
status checks serialize cancellation and first publication. Manual tasks cannot be
released because a parent may already be granting them externally. Time-paying
approvals retain the existing undo prohibition, including held-only earnings.
Rollback refuses to remove a populated minute ledger.

`POST /api/paydirt/grants/refresh` imports existing receipts only: parents are
scoped to their household and kids to their own jobs. It never dispatches or
replays a grant. Imports serialize with the cron in a write transaction, and
return changed/queued counts so foreground screens reload only when needed.
Cron publishes remaining/new jobs only after the receipt transaction commits.
The server rejects client-written delivery outcomes as before.

### `savings_goals`
Kid-owned targets; a hook marks them achieved + notifies when the balance
crosses the target. Goals without a locked dollar amount keep their stored Grit
target and show a dollar estimate when a current rate is available.

| Field | Type | Notes |
|-------|------|-------|
| child | relation → users | required; kid or parent may create/update/delete |
| name | text | required |
| target | number | Grit target at entry; also used when a current conversion is unavailable |
| target_dollars | text | locked two-decimal dollar amount from the kid’s effective rate when the target was set; blank for legacy goals and when conversion is unavailable |
| target_goods_rate | number | effective Grit-per-dollar rate at entry; at a different rate, progress uses the locked dollars converted at the current rate |
| achieved | bool | hook-set |
| achieved_at | date | hook-set |
| auto_save_percent | number | percentage-based notification on positive credits; no balance transfer or reservation |
| details | text (max 500) | optional notes shown when the goal is expanded |

### `chore_templates`
Household-saved chore blueprints (name, description, reward, type, cadence, `photo_required`, `photo_half_credit`, `race`, `reminder_time`, `max_per_period`) that pre-fill the create-chore form.

### `chore_proposals`
A kid pitches a chore + asking price; a parent approves (client creates the
real chore + assignment) or declines.

| Field | Type | Notes |
|-------|------|-------|
| household | relation → households | required |
| child | relation → users | proposer; create rule: self only |
| name | text | required |
| description | text | optional |
| reward_requested | number | required; parent may approve at a different reward |
| status | select(`pending`,`approved`,`declined`) | parents resolve |
| resolved_by | relation → users | parent |
| decline_reason | text | optional parent feedback on decline |

### `broadcasts`
A one-liner from a parent to every kid in the household. Creating a record
triggers the ntfy fan-out hook. Read-only history after creation (no
update/delete rules).

| Field | Type | Notes |
|-------|------|-------|
| household | relation → households | required |
| sender | relation → users | parent; required |
| message | text | required |

### `broadcast_replies`
A kid's one-tap canned answer to a broadcast (`ok`, `question`, `later`, `please`; see
[packages/shared/src/broadcastReply.ts](../packages/shared/src/broadcastReply.ts)). One per kid per broadcast (unique index);
kids create their own, no update/delete. The notification hook pings every parent with the
reply and the original message.

| Field | Type | Notes |
|-------|------|-------|
| broadcast | relation → broadcasts | required; cascade delete |
| child | relation → users | must be the caller; required |
| code | select | ok / question / later / please |

### `shopping_items`

An open item is unique per household and normalized name. The server trims and collapses whitespace and folds case for matching. `requested_by` stores all requesters for the open item. A duplicate request joins the item once. `status` progresses from `requested` to `bought` or `dismissed`, with parent and time recorded for each resolution. Resolved rows remain available as history.

Parents read their household's collection, including requester names. Kids use a private endpoint that returns only their own items and omits other requesters. All writes use server routes. Kids can create up to ten new items per rolling 24 hours. The tick batches new child requests to parents, and marking an item bought notifies its child requesters. Dismissal is silent.

### `expiry_warning_markers`

Server-only last-sent household dates for the one-day and seven-day Grit expiry warnings. Each child has at most one marker row. Inbox deletion does not affect the marker.

### `inbox`
Per-user copy of every push the server sends (also during quiet hours), so
people can review and clear past alerts. Owners can read and delete their own alerts. Parents can read alerts of children in their household for the read-only mobile preview. Clients cannot create or edit alerts. Written by `logToInbox()` in [lib/ntfy.js](../pocketbase/pb_hooks/lib/ntfy.js); the daily
cron prunes unarchived items older than 30 days. Archived alerts are retained; resolving their linked action still removes them. Deleting an item never affects real data.

| Field | Type | Notes |
|-------|------|-------|
| user | relation → users | owner; required |
| title | text | required |
| body | text | |
| type | text | push type, e.g. `broadcast`; `broadcast_sent` is the sending parent's copy |
| source | text | server-owned action target (`collection:id`); resolving/deleting the target removes its actionable alerts |

Assignment, suggestion, spend, help, broadcast-reply, and manual-grant actions
clear their linked reminders after success. Broadcast replies clear only the
replying child's reminder. Informational alerts remain dismissible. Older
unlinked alerts remain available for manual clearing; titles are not used to
guess which record an alert belongs to.

### `archives`
Personal display preferences, separate from the source records and ledger.
Each immutable row has a required `user` relation and exactly one source relation:
`inbox`, `kudos`, `assignment`, `spend_request`, or `time_grant`. Unique partial
indexes prevent duplicate archives for the same user/source. Source deletion
cascades to its archive row. Owners and same-household parents can read a child’s archive preferences. Only the owner can delete a preference. Creation validates access and forces the current user as owner. Only approved
chores and settled screen-time grants are eligible; pending work stays visible.

Archive creation hides the item for that viewer; deleting the preference restores
it. Neither operation changes payout, acknowledgement, badge totals, or the
source record. Clients filter personal archive IDs while filling history pages,
so hidden records do not create empty pages or change another user's feed.
Archived views expand the original record instead of keeping a stale copy.
Migration rollback refuses while preferences remain; restore them first.

## Hooks (implemented)

Live in [pocketbase/pb_hooks/](../pocketbase/pb_hooks). PocketBase runs each handler in an isolated VM, so shared helpers are `require()`'d **inside** each handler (see [lib/ntfy.js](../pocketbase/pb_hooks/lib/ntfy.js)).

1. **transaction → balance** ([currency.pb.js](../pocketbase/pb_hooks/currency.pb.js)): on `currency_transactions` create, increment `users.balance` by `amount`. The ledger row and balance update commit together. A `users` update that does not change `balance` re-reads the stored value in its write transaction, so a stale record cannot overwrite a newer balance.
2. **assignment approval → pay** ([currency.pb.js](../pocketbase/pb_hooks/currency.pb.js)): on `assignments` update to `approved`, pay by the chore's `pay_mode` ([lib/chorePay.js](../pocketbase/pb_hooks/lib/chorePay.js)): an `earn` transaction for `reward` (`bucks`/`both`) and/or an immutable `time_ledger` earn for `reward_minutes` (`time`/`both`). The assignment write transaction owns minute earning and reservations for stored legacy Use now choices; new API submissions are bank-only. A `time`-only approval has no earn row, so the streak is refreshed directly (`computeStreak` counts minute-earn days and legacy chore-grant days, excluding later redemptions and direct parent bonuses). Kid weekly recaps include chore-earned minutes from `time_ledger` earn rows and the approximate dollar value of positive Grit credits at the current effective goods rate. Known gap: the parent digest, `ActivityReport` and currency ledger views still total bucks only (chore counts, streaks and badges do count time chores).
3. **spend approval → spend** ([currency.pb.js](../pocketbase/pb_hooks/currency.pb.js)): on `spend_requests` update to `approved`, guard the balance first, then create a `spend` transaction for `−amount`. On API create, a request is forced `pending` with a positive `amount`; screen-time requests are priced server-side (client `amount` ignored).
4. **approval undo → reversal** ([currency.pb.js](../pocketbase/pb_hooks/currency.pb.js)): on `assignments` update *out of* `approved`, create a compensating `manual_adjustment` for the net of that assignment's own ledger rows (not the chore's current reward, which may have been edited). Undo is therefore a single status change; the ledger can't drift from the status. An assignment with a minute-earn ledger row or legacy `time_grants` row can't be undone (Family Link grants are additive); [guards.pb.js](../pocketbase/pb_hooks/guards.pb.js) blocks it by recorded earnings, not by the chore's current mode.
5. **kudos award → credit + notify** ([kudos.pb.js](../pocketbase/pb_hooks/kudos.pb.js)): a parent-only, household-scoped award is normalized by the server, writes one linked `kudos` credit, and sends the recipient "Great work" push. A child may only mark their own unseen award as seen; all other fields stay immutable.
6. **ntfy notifications** ([notifications.pb.js](../pocketbase/pb_hooks/notifications.pb.js)): fire on chore assigned, completed (→parent, except when a parent undoes an approval), approved/rejected (→child), spend submitted (→parent), spend resolved (→child), broadcast created (→all children). Set `NTFY_DISABLED=1` to suppress sends (use for test runs — the seeded topics are real public ntfy.sh topics).
7. **approval guard** ([guards.pb.js](../pocketbase/pb_hooks/guards.pb.js)): block non-parents from setting an assignment to `approved`/`rejected`/`closed`, from touching settled (`approved`/`closed`) assignments, and from invalid swap moves (owner can't reassign directly; the swap target may only accept or decline). Resubmitting a `rejected` chore requires a freshly uploaded photo, even when the chore doesn't normally need one. On `users`, a non-parent self-edit may change only `up_endpoint`/`ntfy_topic` (and their own password); every other field is parent-only.
8. **race close** ([races.pb.js](../pocketbase/pb_hooks/races.pb.js)): first approval of a race chore closes every other open assignment for it and tells the losing kids who won.
9. **balance reactions** ([lib/balanceReactions.js](../pocketbase/pb_hooks/lib/balanceReactions.js), called from [currency.pb.js](../pocketbase/pb_hooks/currency.pb.js) right after the balance update so it never reads a stale balance): on each ledger entry — mark crossed savings goals achieved (+notify), fire the bank-threshold nudge on each upward crossing, maintain `streak_count`, and grant streak milestone bonuses (3/7/14/30 days).
10. **engagement notifications** ([notifications.pb.js](../pocketbase/pb_hooks/notifications.pb.js)): kid rejection replies and swap offers ping the relevant party; parent reactions ping the kid; proposals ping parents on create and the kid on resolve; a kid flagging `needs_help` pings parents. Every send is also logged to `inbox`.
11. **screen-time grants** ([familylink.pb.js](../pocketbase/pb_hooks/familylink.pb.js)): protect submitted spending terms, settled decisions, and server-owned grant fields; approval sets the grant state and publishes committed purchases to the worker queue. Parents may confirm manual completion. `time_grants` (redeemed chore time and parent bonuses) use the same queue and states; the cron reconciles both collections.
12. **pay-mode validation** ([guards.pb.js](../pocketbase/pb_hooks/guards.pb.js) → [lib/chorePay.js](../pocketbase/pb_hooks/lib/chorePay.js)): every chore/template create or edit must pay something valid (reward above 0 for bucks, minutes in steps of 5 up to 120 for time) and stores only what the mode pays. Mirrors [packages/shared/src/chorePay.ts](../packages/shared/src/chorePay.ts).

## Cron jobs ([scheduler.pb.js](../pocketbase/pb_hooks/scheduler.pb.js) → [lib/scheduler.js](../pocketbase/pb_hooks/lib/scheduler.js))

The single household's timezone (`grant_timezone`, default `America/Los_Angeles`) governs cron wall-clock schedules and calendar days, independently of the host/device timezone. Changes apply without restarting. Timestamps remain UTC; timers and expiry use elapsed time. Reports and date labels use household time.

Daily recurring limits reset at household midnight. A pending approval from yesterday does not block today's occurrence; existing unfinished/rejected work remains open. Assignment creation is transactional and retried each minute, including after downtime. Each daily chore gets at most one automatic occurrence per kid per day; parents can still override manually. Weekly/monthly rolling repeat windows anchor on the kid's last *used* occurrence — the newest of creation, completion, or approval — so approving a week-old submission cannot mint the next occurrence until the cadence actually elapses; rows created before a `due_time` was added (empty `due_at`, so the deadline check can't run) fall back to the same anchor. On a race chore, an approval that decides *today's* occurrence (row created today, approved today) suppresses fresh occurrences for every kid until the next household midnight — approving an older row still opens today's race.

Manual triggers for tests/debugging: `POST /api/paydirt/cron/{tick|daily|digest|kid-recap|allowance}` (superuser only). All sends respect `NTFY_DISABLED` and skip `paused` households.
The separate Family Link reconciliation job lives in [familylink.pb.js](../pocketbase/pb_hooks/familylink.pb.js); it processes explicitly approved purchases regardless of household scheduling pauses.

| Job | Schedule | Does |
|-----|----------|------|
| paydirt_tick | every 10 min | approval nudges (`nudge_hours`), daily chore reminders (`reminder_time`), deadline escalation (`due_at`: 24h → 2h → overdue, parents pinged on overdue), kid one-shot reminders, per-kid chore summary (`digest_*`), batched shopping requests |
| paydirt_recurring | every minute | create due recurring assignments, including the new daily occurrence after household midnight; skip kids in the chore's `stopped_kids`; preserve previous pending approvals; close daily occurrences left `assigned`, or `rejected` and untouched, since before household midnight so they cannot freeze the chore (history stays in the timeline) |
| paydirt_daily | 03:00 | currency expiry (`expiry_days`, per-kid ledger replay oldest-first via `expiryLapse`, one compensating negative adjustment capped at balance), streak refresh (zeroes broken streaks), recurring chore auto-assignment (silent: `assignments.auto_created`, no per-chore push; re-creates assignments for recurring chores when no open one exists per kid) |
| paydirt_digest | Sun 18:00 | weekly per-kid summary (chores, earned/spent, balances, pending count) to parents |
| paydirt_kid_recap | Sun 10:00 | per-kid weekly recap (Grit earned + current-rate dollar equivalent, chore-earned minutes, approved chores, nearest goal); skips `paused` households |
| paydirt_allowance | daily 06:00 | pays the scheduled allowance when due (`allowance_*`), notifies kids |
| paydirt_familylink | every minute | repair missed queue publication and import grant receipts; notify parents of manual recovery |

## Design decisions

- **Cached balance vs. computed**: balance is a cached field on `users`, kept correct by hook #1. The ledger remains the source of truth; transactions are append-only (no edits/deletes) so the cache can't drift. Voiding happens via compensating entries, never edits — approval undo (hook #4) is the canonical example.
- **Assignments carry status, no separate `completions` collection**: the status flow is enough. The race mechanic (first approval wins) is handled by [races.pb.js](../pocketbase/pb_hooks/races.pb.js) closing losing assignments on the existing `assignments` collection.
- **Reward not snapshotted on assignment**: the `earn` transaction (and the `time_ledger` earn for minutes; legacy rewards use `time_grants`) records what was actually awarded, so it is the snapshot. Changing a chore's reward or pay mode later doesn't rewrite history.
