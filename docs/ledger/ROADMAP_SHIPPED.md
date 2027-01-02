# Shipped Roadmap Items

**TL;DR:** Completed work with recorded implementation/verification evidence, followed by historical entries. Unfinished acceptance work is tracked in [ROADMAP.md](../../ROADMAP.md) and the [acceptance plan](../plans/feature-acceptance.md); old caveats are resolved only where later evidence is recorded.

## Shipped index

- [x] 2027-01-01 — Web header fits its buttons on phones (local implementation)
- [x] 2027-01-01 — Overview four-week average beside weekly potential (local implementation)
- [x] 2026-12-31 — Take a kid off a recurring chore (local implementation)
- [x] 2026-12-31 — Web tab bar fits a phone screen (local implementation)
- [x] 2026-12-28 — Kid asks for more time (local implementation)
- [x] 2026-12-28 — Activity heatmap (local implementation)
- [x] 2026-12-27 — Parent alerts for economy thresholds (local implementation)
- [x] 2026-12-27 — Kid history wrap (local implementation)
- [x] 2026-12-27 — Mobile form spacing (local implementation)
- [x] 2026-12-27 — On-demand chore conversations in parent review (local implementation)
- [x] 2026-12-19 — Calendar badges shipped
- [x] 2026-12-19 — Second badge batch backend deployed and historical Grit credits posted
- [x] 2026-12-19 — Badge expansion first batch deployed and historical unlocks posted
- [x] 2026-12-19 — First-unlock badge rewards and historical repair deployed; owner accepted streak-payment discrepancies
- [x] 2026-12-14 — Adjustable banked screen-time cap and mandatory warnings (local implementation)
- [x] 2026-12-14 — Read-only kid preview parity (local implementation)
- [x] 2026-12-13 — Optional half credit without a photo (local implementation)
- [x] 2026-12-13 — Banked-time queue confirmation and temporary delivery windows (local implementation)
- [x] 2026-12-11 — Household shopping list (local implementation)
- [x] 2026-12-11 — Denial proof photos in private chore conversations (local implementation)
- [x] 2026-12-11 — Grit expiry warnings and My Bank forecast (local implementation)
- [x] 2026-12-11 — Tappable permanent badges, including streak milestones (local implementation)
- [x] 2026-12-11 — Active streak banner and dated streak history (local implementation)
- [x] 2026-12-11 — Read-only mobile kid home preview for parents (local implementation)
- [x] 2026-12-11 — Owner closed delivery batch controls, stale-data indicator, and sibling stats verification

- [x] 2026-12-10 — Kid settings edited one section at a time, with discard warning and sticky-header fix (local implementation)
- [x] 2026-12-02 — Sibling stats household setting and hidden-value query fix (local implementation)
- [x] 2026-12-02 — Fixed stale user saves overwriting cached Grit balances; owner deployed and repaired production
- [x] 2026-11-29 — Parent dashboard stale-data indicator (local implementation)
- [x] 2026-11-29 — Owner reconciled the production Grit balance cache

- [x] 2026-11-29 — Owner accepted the parent parity, expiry preview, receipt refresh, and Grit payment rollout
- [x] 2026-11-29 — Bulk-delivery results and grant trace links (local implementation)

- [x] 2026-11-28 — Kid-to-kid Grit payments (local implementation)

- [x] 2026-11-24 — Parent field/action parity verified on web and native components
- [x] 2026-11-24 — Read-only expiry previews verified on parent web/mobile
- [x] 2026-11-24 — Foreground delivery receipt refresh verified with cron recovery retained

- [x] 2026-11-24 — Owner verified camera recovery, bank-first rewards and delivery visibility on devices

- [x] 2026-11-23 — Owner accepted release 99b42de and confirmed parent-device Deliver now
- [x] 2026-11-23 — Scheduled backup metadata and fresh restore verified (4 users, 126 matching transactions)

- [x] 2026-11-23 — Parent Deliver now controls and stale purchase publisher fix (implementation)

- [x] 2026-11-23 — Kid weekly recap formatting includes chore-earned screen minutes and current-rate dollar value

- [x] 2026-11-22 — Optional timer proof with explanation and parent review (local implementation; rollout/device checks pending)
- [x] 2026-11-22 — Legacy 75/120-minute bank retry compatibility and persisted native retry coverage
- [x] 2026-11-22 — Conversation send limits with retry-safe, editable drafts on web/mobile (local implementation; rollout pending)

- [x] 2026-11-21 — Visible time-delivery outcomes and nightly read-only ledger monitoring (local implementation; rollout/device acceptance pending)

- [x] 2026-11-21 — Local backup restore drill: real household backup boots and all 116 ledger transactions reconcile

- [x] 2026-11-20 — Security dependency remediation: Next.js, Forge, minimatch, and Expo CLI/Zod (local verification; release pending)

- [x] 2026-11-09 — Clear saved-time amount selection and one-hour cap (`fdb9ae7`; local implementation, rollout/device check open)
- [x] 2026-11-09 — Top-right recent-approval reactions on web/mobile (`7efb672`; local implementation, native visual check open)
- [x] 2026-11-09 — Launcher/favicon transparency and coin/check status icon (`9f1067d`; local implementation, installed-device check open)

- [x] 2026-11-09 — Chore conversations, private decision history, and compact/expandable per-child time totals (local implementation; rollout/device acceptance remains in ROADMAP)

- [x] 2026-11-09 — Kid-controlled earned-time bank, 15-minute redemptions, and parent web/mobile totals (local implementation; deployment/device acceptance remains in ROADMAP)

- [x] 2026-11-08 — Owner confirmed Android typing fix and parent layout/archive/help walkthrough on the shipped app

- [x] 2026-11-08 — Owner confirmed the tablet/recurring batch shipped and pushed (`3d993c0`); native emulator evidence remains recorded under 2026-11-06

- [x] 2026-11-08 — Glob cancellation vulnerability patched to 14.0.2; synchronous/asynchronous traversal and abort smoke checks pass locally

- [x] 2026-11-06 — Tablet header actions and recurring due-day native acceptance passed on isolated API 34 emulator; deployment remains separate

- [x] 2026-11-06 — Recurring deadline arithmetic no longer inherits host DST gaps; fail-before/pass-after verified locally

- [x] 2026-11-06 — Web partial-credit control and resubmission context polished and browser-verified

- [x] 2026-11-06 — Multiple delivery windows persist; stale concurrent chore approvals cannot pay twice

- [x] 2026-11-06 — Tablet APK update handoff restored by correcting its saved APK handler

- [x] 2026-11-06 — `just ship` warns on uncommitted files and continues; build/deployment failures still stop it

- [x] 2026-11-06 — `just conn` skips unavailable devices successfully; mDNS endpoint parsing fixed

- [x] 2026-11-04 — Rapid-approval queue preservation and pending/approved/rejected limit counting verified against live PocketBase

- [x] 2026-11-04 — Family Link early-bonus allowance-loss report ruled out on device: normal daily time resumes after the bonus expires

- [x] 2026-11-02 — Tier 2 APK self-update confirmed on the remaining tablets
- [x] 2026-11-02 — Family Link automatic grants verified in production (real purchase and chore time grants land on the tablets)
- [x] 2026-11-02 — Mobile header menu (Theme / Alerts / Sign out, unread dot), grit dialog with dollars and screen minutes per kid and combined (web + mobile), `kids_see_balances` household setting
- [x] 2026-11-01 — Per-kid daily chore summary push; silent 3 AM recurring assignments
- [x] 2026-10-31 — Per-chore pay mode (bucks, screen time, or both)
- [x] 2026-10-31 — Advisory chore limits, streak bonuses, economy tuning
- [x] 2026-10-31 — One-command deploy (`just ship`) and in-app update fixes
- [x] 2026-10-23 — Go live on bb
- [x] 2026-10-29 — Age-grouped starter chores: shared catalogue, web picker, and CLI seeding (mobile acceptance tracked separately)
- [x] 2026-10-29 — Alert inbox (bell on mobile, Alerts tab on web), `needs_help` parent notification fix
- [x] 2026-10-29 — Host backups (nightly PocketBase zips + `backup-pull`), `push-updates`, `host-reset`/`go-live` onboarding
- [x] 2026-10-21 — Android unit tests wired into `just test` + CI (`test-android`, setup-java; confirmed 2026-10-29)
- [x] 2026-10-25 — Phase 2 spike: Family Link API grant
- [x] 2026-10-22 — App auto-updates (Tier 2 — version check + APK prompt)
- [x] 2026-10-22 — Feature explanation tooltips
- [x] 2026-10-22 — Approval queue photo grid
- [x] 2026-10-22 — Kid 'I need help' flag
- [x] 2026-10-22 — Kid weekly recap
- [x] 2026-10-22 — In-app ledger view
- [x] 2026-10-22 — Scheduled allowance (payday)
- [x] 2026-10-22 — Auto-save to savings goals
- [x] 2026-10-22 — Parent mobile parity (settings + ledger)
- [x] 2026-10-21 — Badge shelf, balance count-up, coin-pop celebrations, and calm-mode toggle (delivered subset)
- [x] 2026-10-21 — On-theme currency presets
- [x] 2026-10-21 — Verified Pixel 8 kid/photo/spend/push/connectivity checks (remaining journeys stay active)
- [x] 2026-10-21 — Phase 2 spend-approved notification trigger
- [x] 2026-08-17 — Notification deep links
- [x] 2026-08-17 — Offline / unreachable-backend UX
- [x] 2026-08-17 — Scheduled-job test coverage
- [x] 2026-08-12 — Ledger integrity verifier
- [x] 2026-08-12 — CI pipeline (GitHub Actions)
- [x] 2026-07-06 — Second parent support (co-parent)
- [x] 2026-06-28 — ntfy onboarding flow
- [x] 2026-06-10 — MVP, Phase 1, and Phase 1.5 (migrated 2026-10-21)


## Adjustable banked screen-time cap and mandatory warnings (2026-12-14)

The household cap defaults to 24 hours per kid and is editable in minutes on
web and mobile. Both kid layouts require an **I understand** acknowledgment at
75%, 95%, and 100%. The full warning is red. Parents can see the tier on web
and mobile. Pending redemptions occupy space until delivered, so a cancellation
can return its minutes. Approval records the minutes that fit and the amount
blocked by the cap. Reducing a cap preserves existing minutes.

## Kid settings one-editor redesign (2026-12-10)

Local implementation; not yet deployed. Device acceptance remains under
*Edit-panel native acceptance* in the [roadmap](../../ROADMAP.md#known-issues).

- Kid settings on web and mobile show current values and open one editor at a
  time, with a named Save and a warning before unsaved changes are discarded.
- Web sticky edit headers now sit below the app bar and tabs (was a known issue);
  Playwright hit-tests Save after scrolling and checks the editor stacks.
- Verification: `just test-all`, web screenshots at 1280 and 390 px, and the
  delivery-hours editor on the emulator against a local backend.

## Saved-time selection, reactions, and icon refresh (2026-11-09)

Dates below are the implementing commit dates. These are local implementation
records; deployment and outstanding native checks remain in the
[roadmap](../../ROADMAP.md#release-checks-for-implemented-work).

- **Saved-time amount selection (`fdb9ae7`):** both kid layouts use 15-minute
  steps capped at the saved balance or 60 minutes per new request. The Use button
  names its amount, success confirms the requested minutes, and extra totals and
  history start collapsed. Use now also caps at one hour and saves excess earnings.
  Existing larger retry keys retain their original results; queued jobs are unchanged.
  Fail-before/pass-after UI/server regressions pass. Verification: 8 native bank
  integrations, 15 bank API integrations, 490 workspace tests, 3 icon checks,
  Android unit tests, lint and typecheck. Physical-device UX remains unconfirmed.
- **Recent-approval reactions (`7efb672`):** web/mobile use a non-wrapping top-right
  header group separate from Conversation and other actions. Phone-width Playwright
  and native component regressions failed before the fix and passed afterward;
  all 5 conversation component integrations, lint and typecheck passed.
- **Launcher/status icons (`9f1067d`):** transparent launcher/favicon artwork,
  warm adaptive backgrounds, dedicated coin/check notification drawable, native
  version 1.0.1. Header artwork unchanged. Three icon checks and Android compilation/
  unit tests passed; installed launcher/themed/notification appearance remains open.

## Chore conversations and compact time totals (2026-11-09)

Implemented locally; backend/APK deployment and physical-device acceptance remain
in ROADMAP. Further server-free work remains deferred.

- Parent web/mobile and both kid layouts open a private occurrence-specific
  conversation. Send message is separate from Approve/Reject. Kids may submit a
  note with the existing camera/timer proof; messaging never changes payout,
  status, timer state, or the need for parent approval.
- Owner-approved defaults: text only, 1,000-character messages, no edit/delete,
  corrections via follow-up replies, history retained with the occurrence, and
  replies available before and after approval. Legacy feedback and decision
  events remain in context. Known old submission/approval dates are preserved;
  unknown authors and last-update dates are labelled honestly.
- Server-owned authors/audiences, transactional event ordering, unique retry
  keys, and persisted per-user drafts protect attribution and uncertain sends.
  Personal archives remain independent. Alerts open the exact thread; native
  push routing resolves an authorized inbox record. Web dialogs use native
  keyboard/focus handling and preserve drafts on Escape/reopen.
- Privacy regressions fail before/pass after: sibling reads of legacy feedback
  are blocked, and reassignment clears legacy copies while preserving the old
  kid's private timeline. A migration regression also proves Autodate no longer
  replaces known legacy timestamps. Populated histories block rollback/deletion.
- Main Kids cards show only banked available time. Mobile child detail and web
  child cards start with a collapsed bank section; expanded totals stack saved,
  reserved, requested, and queued minutes, followed by history. Both kid layouts
  retain their Use time flow. Native and browser layout tests detect the previous
  single wrapped line.
- Verification: 490 unit tests, 3 icon checks, 12 Android tests/compilation,
  102 shared API integrations, 10 native integrations, and 32 headless browser
  journeys. Changed bank/dialog flows receive focused browser rechecks. Browser
  verification isolates external Google font hosts; it does not prove font
  fidelity or physical-device keyboard/notification behavior. Lint/typecheck pass.

Original requested scope:

- **Conversation on a chore submission (requested 2026-11-09; requested)** — replace the decision-coupled “approve with comments” interaction with a private thread attached to the individual assignment/occurrence. Kids can include details or questions with their submission and reply later. Parents can ask a question or send a message without approving or rejecting; messaging alone never changes status, payout, or timer state. Keep quick approval available and preserve existing approval/rejection feedback in context.
  - **History and audience:** retain author, household-timezone timestamp, messages, and decision events in the item's history. Scope access to the assigned kid and authorized household parents; notification links reopen that item/thread. Personal archiving must not delete the conversation or hide it from the other participants. Specify edits/corrections, retention and attachment scope before implementation; a general family chat is outside this item.
  - **UX and acceptance:** provide distinct Send message, Approve and Reject actions on parent web/mobile, plus submission notes/replies in both kid layouts. Preserve drafts on failure; dedupe retry sends; notify participants without exposing sibling data. Test question → kid reply → later approval, messages on pending/returned/approved items, status/payout unchanged by messages, and complete thread recovery from history. Reuse existing note/feedback/notification seams where possible, but do not cram a multi-message thread into the one approval-comment field. Include encrypted thread access/retention in server-free parity.


## Earned-time bank and parent totals (2026-11-09)

The original 120-minute limit below was superseded by the [one-hour-cap implementation](#saved-time-selection-reactions-and-icon-refresh-2026-11-09).

Implemented locally; deployment and physical-device acceptance remain in ROADMAP.

- Kids choose Bank (default) or Use now at submission, including photo proof.
  Approval awards immutable held-minute earnings for time/both chores. Use now
  reserves whole 15-minute blocks; smaller remainders stay saved.
- Both kid layouts offer Use time in 15-minute steps, 15–120 per delivery under
  the existing worker limit. No second approval or extra Grit charge. Held time
  never expires or drains when a window opens; after-hours use requires explicit
  queue consent. Existing queued rewards and purchased time retain their state.
- Minute earns/reservations/releases and partial-delivery history are immutable.
  Transactions and unique keys prevent duplicate awards, overdrafts and retry
  grants. Mobile persists uncertain requests across restarts. Cancellation only
  releases queued time that has never been published; a permanent dispatch marker
  is committed before the worker sees a job. Manual and uncertain outcomes remain
  reserved for parent review. Time-paying approvals retain the existing undo prohibition.
- Parent web/mobile summaries and details separate saved available minutes,
  manual reservations, pending purchase requests, and queued remainders. Both kid
  layouts show their own totals/history. Sibling grant and purchase-request reads are blocked; regression tests reproduced
  both old exposures before the restrictions were applied.
- Streaks count held-minute earn dates and legacy chore rewards, excluding later
  redemptions and direct parent bonuses. A real API regression test reproduced
  bonus-driven streak inflation before the fix.
- Automated evidence: real-PocketBase accounting, concurrent approvals/debits,
  cancellation versus first publication, manual confirmation, lost-response/restart retries,
  rollback protection, legacy queue preservation, split delivery, and realtime
  parent/kid totals and foreground catch-up after missed realtime events.
- Verification: 488 workspace unit tests, 3 icon checks, 12 Android tests,
  93 shared API integrations, 5 native component integrations, and 30 headless
  Docker Playwright journeys. Lint and typecheck pass. An earlier development
  browser run timed out on Add chore stability; the frozen-source full run
  passed all 30 without retries. Physical-device acceptance remains pending.

Original requested scope:

- **Kid-controlled earned-time bank and parent totals (requested 2026-11-09; planned)** — let kids save chore-earned screen minutes instead of automatically activating/queuing them. Include chores paying time alone or time plus Grit. A kid can express Bank / Use now when submitting or collecting the reward; only parent approval actually awards minutes. Default selection and exact collection UI need design. Preserve the immutable earned-minute snapshot and avoid changing existing queued grants silently.
  - **Held is not queued:** saved minutes remain available until the kid explicitly redeems a chosen amount. A delivery window opening must not automatically drain the saved bank. Existing “banked” window remainders are queued automatic delivery, so distinguish that state and wording from the new held balance. Spending saved minutes must not charge Grit again. Decide parent re-approval requirements, allowed increments, cancellation, expiry, and how a request made outside allowed hours behaves; never silently convert Bank into “deliver next morning.”
  - **Parent visibility:** show each kid's saved available minutes in the Kids summary and kid detail on both web and mobile. Show reserved/requested minutes and minutes already queued for delivery separately; expose earned/redeemed adjustments in history. Both kid layouts show their own saved total and a simple Use time action. No sibling balance access.
  - **Accounting and acceptance:** immutable earn/reserve/redeem/release records, server validation and idempotency; concurrent redemptions cannot spend the same minutes twice. Test bedtime chores → next-morning window opens with saved balance unchanged → kid later uses only part of the balance → only that portion is delivered under current windows/restrictions. Cover offline retries, split delivery, cancellation, concurrent parent actions, rejected/undone chore approvals, and parent/kid realtime totals. This is separate from remaining daily Family Link time: it measures PayDirt-held minutes, not Google's remaining allowance. Include this lifecycle in the server-free parity model.


## Archived entries

### 2027-01-01 — Web header fits its buttons on phones

- **Web header is cramped on phones (2026-12-31)** — at 390px the header buttons wrapped to two rows but the bar stayed 64px high, so the top row was cut off. The bar now grows with its buttons and stays one 64px row on desktop. No button was removed or hidden.
- The sticky tab bar and sticky edit headers follow the measured header height. At 700px and below the palette popover hangs from the header's right edge, so it stays on screen.
- Headless Chromium checks cover 360, 390, 540, 700 and 1280px, the paused label, resizing, edit headers and the popover. The header-fit checks were confirmed to fail without the fix. Real-device checks have not been run.

### 2027-01-01 — Overview four-week average beside weekly potential

- "Weekly potential per kid" is a perfect-compliance ceiling, and nothing beside it showed what a kid really earned.
- Web and mobile now show an average in Grit per week next to the potential. Both use `trailingWeeksRange` and `weeklyAverage` in [overview.ts](../../packages/shared/src/overview.ts).
- The window is the last four full Monday-Sunday weeks in the household timezone. It counts the same earnings as "Earned", including one-off chores and streak bonuses. A new kid is divided by their own full weeks, and shows "–" before the first one.
- Fixed on the way: the three Overview range queries compared "T" timestamps with PocketBase's space-separated ones. They dropped rows early on the first day and admitted extra rows on the end day, so past period totals can differ slightly.
- Shared unit tests, a native component test and a web browser test cover it. Owner rollout is separate.

### 2026-12-31 — Take a kid off a recurring chore

- Before this, the daily scheduler kept assigning a recurring chore to every kid who had ever had it. The only way to stop it was to archive the chore for everyone.
- Parents now take one kid off with "Take off" on web or × on the mobile chip, after a shared confirmation. The server records the kid in `chores.stopped_kids` (migration `1717000070`) and closes their unfinished occurrence in one transaction. Submitted work still waits for approval.
- The scheduler, the assign ticks and the bonus-offer suggestions all respect the list. A manual assignment puts the kid back on; a bonus offer does not.
- Disposable PocketBase tests cover the scheduler skip, the return, submitted work and the parent, household and one-off guards. A native component test covers the chip, and headless Chromium covers cancel, take off and reassign. The scheduler and chip tests were confirmed to fail without the fix.
- Update the server before installing the new APK, because the action needs the new route.

### 2026-12-31 — Web tab bar fits a phone screen

- The six tabs need about 644px, so phones scrolled the page sideways. At 700px and below the tabs now form two rows of three, and the Approvals badge sits on the tab's corner.
- Headless Chromium checks the page width and tab visibility on every tab at 390px and 1280px, and that tab names and a two-digit badge fit at 360px. Both checks were confirmed to fail without the fix.

### 2026-12-28 — Kid asks for more time

- Both kid layouts send and show one private request with an optional 240-character note and a one-hour cooldown. Parents on web and mobile can decline with a preset or offer an eligible chore. Suggestions rank by the least recent household approval. Parents can change the bonus in five-minute steps.
- Offers create a private one-off assignment with fixed normal pay and bonus terms. Proactive nudges are off by default and limited per kid per household day when enabled. Standalone parent bonus time stays available.
- Approval credits the held bank. The optional daily cap counts only bonus minutes credited on the household approval day, after normal minutes take priority within the bank limit. Work over the cap stays ready for review. Explicit redemption starts delivery.
- Ten disposable PocketBase tests cover concurrent replies and approvals, transactional alerts, request and assignment privacy, cooldown, nudges, recurring and race isolation, snapshots, clipping, and redemption. Native components cover both kid layouts and the parent reply actions. Headless web covers the offer, denial, nudge, and cap-blocked approval followed by a retry with the original pay.

### 2026-12-28 — Activity heatmap

- Parent web and mobile Activity reports include one household grid of 364 days. Kids see only their own approvals. Calm and Simple modes show a current-month strip.
- Days use the household timezone and a fixed count scale of 0, 1, 2, 3, and 4 or more approvals. Select a day for its date, approved chore count, and net posted Grit linked to those assignments. The feature uses existing records.
- Shared tests cover date boundaries, including a skipped local midnight, empty days, posted Grit, and intensity. Disposable native tests cover tapping the parent and kid calendars, layout ranges, and kid privacy with sibling stats enabled. Headless Chromium at 320 px covers aggregate rewards, household dates, tap, arrow keys, and Home/End.
- A per-kid filter on the parent grid remains an optional follow-up.

### 2026-12-27 — Parent alerts for economy thresholds

Parent web and mobile Household settings expose three optional weekly ceilings. A household setting applies to each child separately. Blank or zero turns it off.

- **Potential dollars** use the Overview's perfect-compliance estimate for assigned recurring chores and the child's effective goods rate. Assigning or repricing relevant chores checks the limit.
- **Earned dollars** use positive posted chore earnings and the child's effective goods rate. The Overview's household aggregate uses the household rate.
- **Screen minutes** use posted time-bank earnings and paid purchases. The purchase's ledger debit sets its week. A later redemption adds no further earned minutes.
- Strict ceilings use the household's Monday-to-Sunday week. Parents get one informational inbox alert per child, metric, and week. Vacation suppresses alerts. The notification worker queues delivery where configured. Otherwise the periodic job sends the push after the assignment or approval returns.
- Assignment and ledger write guards keep assignments within one household and keep ordinary parent adjustments distinct from system earnings and spending.

Seven disposable PocketBase integration cases cover weekly boundaries, threshold equality, concurrent deduplication, vacation, purchase timestamps, authorization, and deferred delivery. Native and narrow headless browser regressions cover the settings controls and persistence. The browser also verifies that a real assignment produces the parent alert. Device push acceptance remains open.

### 2026-12-27 — Kid history wrap

My History lets long chore names wrap and lets combined Grit and time rewards move to the next line within the card. The PocketBase-backed native component regression covers the standard kid screen and the parent preview with a long name and combined reward.

### 2026-12-27 — Mobile form spacing

The shopping request, add-goal, partial-credit, and Send back forms use an 8 dp gap between controls. The goal target and Add button can wrap. Native component regressions check the gaps, item and goal creation, and photo attachment during review.

### 2026-12-27 — On-demand chore conversations in parent review

Android resubmission alerts for completed chores leave the parent free to approve from Approvals. The parent can still open the thread from the card or a conversation alert. Native component tests cover notification routing. The browser regression approves both an ordinary completion and a photo-backed resubmission from their approval cards.

### 2026-12-19 — Calendar badges

The owner ran `just ship` at `efbd6ad` for the calendar badges, badge catalog
scroll restoration, and recognition repair fix. Device validation and the
combined historical preview are pending.

- **All Clear:** when a parent approves the child's last currently due chore, award 1,000 Grit and 2 hours of bonus time if every active chore assigned to that child that is currently due is complete. Exclude sibling-assigned, archived, and not-yet-due chores. Difficulty: very hard and potentially rare.
- **Daily Doer:** 3/7/14/30 consecutive calendar days with at least one eligible chore earn 15/30/60/120 bonus minutes, in addition to recurring streak payouts. Difficulty: moderate through very hard. Count the household calendar day of submission after approval. Award each tier once; bank the minutes that fit.
- **Weekend Warrior:** complete at least one approved chore on both Saturday and Sunday for 4 weekends to earn 50 Grit and 60 bonus minutes. Count only weekends with submission-time evidence that the child had an active chore due on each day. The weekends need not be consecutive. Difficulty: moderate.

### 2026-12-19 — Second badge batch

Backend `c0fbbdf` supports these milestones:

- **Reliable Finisher:** 10 full approvals on the first submission with no other interaction award 50 Grit.
- **Comeback Kid:** 3/10 returned chores later approved award 25/75 Grit.
- **Chore Inventor:** 3/10 distinct suggestions added by a parent award 25/100 Grit. The 10 tier adds 60 banked minutes.
- **Early Bird:** Five newly added one-time chores submitted within an hour of assignment and later approved award 25 Grit and 30 banked minutes.
- **First Spend:** 5/10 fulfilled purchases award 25/50 Grit. Parents confirm goods delivery on web or Android.

The live repair posted 50 Grit to each child for Reliable Finisher and 25
Grit to one child for Comeback Kid. Device validation is pending.

### 2026-12-19 — Badge expansion first batch

- **Big Helper:** 100/250/500/1,000 approved chores award 50/100/200/400 Grit.
- **Goal Saver:** 5/10 achieved goals award 50/100 Grit.
- **Chore Explorer:** approvals on five distinct chores earn recognition.
- **Kudos Collector:** three separate days earn recognition; ten award 100 Grit.
- **Race Winner:** 3/10 race wins award 50/100 Grit.
- **Photo Proven:** 10/50 approved chores with required photo proof award 25/50 Grit.

Race and photo badges use approval-time evidence recorded after rollout. The
owner deployed the service and published APK 1.6.0 from `f6ca80e`. Live preview
and apply confirmed one 50 Grit credit per child. The repair initially
reported two recognition badges per child as posted without saving them. The
second preview exposed the missing rows. A tested local fix awaits deployment
and a recognition-only repair.
The owner removed the temporary repair configuration and confirmed the route
returned 404. Device display has not been confirmed.

### 2026-12-19 — Badge rewards and historical repair

First-unlock badge rewards shipped for the first, tenth and fiftieth approved
chores (5/10/25 Grit), first and third achieved goals (10/25 Grit), and first
crossings of 100 and 500 Grit (30 saved minutes each). Badge credits use unique
ledger keys, respect the Grit and saved-time caps, and bank minutes without
advancing chore streaks. The historical repair preserves original unlock dates
and records posting timestamps.

The owner deployed the change, reviewed the live repair preview, applied all
12 first-unlock credits, disabled the temporary repair route and restarted
PayDirt. The preview reported all 50 Grit and 60 minutes per child fit within
the then-current caps. The owner reviewed the flagged historical streak-payment
discrepancies and accepted them as close enough to move on. Parent-app badge
display was checked after the repair.

### 2026-12-14 — Read-only kid preview parity

The parent’s mobile preview renders the child’s standard or simplified screen, including chores, bank, goals, family content, alerts, archives, and badge history. It uses the parent’s session with child-scoped reads. Child actions and automatic acknowledgments are disabled. Device-specific appearance and unread state stay on the child’s device.

Original roadmap entry

- **Read-only kid preview parity** — the parent’s mobile preview shares the kid badge shelf and streak history. It uses a shorter layout and omits My Bank, goal and reward screens, family content, and kid alerts and history. Reuse kid views with a read-only mode if full preview parity is needed.

### 2026-12-13 — Optional half credit without a photo

Parents can opt in on photo-required chores and templates on web and mobile. Both kid layouts show the expected half reward before accepting a submission without a photo. Parents can award up to 50% using the existing approval controls. The server keeps that cap through approval and undo, even if the chore setting changes. A parent can send the chore back for fresh photo proof and full credit. Existing payout rules round screen-time credit down to five-minute blocks. If half credit pays nothing, the photo remains necessary.

Original roadmap entry

- **Optional half credit without a photo** — let parents opt in on photo-required chores on web and mobile. On both kid layouts, a child who skips the photo sees **Add a photo** or **Submit for half credit** and the expected reward before submitting. Flag the missing proof for parent review and open the existing partial-credit control at 50%. Apply the agreed policy server-side for Grit, screen time, and mixed rewards. Open decisions: whether a parent can override 50%, and whether the child can redo the chore with a photo for full credit.

### 2026-12-13 — Banked-time queue confirmation and temporary delivery windows

Both kid layouts show the next delivery window before reserving banked minutes, with a way to keep the minutes saved. If there is no scheduled opening, the prompt says so. Parents can open one child's window for 15, 30, 60, or 120 minutes on web or mobile. The server immediately publishes eligible queued grants and resumes the saved schedule at expiry. Ending the window early withdraws temporary jobs still waiting for the worker. A delivery already underway may finish.

Original roadmap entries

- **Explain queued banked time (discussion)** — show the next allowed delivery time when a kid asks outside the window. Proposed flow: explain the delay before reserving minutes and offer **Queue for [time]** or **Keep in my bank**. Confirm the result after submission. Show “No delivery window scheduled” if there is no known opening. Use an error only when the request fails. Open decision: confirm before queueing, show a receipt afterward, or both.
- **Temporarily open delivery windows** — let a parent allow banked-time delivery for a chosen duration on web and mobile. Show the affected kid or household and the end time, allow early cancellation, and resume the saved schedule automatically. Decide scope and whether already queued grants can start during the override. Family Link restrictions still apply.

### 2026-12-11 — Household shopping list

Parents can add, buy, and dismiss items on mobile and web. Both kid layouts accept requests and show repeat staples. The server merges matching open names within a household, limits each kid to ten new items per day, and keeps each kid's view limited to their own requests. Parents receive a batched alert. Kids who requested a bought item receive a confirmation. Resolved items stay in history and do not affect Grit.

Original roadmap entry

- **Household shopping list / "we're out of X" requests** (2026-11-02) — kids and parents flag missing household items; parents get one de-duplicated list with Bought / Dismiss and the kid gets a push back. No grit reward. Draft: [docs/plans/archive/shopping-list.md](../plans/archive/shopping-list.md). Parent list must ship on web and mobile together. ~4–6 hrs.

### 2026-12-11 — Denial proof photos

Parents can attach up to three JPEG, PNG, or WebP photos at 5 MB each when sending back a submitted chore on web or mobile. The private rejection message retains the protected files. The assigned child opens the chore's conversation from either mobile layout. PocketBase tests proved access control and rollback on invalid uploads. Browser and native integration tests covered the conversation path.

Original roadmap entry

- **Denial proof photos (idea, 2026-12-11)** — when denying, the parent can attach photo(s) showing what "done right" looks like (e.g. the folded pile, the clean sink), and the child views them on the rejected chore. Builds on the rejection flow (`rejection_message` + the chore conversation thread, which is text-only today): pick where the photos live (thread attachments vs. assignment fields), keep the current audience rules (assigned kid + household parents only, hidden from siblings), and ship attach on parent web/mobile plus view on both kid layouts. ~3–5 hrs after the storage choice.
  - 🧑 needs-human: settle attachment storage, size/count limits, and retention.

### 2026-12-11 — Grit expiry warnings

Kids get a warning seven days and one day before eligible unspent earned Grit expires. Warnings use the household calendar and are deduplicated by child, calendar day, and warning window, even after a child clears the inbox. Vacation mode suppresses warnings, and kudos does not expire. Both kid layouts show the seven-day forecast in My Bank. Integration tests cover partially spent Grit, deduplication, and vacation mode.

Original roadmap entry

- **Expiry warnings for kids (2026-11-02)** — when `expiry_days` is on, ntfy the kid a week and a day before grit lapses ("40 Grit expires in 7 days; spend it or lose it"). Expiry is tracked per earn row by its `created` date, so each chore's grit has its own clock. The daily cron computes what will actually lapse in the next 7 days and 1 day, and dedupes (a warned-at marker per kid and window) so it never repeats. Reuse the existing `expiryLapse` for the lot-remaining data: share one pure function in `packages/shared` for the cron, the warning and a "expiring soon" line in the kid bank card. Suppressed during vacation mode. Kudos grit is excluded. ~2–4 hrs.

### 2026-12-11 — Tappable permanent badges

Kids can tap badges in both mobile layouts to see what earned them, the earned date and reward when recorded, or progress toward the next locked badge. Kudos shows the latest award. Earned badges persist in PocketBase, including the 3-, 7-, 14-, and 30-day streak milestones. Existing badges are recovered where approvals, goals, or the ledger provide evidence.

### 2026-12-11 — Active streak banner and dated history

The streak banner sits above badges. It becomes a Streak history link when the active streak breaks. History shows dates, length, and recorded milestone rewards. Parents can open the same history on web and mobile. Earlier streaks are reconstructed from chore-earning ledger rows and legacy chore grants.

### 2026-12-11 — Parent preview of the mobile kid home

On mobile, a parent opens the preview with the person-and-eye button in the top-right corner of the child's balance card. The read-only preview uses the standard or simplified balance card and shows the child's active chores, badges, and streak history. It uses the parent's existing session and leaves out child-only interactions and private messages. The header and Android Back action exit to the child detail screen.

### 2026-12-11 — Owner closed three verification items

- **Delivery batch controls** — owner accepted the deployed batch results, failed-only retries, and grant traces on parent web and mobile.
- **Stale-data indicator** — owner accepted the dashboard rollout and verification for preserving rows and drafts after a failed refresh.
- **Sibling stats** — owner accepted the parent setting and kid leaderboard as complete and closed the proposed UI test follow-up. Existing integration coverage checks server enforcement.

### 2026-12-02 — Sibling stats household setting

"Kids see each other's stats" ships on parent web and mobile, off by default. Off hides sibling streaks, approved chores and the leaderboard, enforced by assignment rules and user serialization. Kid filters, sorts and subscriptions naming an unshared balance or streak are refused, closing a leak in the earlier balance setting.

### 2026-12-02 — Stale user saves overwriting Grit balances

A second production drift led to reproducing a lost update: saving a user record loaded before a ledger entry wrote the old balance back. Saves that do not change the balance now keep the stored value, household members cannot set it, and superusers can repair it. The owner deployed the fix and repaired the production cache from the ledger. That this caused either production drift is inferred, not proven.

### 2026-11-29 — Parent dashboard stale-data indicator

Parent web and mobile report a failed dashboard refresh, show the last successful refresh time, and keep rows and drafts available. Retry refresh only reloads data, and the banner clears after a successful reload.

### 2026-11-29 — Production Grit balance reconciliation

The owner reconciled a cached balance of 2,105 Grit to the ledger total of 2,115 without altering ledger entries. A later read-only production check returned no mismatches. The original cause is unconfirmed.

### 2026-11-29 — Current batch rollout

The owner confirmed the deployed batch looked good. The batch includes parent
parity fixes, per-kid expiry previews, foreground delivery receipt refresh, and
kid-to-kid Grit payments. No production ledger repair is implied by this acceptance.

### 2026-11-29 — Bulk-delivery results and grant trace links

Both parent views report individual override outcomes, keep later requests moving
after a failure, and retry only failed entries. The delivery worker integration
test proves an accepted grant is delivered once and accounting is unchanged.
The parent bank links dated earning approvals, reservations, returns, and
confirmed delivery events. Existing pooled history is attributed oldest first
for display. Native integration covers the retry and trace controls.

Original roadmap entries:

- **Bulk-delivery results and retry coverage (approved 2026-11-24)** — parent web/mobile show which queued grants accepted the override and which failed, keeping the remaining batch visible. Add multi-grant tests with a failure mid-batch; retry only the remaining requests and prove no second delivery/accounting for successful ones. ~1–2 hrs.
- **Grant trace links (approved 2026-11-24)** — let parents follow a specific approval into earned minutes, reservation/redemption and delivery history, with occurrence dates and timestamps on web/mobile. Preserve immutable accounting and distinguish saved earnings from delivered time; a parent should be able to identify today’s request without guessing from old history. ~2–3 hrs.

### 2026-11-28 — Kid-to-kid Grit payments

Both kid layouts can send Grit and show recent sent and received payments.
Parents can see both entries in their existing web and mobile ledgers. The
PocketBase endpoint settles both sides in one transaction and protects pending
purchases. Isolated integration coverage verifies household boundaries,
concurrent spending, retry deduplication, and rollback after a failed credit.
[Owner rollout and device checks](../../ROADMAP.md#release-checks-for-implemented-work)
remain open.

### 2026-11-08 — Recurring due-day rollout reconciliation

The owner confirmed this tablet/recurring batch shipped and pushed on 2026-11-08.
The 2026-11-10 roadmap audit removes its stale deployment blocker. Original active
entry follows unchanged; its last sentence is superseded by that owner report.

- **Recurring due days** — accepted locally on API 34: both kid layouts showed yesterday's pending submission and today's actionable timed occurrence with distinct dates; starting timers persisted across app restart; approving yesterday's standard-layout item left today's assignment and timer unchanged. Eleven direct deadline-rule tests cover cadence boundaries, household zones, DST, and month-end; three live snapshot/tamper tests and existing next-day recurrence tests pass. Both kid layouts label recurring occurrence dates, including waiting cards. Headless template/prefill/create/edit/snapshot browser journey passes. Parent forms describe household time. Deployment/release confirmation remains open.

### 2026-11-06 — Tablet header actions and recurring due-day acceptance

The shared header exposes tablet actions in the order balance, Alerts,
Overview, Theme, Settings, and Sign out. Native API 34 checks covered wide and
narrow tablet widths, large text, Theme/Settings navigation, and cancel/confirm
sign-out. Rendered classification tests cover phone overflow; the emulator
activity stayed portrait-locked during a landscape attempt.

Recurring daily acceptance used isolated fixtures in both standard and
simplified kid layouts. Yesterday's pending occurrence and today's actionable
occurrence displayed distinct dates. Timers survived app restart; approving
yesterday's standard-layout occurrence left today's assignment and timer
unchanged. Deadline-rule, snapshot, and browser acceptance evidence is recorded
in the [feature acceptance plan](../plans/feature-acceptance.md).

No production data was used and no deployment was performed. See
[API 34 emulator notes](../DEVICE_TESTING.md#api-34-emulator-acceptance-2026-11-06).

### 2026-11-06 — Host-independent recurring deadline arithmetic

A Tokyo household's 02:30 deadline moved to 03:30 when the host entered its own DST gap. Recurring calculation now carries household wall-clock fields through UTC Date arithmetic, then converts using the household timezone. Existing calendar consumers are unchanged. The regression failed before the fix; eleven direct deadline tests pass under both Pacific and UTC process timezones. Three live snapshot/tamper checks and nineteen existing recurrence/Phase 1 integration checks pass, with ledger verification clean. A headless template/prefill/create/edit/snapshot journey also passes. Both parent forms now label deadlines as household time, with fail-before/pass-after rendered checks. Backend deployment and the broader recurring native acceptance remain open in the [roadmap](../../ROADMAP.md#release-checks-for-implemented-work).

### 2026-11-06 — Web approval-card polish

Original scope: put Partial credit below Approve, with a recognizable percent control; preserve the overlay editor and stable primary actions. Replace the inline resubmission sentence with a badge, labelled previous parent feedback, and a separately labelled child reply.

Implemented with themed spacing, grouped controls, and escaped text. Render tests and a headless Playwright journey verify the labels, document-relative button placement before/after opening the editor, and an actual 50% approval. Browser tests also preserve normal approval/undo and irreversible time-grant behavior. Deployment is pending; the separate archive/help native acceptance is not claimed here.

### 2026-11-06 — Window storage and concurrent approval fixes

- Expanded the old 11-character weekday/weekend field limits on households and children without changing saved schedules. Rollback refuses while multiple ranges remain. Real PocketBase regression tests failed before the migration and pass with 5:30–9 AM plus 4:30–8:30 PM and a Wednesday-only exception.
- A stale concurrent approval could pay the same completed assignment twice. Status transitions now check the current record inside the write transaction. The concurrent-approval regression exposed the duplicate payout before the fix; approval, undo, feedback, and Family Link queue integration checks pass afterward.
- Backend deployment is pending. Native delivery settings acceptance remains in the [acceptance plan](../plans/feature-acceptance.md).

### 2026-11-06 — Tablet APK handler corrected

On `192.168.20.164`, Material Files was the saved APK handler and opened its
archive browser. Android's package installer was present, PayDirt's install
permission was allowed, and 11 GB was free. The parent cleared the association,
then selected the installer as the default and confirmed the update works.
No shared installer code change was needed. Material Files supports APK
installation from within the file manager; the external archive-view handler
was the problem here. The downloaded APK remains in PayDirt's private cache,
shared with the selected installer through FileProvider rather than Downloads.

### 2026-11-06 — Shipping with uncommitted work

`just ship` warns for modified or new files and continues with the working
tree, instead of requiring a commit. Help and deployment docs describe the
behavior and the unchanged commit-count APK version limitation. The actual
recipe is covered by shell tests for tracked/untracked files, clean trees,
and failed backend or APK stages, using fakes at the deployment boundary.

### 2026-11-06 — Nonfatal device connection checks

`just conn` now reports ready/unavailable counts and succeeds when every saved
device is offline or has debugging disabled. Missing configuration remains an
error, and install commands still check for a connected device. Fixed mDNS
parsing for `ip:port` endpoints, excluded pairing services, and removed the
duplicate fixed-port connection attempt.

Three shell regression tests failed before the fix and pass after it. Actual
`just conn` completed successfully with zero ready and four unavailable devices;
discovery recovery is covered at the ADB boundary, without claiming a physical
device connection.

### 2026-11-02 — Tier 2 APK self-update confirmed on the remaining tablets

Owner confirmed the remaining tablets self-updated after the 2026-11-02 ship. This closes the device-validation follow-up for Tier 2 (version check, APK download, and Android installer prompt); native changes still require the normal one-tap Android install confirmation.

### 2026-11-02 — Family Link automatic grants verified in production

Owner confirmed the remaining checks on 2026-11-02: grants work end to end on the tablets. Built and proven earlier: pricing and per-kid IDs, host tooling, session moves between machines, additive grants (59 + 60 = 119 s), approval queue and worker with `FL_AUTOMATION_ENABLED=1`, session verified 2026-10-31, per-chore pay mode, and the daily chore summary push. Still open and tracked in the backlog: how long the copied Google session lives with occasional use (*Family Link session keep-alive*).
### 2026-10-25 — Phase 2 spike: Family Link API grant

- `just fl-login` / `just fl-grant <seconds>` → [scripts/familylink-grant.mjs](../../scripts/familylink-grant.mjs); pure helpers + unit tests in [packages/shared/src/familylink.ts](../../packages/shared/src/familylink.ts). A 300 s grant was confirmed on child2's tablet.
- Grant = one `POST` to `kidsmanagement-pa.clients6.google.com/.../people/{childId}/timeLimitOverrides:batchCreate`, sent in-page from familylink.google.com. Headers go in `$httpHeaders`; Authorization is `SAPISIDHASH` only. The web app's three `x-goog-ext-*-bin` headers aren't required.
- Sign-in: Google rejects every automated browser ("not secure"), including Playwright Firefox, Playwright-launched Chrome, and real Chrome with a CDP port open. What works: plain Chrome on a dedicated profile with nothing attached, signed in by hand, then reopened headless to export `storageState` (chmod 600, `~/.config/paydirt/`).
- Account: shared co-parent account in Family Link's second (and last) parent slot; both parents use it for manual grants.

### 2026-10-22 — App auto-updates (Tier 2 — version check + APK prompt)

**Later evidence:** the owner confirmed self-update on the remaining tablets on 2026-11-02 (record above). The original on-device gate below is closed, not an outstanding task.

- **Tier 2 (native APK)** — agent-doable pieces shipped: `GET /api/updates/version` + `GET /api/updates/apk` (PocketBase, [lib/updates.js](../../pocketbase/pb_hooks/lib/updates.js)), mobile polling ([apps/mobile/lib/appUpdate.ts](../../apps/mobile/lib/appUpdate.ts)), DownloadManager install intent (`PayDirtNative.downloadAndInstallApk` + `REQUEST_INSTALL_PACKAGES`), `just publish-apk`. Tier 1 hook refactored into [lib/updates.js](../../pocketbase/pb_hooks/lib/updates.js) (top-level bindings invisible inside routerAdd handlers in this Goja runtime) and root corrected to `$app.dataDir()/updates`. On-device validation (install prompt lands + APK installs on GrapheneOS) remains human-gated.

### 2026-06-10 — MVP, Phase 1, and Phase 1.5 (migrated from active roadmap 2026-10-21)

**MVP — Shipped**

Chore CRUD, assignment, complete/approve flow, parentBucks earn + spend, ntfy notification wiring, shared typed client, Next.js parent dashboard, Expo kid app (role-gated), live ntfy delivery confirmed end-to-end.

**Phase 1 — Core Feature Set ✅ (completed 2026-06-10)**

- **Chores**: ✅ one-off deadlines + escalating reminders, ✅ photo-required flag, ✅ race mechanic (first approval wins), ✅ kid-proposed chores, ✅ recurring cadence selector in web UI
- **Currency**: ✅ configurable currency name, ✅ bank thresholds, ✅ spontaneous bonus/deduction, ✅ optional expiry (off by default), ✅ physical goods exchange rate (conversion display)
- **Savings goals**: ✅ named goals with progress bars, multiple goals, fulfilled notifications
- **Kid UX**: ✅ glanceable home screen (balance + to-do count + streak + due chips), ✅ chore history (collapsible, capped), ✅ simplified mode, ✅ kid-added reminders
- **Parent UX**: ✅ scheduled chore reminders, ✅ approval nudges, ✅ approval undo, ✅ household broadcast, ✅ approval reactions

**Phase 1.5 — Gamification & Reporting ✅ (completed 2026-06-10)**

- ✅ Streak bonuses (3/7/14/30-day milestones, 🔥 shown in both apps)
- ✅ Weekly digest (Sunday 6pm ntfy summary to parents)
- ✅ Pause/vacation mode (suspends reminders, nudges, digest, expiry)
- ✅ Chore swap between siblings (offer → accept/decline, server-guarded)
### 2026-10-21 — Deeper gamification ("playful" mode)

- **Deeper gamification (full "playful" mode)** — the design refresh landed a playful-but-grown-up baseline (tactile buttons, claim hero, coin-pop on approval). Architecture (`Celebration`, `ChunkyButton`, palette packs) is built to dial *up* toward a fuller Duolingo-style experience. Candidate additions: a household mascot, richer celebration sequences (XP-style count-up on the claim hero), badge/achievement shelf, streak-freeze mechanic, sound effects (opt-in), and an optional per-kid "max playful" intensity. Keep parent surfaces calm (the Slate pack); scope playful escalation to the kid views. Gate behind a setting so parents control the dial. ~1-2 days.

Shipped: badge shelf (pure `computeBadges` in [packages/shared/src/badges.ts](../../packages/shared/src/badges.ts) — first chore, 10/50 chores, 3/7/30-day streaks, first/3 goals, 100/500 bank; [BadgeShelf.tsx](../../apps/mobile/components/BadgeShelf.tsx) shows earned + next-locked with progress), XP-style count-up on ClaimHero and the SimpleKidHome balance (`useCountUp`, reduce-motion aware), and coin-pop celebration when a kid's balance ticks up (`shouldCelebrate` gates increase-only). All three silenced by a new per-kid `users.calm_mode` bool (migration `1717000015`), toggled from mobile KidDetail and the web avatar editor. Parent surfaces unchanged. Regression tests: [badges.test.ts](../../packages/shared/src/badges.test.ts) (7 cases across computeBadges/earnedBadges/shouldCelebrate); not-yet-shipped candidates (mascot, sounds, streak-freeze) stay out of scope.

### 2026-10-21 — On-theme currency presets

- **On-theme currency presets** — `currency_name` is already per-household configurable; consider shipping themed default suggestions (e.g. Nuggets, Gold, **Grit (top pick)**, Karats) and a richer default than "parentBucks" to match the Goldrush identity. ~1 hr.

Shipped: [packages/shared/src/currency.ts](../../packages/shared/src/currency.ts) (`DEFAULT_CURRENCY_NAME = "Grit"`, `CURRENCY_PRESETS`, `currencyDisplayName`), presets row with `aria-pressed` state in `HouseholdSettings.tsx`, all consumers (mobile KidHome/SimpleKidHome/ParentHome/KidDetail, web Dashboard, Goja hooks) switched to the shared fallback. Regression tests in [packages/shared/src/currency.test.ts](../../packages/shared/src/currency.test.ts); surface Playwright-verified 2026-10-21.

### 2026-10-21 — Real-device smoke test (Pixel 8 / GrapheneOS)

1. **Real-device smoke test** — emulator works; GrapheneOS/LineageOS hasn't been validated. Prerequisite for Phase 2. Run the full flow (login → chore → complete → approve → spend) on a physical device over wireless adb. ~2 hrs.
   - 🧑 needs-human: physical GrapheneOS/LineageOS device + manual observation

Completed 2026-10-21 (Pixel 8 / GrapheneOS). Server-side flow exercised end to end (chore → assign → complete → approve → spend; balances and ledger exact — `just verify-ledger` clean). All four notification types confirmed on-device from PayDirt's own channel. Notification-tap routing verified warm and cold. Auth persists across force-stop/relaunch; crediting works while the app is dead. Offline banner appears on PB stop (data retained) and auto-clears on restart. Kid spend dialog submits; parent approval deducts exactly and notifies. Recurring "Chore time!" reminders fire in production. Simplified mode verified live on child2. Noted findings (foregrounded approve → duplicate notification; force-stopped app drops UP messages until relaunch; realtime staleness during network interruptions) became roadmap backlog items; full detail in [docs/DEVICE_TESTING.md](../DEVICE_TESTING.md). Open on-device checks: parent login surface, UI-tapped non-photo "I did it!".

### 2026-10-21 — Phase 2 spend-approved notification trigger

1. ✅ **Wire the Phase 2 notification trigger** — shipped 2026-10-21; chain verified on the Pixel 8.

`UnifiedPushReceiver.kt` sends the local `ACTION_GRANT_SCREEN_TIME` broadcast on `type == "spend_approved"` (alongside the existing deep-link handling). Verified on-device via logcat: the spend payload fires the broadcast, no-type/other-type payloads don't; `FamilyLinkAccessibilityService` receives and launches Family Link in ~10 ms (no-op when Family Link is absent). Live Family Link validation remains a separate human-gated item.

### 2026-08-17 — Notification deep links

1. ✅ **Notification deep links (2026-08-17)** — `UnifiedPushReceiver.kt` attaches a `PendingIntent` carrying the payload's `type` as a `paydirt://` deep link; [App.tsx](../../apps/mobile/App.tsx) wires `Linking` (cold + warm start) to route to the relevant screen. JS routing logic is unit-tested; native tap-through is **not yet confirmed on a device**. See *Phase 2* for a related, still-open gap this work does **not** close.

Native tap-through later confirmed on the Pixel 8, 2026-10-21 (warm: lands KidHome with correct balance; cold: process-confirmed after `am kill`).

### 2026-08-17 — Offline / unreachable-backend UX

2. ✅ **Offline/unreachable-backend UX (2026-08-17)** — mobile app detects an unreachable PocketBase ([apps/mobile/lib/reachability.ts](../../apps/mobile/lib/reachability.ts)), shows a banner with manual retry, retries automatically on reconnect, and keeps last-known data visible instead of blanking. See *Quality & Infrastructure* #4.

### 2026-08-17 — Scheduled-job test coverage

3. ✅ **Scheduled-job test coverage (2026-08-17)** — fire/no-fire decision logic for reminders, deadline escalation, currency expiry, weekly digest, and streak milestones extracted into `packages/shared` as pure, clock-injectable functions, with vacation-mode-gated unit tests. `pb_hooks` mirrors the same logic by hand (Goja has no TS/ESM support). See *Quality & Infrastructure* #3.

### 2026-08-12 — Ledger integrity verifier

4. ✅ **Ledger integrity verifier (2026-08-12)** — `just verify-ledger` recomputes balances from `currency_transactions` and diffs against the cache; wired into `just test-all`/CI. See *Quality & Infrastructure* #2.

### 2026-08-12 — CI pipeline (GitHub Actions)

5. ✅ **CI pipeline (2026-08-12)** — [.github/workflows/ci.yml](../../.github/workflows/ci.yml): `checks` job runs `just lint`, `just typecheck`, `just test` on every push and PR; `integration-e2e` job (`workflow_dispatch`) runs `just test-all` against a self-contained ephemeral PocketBase. See *Quality & Infrastructure* #1.

### 2026-07-06 — Second parent support (co-parent)

- ✅ **Second parent support** — migration adds create rule so any parent can add a co-parent in Settings; seed includes `parent1@test.local` + `parent2@test.local`; `notifyParents` already fans out to all parents.

### 2026-06-28 — ntfy onboarding flow

- ✅ **ntfy onboarding flow** — shipped 2026-06-28; `NtfySetup` modal + [lib/ntfy-onboarding.ts](../../apps/mobile/lib/ntfy-onboarding.ts).

### 2026-06-10 — 2026-07-06 — Earlier completions

- Toolchain upgrade (2026-07-06) — TypeScript 6, vitest 4, Expo SDK 57, Next.js 16. React stays pinned at 19.2.3 via `pnpm.overrides`.
- Co-parent support (2026-07-06) — migration adds a create rule so any parent can add a co-parent in Settings; seed ships `parent1@test.local` + `parent2@test.local`; `notifyParents` already fanned out to all parents.
- Node 26.4.0 upgrade (2026-07-06) — `.tool-versions` bump, minor dep bumps, doc staleness pass. Note: Node 26+ no longer bundles corepack.
- Accessibility service in-app prompt (2026-07-06) — Settings tab in `ParentHome` detects whether `FamilyLinkAccessibilityService` is enabled via flag file ([lib/accessibility-service.ts](../../apps/mobile/lib/accessibility-service.ts)); shows amber banner with "Open Accessibility Settings" deep-link when off, green status card when active. [backgroundService.ts](../../apps/mobile/lib/backgroundService.ts) dead import cleaned up; mobile vitest wired up.
- ntfy onboarding flow (2026-06-28) — detects if the ntfy app is installed on first launch; if not, prompts "Install ntfy" (opens Play Store); once installed, a config wizard lets the parent choose public ntfy.sh vs. self-hosted, persisted via AsyncStorage. `NtfySetup` component + [lib/ntfy-onboarding.ts](../../apps/mobile/lib/ntfy-onboarding.ts).
- Design system overhaul (2026-06-17) — Fredoka display face, `ChunkyButton`, claim balance hero, coin-pop `Celebration`, tabbed IA, 5 palette packs + System/Light/Dark, `KidDetail` drill-in, CSS-sync test
- Phase 2 scaffolding (2026-06-16) — [FamilyLinkAccessibilityService.kt](../../apps/mobile/android/app/src/main/java/io/paydirt/app/FamilyLinkAccessibilityService.kt) view-tree walker + broadcast receiver, registered in AndroidManifest; UP payload `type` field; spend-approval hook fires `spend_approved`
- Currency ledger CSV export (2026-06-16) — `buildLedgerCsv` + 7 unit tests
- Mobile chore template parity (2026-06-16) — collapsible template picker + "Save as template"
- Chore edit on mobile, due date on create-chore form
- Per-kid goods rate, web chore edit, custom kid reminder times, parent mobile chore creation + sibling leaderboard
- [withUnifiedPush.js](../../apps/mobile/plugins/withUnifiedPush.js) lint fixes, multi-kid chore assignment, parent earnings/activity report, streak/expiry tuning UI
- Notification quiet hours, chore templates, parent mobile view (approvals/spend/broadcast)
- MD3 design overhaul (web + mobile), kid avatar + color
- Phase 1 + 1.5 features: races, savings goals, streaks, chore swap, weekly digest, vacation mode

### 2026-10-22 — Feature explanation tooltips

- **Feature explanation tooltips** — shipped 2026-10-22: shared `FEATURE_TIPS` map in [packages/shared/src/featureTips.ts](../../packages/shared/src/featureTips.ts); web hover ⓘ on HouseholdSettings fields; mobile ⓘ + dialog for Calm mode in KidDetail.

### 2026-10-22 — Parent mobile parity (settings + ledger)

- **Parent mobile parity** — shipped 2026-10-22: household settings screen + ledger tab added to mobile ParentHome (recent activity still web-only).

### 2026-10-22 — Approval queue photo grid

- **Approval queue photo grid** — shipped 2026-10-22: inline thumbnails (web + mobile) with tap-to-enlarge lightbox so parents verify photos without opening each request.

### 2026-10-22 — In-app ledger view

- **In-app ledger view** — shipped 2026-10-22: web '📒 Ledger' tab with per-kid + month filter and net total.

### 2026-10-22 — Kid 'I need help' flag

- **Kid "I need help" flag** — shipped 2026-10-22: `needs_help` field on assignments, kid tap (KidHome + SimpleKidHome) notifies parents via ntfy, cleared on mark-done/approve; shown in approval queues (web + mobile).

### 2026-10-22 — Auto-save to savings goals

- **Auto-save to savings goals** — shipped 2026-10-22: `auto_save_percent` on savings_goals, mobile goal form input, notification on earn with the slice; migration 1717000018.

### 2026-10-22 — Kid weekly recap

- **Kid weekly recap** — shipped 2026-10-22: `runKidWeeklyRecap` sends each kid a Sunday ntfy with earnings, chores completed, and nearest goal progress; vacation-mode gated; manual trigger `kid-recap`.

### 2026-10-22 — Scheduled allowance (payday)

- **Scheduled allowance ("payday")** — shipped 2026-10-22: household allowance_amount/cadence + daily cron grant (manual trigger `allowance`), notifies kids.

### 2026-10-31 — Per-chore pay mode (bucks, screen time, or both)

**Later evidence:** production time-pay grants were owner-confirmed on 2026-11-02; the owner also verified a five-minute time-pay chore on 2026-11-04. The earlier first-time-chore gate below is closed.

- `chores.pay_mode` per chore, paid via `time_grants` and the Family Link queue; pay math in [pocketbase/pb_hooks/lib/chorePay.js](../../pocketbase/pb_hooks/lib/chorePay.js) and [packages/shared/src/chorePay.ts](../../packages/shared/src/chorePay.ts) (d621c20). Deployed to bb 2026-10-31. Tablet APK check and the first real time chore are still open (see Recommended Next 3). The kid "ask for more time" button and other follow-ups remain in the active backlog.

### 2026-10-31 — Advisory chore limits, streak bonuses, economy tuning

- Per-chore repeat limits with assign warning (7add3ea); `screen_rate` 3, `goods_rate` 88, streak bonuses 3/7/14/30 days = 40/100/250/600 set on bb. Limits are advisory and client-side only.

### 2026-10-31 — One-command deploy (`just ship`) and in-app update fixes

**Later evidence:** all remaining tablets self-updated on 2026-11-02 (record above), closing the earlier tablet-install follow-up.

- `just ship` deploys the backend, builds and publishes the APK, and adb-installs where reachable (793886d); native download method and install permission fixed (570559a). Self-update validated end to end on one phone; other tablets still need one adb install of the new build.

### 2026-10-23 — Go live on bb

- PayDirt production runs on bb:3111 since 2026-10-23 (`update-service`, nightly backups, `go-live`, `push-updates`; see [deployment](../DEPLOYMENT.md#going-live-with-a-real-household)). Date taken from project memory, not a commit.

### 2026-11-01 — Per-kid daily chore summary push; silent 3 AM recurring assignments

- `users.digest_weekday` / `digest_weekend` (HH:MM, server-local) with a `digest_sent` marker, sent by the 10-minute scheduler tick ([pocketbase/pb_hooks/lib/scheduler.js](../../pocketbase/pb_hooks/lib/scheduler.js)); migration `1717000026` adds `assignments.auto_created` so the 3 AM auto-assignment no longer pushes 'New chore!'. Deployed to bb 2026-11-01 (`e33fdfc`); times set in the app, summary push confirmed arriving. A grit + time chore approved the same day paid out through the Family Link queue (time grant lagged the grit).

### 2026-11-04 — Approval queue and repeat-limit regressions verified

Real PocketBase integration tests verify the application-owned queue and limit states; this does not claim an unperformed native UI test. Original resolved reports:

  - ~~**Rapid approvals may lose queued screen time (verify)**~~ — **verified 2026-11-04** (no bug): new integration test queues/approves three back-to-back time-pay chore approvals and asserts each gets its own grant, none dropped.
  - ~~**Chore count limits not honored after submit**~~ — **verified 2026-11-04** (no bug): new integration test covers pending/approved/rejected counting; cron does not re-create within the window and advisory warnings count all three states.

### 2026-11-04 — Ordinary Family Link time resumes after bonus expiry

Owner approved a five-minute time-pay chore with two hours of ordinary daily time remaining. After the bonus expired, ordinary daily depletion resumed. The reported allowance-loss bug was ruled out on the device; no grant-calculation change was required.

### 2026-11-08 — Glob cancellation bypass

The former active issue (#81, reported 2026-11-04) resolved glob 13.0.6, which could continue traversing after an AbortSignal timeout. A scoped override now resolves affected transitive versions to 14.0.2. Node engine compatibility, CommonJS/ESM resolution, synchronous/asynchronous traversal, and immediate cancellation were checked locally. Deployment and GitHub alert closure follow the next approved push. [Advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4).

### 2026-11-08 — Tablet and recurring release confirmation

The owner reported shipping and pushing the tablet-header and recurring-deadline batch at `3d993c0`. API 34 emulator acceptance and automated coverage are preserved in the 2026-11-06 entry. This is owner-reported release confirmation; no additional physical-device checks were performed in this session.

### 2026-11-08 — Owner device walkthrough

The owner confirmed the installed Android app passes the supplied walkthrough: middle-of-field typing, backspace and keyboard suggestions, correct saved text, pending sections and empty messages, collapsed past grants above expanded history, household-timezone dates/times, catalogue edit/cancel/archive/restore, personal-history Undo/Restore, and help request/cancellation with parent refresh. The cursor bug no longer occurs. The owner also confirmed regular shipping. This report does not establish offline failures, cross-device behavior, large text, every kid layout, or external Google grant recovery.

### 2026-11-20 — Security dependency remediation

Next.js 16.4.6, node-forge 1.4.3, and minimatch 11.0.5 replace the affected versions. Expo stays on SDK 57, updated to 57.0.33 with Metro runtime 57.0.18 and CLI 57.0.34; the newer CLI removes the additional vulnerable Zod 3 dependency without overriding it to an incompatible major. `pnpm audit` reports zero vulnerabilities. Focused dependency regressions fail before the update and pass after it; lint, typecheck, the full test suite (including Android unit tests), the Android export, and the production web build also pass. Existing Expo DOM-webview and ESLint peer-range warnings are separate tooling follow-ups. GitHub alert closure awaits commit/push; production installation is not claimed.

Original roadmap entries:

- **Open dependency alerts (2026-11-20 push)** — GitHub reports 12 open alerts: seven moderate Next.js alerts (#88–94), four node-forge alerts (#84–87; three moderate, one low), and the minimatch alert #83 below. Review affected versions and reachability, then update dependencies/overrides and verify. Alert IDs are recorded here for follow-up; no remediation is claimed.

- **Minimatch dependency alert #83** — GitHub reports moderate glob amplification denial of service (affected range 7.0.0–<11.0.1; patched in 11.0.1) and classifies the lockfile dependency as runtime. Trace actual application/tooling reachability before calling it development-only; update affected parent packages or a compatible narrow override. [Alert](https://github.com/tsyche/paydirt/security/dependabot/83) (reported during the 2026-11-09 push).

### 2026-11-21 — Backup restore drill

`just restore-drill` passed against `@auto_pb_backup_paydirt_20261121103000.zip`
with PocketBase 0.40.5: four users, 116 transactions, all cached balances match.
The fresh ZIP passed its integrity check. The creating version was established
from bb's unchanged binary (installed October 23) and the running service,
started November 20 before this snapshot. The temporary server used loopback
3113, then stopped; restored data was removed and the source ZIP stayed unchanged.
No production restore or worker replay was performed.

Six automated cases cover newest-backup selection, real-PocketBase restore,
ledger drift, version guards, unsafe/corrupt archives, occupied/released ports,
paths with spaces, source preservation, and temporary-data cleanup. Lint,
typecheck, the full unit suite, and the focused integration tests pass.
The new version-stamping hook is tested locally; production rollout remains
an active release check. Recovery instructions are in
[Deployment](../DEPLOYMENT.md#local-recovery-drill).

Original roadmap entry:

1. **Backup restore drill** (2026-11-01) — nightly PocketBase zips and `backup-pull` exist, but no one has restored one. Add `just restore-drill`: unzip the newest pulled backup into an ephemeral PocketBase on a free port, boot it, run `just verify-ledger` against it, and report pass/fail; document the manual restore steps in [docs/DEPLOYMENT.md](../DEPLOYMENT.md). Never touches bb. ~1-2 hrs. Implementation can use a disposable fixture; 🧑 needs-human: supply a pulled production backup for the real recovery check. **Gotchas:** use the port block (3110-3119), not bb's port; pulled backups contain real household data, so keep the unzip dir under `$TMPDIR` and delete it after; the PocketBase binary version must match the one that wrote the backup.
   - **Implemented locally (2026-11-20):** [restore-drill.mts](../../scripts/restore-drill.mts) and the version-stamping [backup hook](../../pocketbase/pb_hooks/backups.pb.js). Real-PocketBase fixture tests cover successful recovery, drift, version guards, unsafe archives, busy ports, filenames with spaces, and cleanup. The newest existing local archive (2026-10-31) passes offline ZIP/SQLite/ledger checks but has four users and no transactions, with no recorded binary version. 🧑 needs-human: pull a recent backup and establish its creating version before claiming real-data recovery; deploy the hook for version metadata in future backups.

## Time-delivery outcomes and nightly ledger monitoring (2026-11-21)

Original roadmap entries:

1. **Visible time-delivery outcome** — after a kid redeems saved time, show the requested amount and a plain-language state: waiting for the allowed window, delivered, or needs parent help. Both kid layouts must distinguish request acceptance from actual device delivery, update from the existing grant state, and preserve the saved remainder. Parent web/mobile continue to show matching totals/statuses; add parity UI only where missing. ~2–3 hrs.

1. **Nightly ledger-verify alert** (2026-11-02) — `just verify-ledger` only runs by hand and in `test-all`, so a balance that drifts from `currency_transactions` on bb goes unnoticed. Run the same recompute daily on bb (a systemd timer or a `pb_hooks` cron calling the check) and send a parent ntfy only on a mismatch, naming the kid and the difference. ~1-2 hrs. 🧑 needs-human: deploy to bb. **Gotchas:** read-only; never auto-correct a balance; quiet when clean so it can't become noise.

Implementation:

- Bank queries retain completed/cancelled grants. Shared wording distinguishes
  queued acceptance, partial delivery, automatic delivery, parent confirmation,
  needs-parent-help, and return to savings without exposing worker errors.
  Both kid layouts and parent web/mobile bank details show recent results.
- The existing PocketBase scheduler runs a 03:15 snapshot check with the ledger
  verifier's summation and tolerance. Only mismatches notify household parents;
  quiet hours suppress push but retain inbox alerts. Accounting is never changed.
  A superuser-only manual trigger exercises the same handler.
- New native delivery and ledger-monitor regressions fail against the previous
  implementation and pass with the changes. Physical devices were unavailable
  over ADB; rollout and device acceptance stay in the active roadmap.

Verification for this batch: `just lint`, `just typecheck`, and `just test`
passed (517 TypeScript/component tests, icon checks, and Android unit tests).
The disposable PocketBase run passed 111 shared API/hook tests and 16 native
integration tests; its 4 users and 39 ledger transactions reconciled. All 33
Playwright journeys passed headlessly in Docker, including dollar adjustments,
conversation/approval flows, and saved-time delivery across page reload. The
release APK and static web build completed successfully. A focused native rerun also verified cancelled
minutes and parent delivery details (10 passing tests).

Read-only production checks confirmed a healthy API, active backend/notification/
Family Link path units, a two-core CPU quota, and matching deployed notification
helper/worker hashes. No production accounting was changed. All four configured
ADB devices were unavailable; no installed-device or new-release acceptance is
claimed. The next scheduled backup's version metadata remains unverified.

## Optional timer proof, legacy retries, and conversation limits (2026-11-22)

- **Optional timer proof:** both kid layouts accept explained work through
  “I already did this” when a timer was unused or incomplete, including returned
  chores. Required photos and parent approval remain. Timed submissions use
  immutable server timestamps; parent web/mobile show the explanation and proof
  at submission. Reminders survive navigation and stop after successful submission.
  API regressions reproduce the previous rejection, then pass with the fix.
- **Legacy bank retries:** isolated fixtures reconstruct 75/120-minute reservations
  from before the cap. The original key returns the same grant without another
  reservation, delivery, or queued job. New over-cap requests still fail. A native
  restart fixture retries a persisted 120-minute request without another debit.
- **Conversation limits:** the existing send transaction permits 20 new messages
  per author/thread in 10 minutes. Existing retries resolve before the limit;
  other participants/threads and decisions remain available. Rejected drafts stay
  editable across web reload and native restart. API and native regressions show
  fail-before/pass-after behavior for the limit and draft handling.

Original roadmap entries:

1. **Legacy bank retry compatibility test** — create a pre-cap 75–120-minute redemption in an isolated fixture, retry its original key after the cap, and verify the same redemption/grant returns with no extra reservation or delivery. A new request over 60 minutes must still fail. Cover an uncertain persisted mobile request after restart. ~1 hr.

2. **Conversation send limits** — bound repeated new text messages per participant/thread on the server, while allowing idempotent retries of an already accepted send. Show actionable feedback, preserve unsent drafts on web/mobile, and verify one child cannot throttle another child's private thread. Choose a modest threshold before implementation; never throttle Approve/Reject or replay a payout. ~2–3 hrs.

Read-only rollout verification: the prior ledger helper/scheduler and static
web dashboard hashes match bb on November 22; the service restarted November 21,
its API and path units are healthy, and APK 214 is published. No device is
reachable through the four configured ADB endpoints. The newest pulled backup
is still the pre-metadata November 21 ZIP; a fresh pull is required to close
metadata acceptance. No new timer/message-limit deployment is claimed.

Verification: `just lint`, `just typecheck`, and `just test` pass (519
TypeScript/component tests plus icon checks and Android unit tests). All 117
shared API/hook integration tests, 20 native integration tests, and 35 headless
Playwright journeys pass. The disposable database reconciles, and release APK
and production static web builds succeed. Browser checks exercise both timer
warnings with parent approval and throttled draft preservation across reload.
Physical-device acceptance remains open; no production mutations were performed.

## Kid weekly recap earnings (2026-11-23)

Kids' Sunday 10 AM recap now includes screen minutes earned from chores and the
approximate dollar equivalent of Grit earned at their current effective goods
rate. A kid override wins over the household rate; no configured rate shows
unavailable. Values describe earnings, not cash paid or current saved balances.
Only recent time-ledger earning rows count: old earnings, reservations, use,
delivery and cancellation cannot inflate the week's total. Chore counts, goal
progress, zero-activity recaps, privacy and vacation mode remain supported.

Real-PocketBase regression checks fail before the change and pass afterward,
covering time-only/both rewards, historical earnings, used/cancelled time,
dollar override/fallback/missing rates, goals, zero activity and paused delivery.
Deploy the updated backend hook with the pending batch; no APK or schema change
is required for this recap addition. Installed-device push acceptance is pending.

## Parent Deliver now and purchase publishing (2026-11-23)

Parent web/mobile Approvals offer a confirmed per-grant override for queued
bonuses, purchases and redeemed saved time. It delivers only the remaining
minutes outside PayDirt's windows; regular schedules, accounting, expiry,
Family Link restrictions and uncertain-result protections remain. A persisted
server-owned flag survives restart. Existing workers already support jobs with
no window limit; no new worker protocol is introduced. Children see delivery
requested now rather than a misleading allowed-window wait.

The purchased-time test reproduced an existing approval hang before the override
endpoint ran. Publishing now reloads every committed grant before saving queue
status, preventing a stale approval record from re-entering approval side effects.
Tests assert exactly one original purchase deduction and no further override debit.

Migration `1717000046` defaults existing rows to normal scheduling. Tests cover
all three grant sources, duplicate actions, child/cross-household denial, direct
field protection, partial delivery, deferred and uncertain receipts, expiry,
and down/up data preservation. Rollback blocks while queued overrides remain.
The real native button and browser journey cover parent confirmation and refresh.
No production override or deployment was performed; release/device acceptance
remains active in the roadmap.

Validation: lint/typecheck and `just test` pass (520 TypeScript/component tests,
icon checks and Android unit tests). All 126 shared API/hook and 21 native
integration tests pass. Headless browser checks verify the new override
confirmation/cancel/reload journey and the existing journeys (35 full-run
passes plus the manual-fallback focused rerun after updating its expected
queue-enabled fixture message). Release APK and static web builds pass.
A final focused API run also confirms immediate override status for an already
published job. No production grants or balances were changed.

## Release acceptance and backup verification (2026-11-23)

The owner reports `just ship` completed and the override worked from a parent
device, and accepts the current release as good. This is overall owner acceptance,
not a claim that every older device scenario was individually repeated. The
roughly one-minute delay after Family Link delivery is recorded as a separate
status-freshness follow-up. Read-only checks confirm matching deployed override
and backup hooks, PocketBase 0.40.5, and active backend/worker path units.

After the owner ran `just backup-pull`, the newest archive was
`@auto_pb_backup_paydirt_20261123103000.zip` (93,257,545 bytes). Its single
`paydirt-backup.json` records PocketBase 0.40.5 and creation time
`2026-11-23T10:30:00.617Z`. `just restore-drill` passed without a legacy-version
flag: four users and 126 currency transactions all reconcile. The private copy
and temporary server were removed, loopback port 3113 was released, and the
source SHA-256 stayed unchanged. No production restore or accounting changes
were performed.

Closed active acceptance records (preserved verbatim):

- **Time-delivery outcomes and nightly ledger monitoring (2026-11-21)** — backend and dashboard deployment verified on November 22: deployed helper/scheduler/dashboard hashes match the previous release, the API and workers are healthy, and APK 214 is published. Installed-device acceptance and a scheduled ledger-check observation remain pending. 🧑 needs-human: all four configured ADB devices were unavailable on November 22; verify real approvals/delivery and the scheduled check without corrupting production data.

- **Per-grant Deliver now (2026-11-23)** — locally implemented on parent web/mobile for holiday exceptions. Queued bonuses, purchases and redeemed savings can bypass PayDirt windows once without changing the regular schedule; expiry, live claims and uncertain-result protections remain. Migration `1717000046` and a new release are required. A stale purchase-record publisher loop is also fixed, with exactly-one-deduction coverage. 🧑 needs-human: deploy and verify a real queued grant on-device; confirm Family Link restrictions separately.

- **Kid weekly recap earnings (2026-11-23)** — local backend change adds chore-earned screen minutes and the current-rate dollar equivalent of Grit earned. Real-PocketBase checks cover historical/used/cancelled time, rate overrides and missing rates. 🧑 needs-human: deploy with the pending batch and confirm the recap on a kid device; this addition needs no APK update.

- **Optional timer proof and conversation limits (2026-11-22)** — both kid layouts offer “I already did this” with an explanation for unused/incomplete timers, including returned chores; photo requirements and parent approval remain. Parent web/mobile show the explanation and server-timed proof. New messages are limited to 20 per author/thread per 10 minutes, with safe retries and saved editable drafts. 🧑 needs-human: deploy backend/web/APK with `just ship`, then check the new controls, reminders and native keyboard on-device.

- **Backup version metadata (2026-11-21)** — the local drill passed against the November 21 household backup (4 users, 116 transactions). The [backup hook](../../pocketbase/pb_hooks/backups.pb.js) was deployed on November 21 and its deployed hash matches the source; the backend restarted successfully. Confirm the next archive includes `paydirt-backup.json`, removing the need to establish legacy versions manually. 🧑 needs-human: pull the next backup for its metadata check.

## Bank-first release device acceptance (2026-11-24)

The owner confirmed the camera issue is resolved and accepted bank-first
rewards and delivery visibility after shipping `e41a9e2`. These are owner-reported
device results. They do not claim separate forced activity-destruction testing,
web browser verification, or execution of Deliver all queued now; those gaps
remain in the [acceptance plan](../plans/feature-acceptance.md). No additional
code changes or production actions were performed for this acceptance update.

## Parent parity pass (2026-11-24)

- **Screen-by-screen parity pass (2026-11-02)** — compare web and mobile directly rather than by keyword: create/edit chore, templates, thresholds, household settings, kid detail. List every field, validation and confirmation that differs, fix the cheap gaps in the same change, and log the rest here. Include the new settings menu item and grit dialog. ~2 hrs.
  - Inspection on 2026-11-23 found matching main fields in chore/template forms, household thresholds/settings, header navigation and Grit dialogs. Fixes remain open: mobile chore editing loses the existing deadline time; web household/kid settings retain cancelled drafts; native avatar/rate controls lack top Save/Cancel; web proposal prefills retain unrelated draft restrictions; applying a template on either platform retains a prior absolute due date. Paused for the live performance investigation before editing these controls.

Verified implementation: mobile edit preserves household-local date/time; both
template prefills clear draft absolute deadlines; cancelled web household/kid
editors reload current saved values; native avatar/rate actions are at the named
header and Cancel resets the draft. Kid-idea approval now navigates to the web
review form. Parent goal targets accept dollars on both surfaces, use the kid’s
effective rate and round up through the shared conversion; reopening a cancelled
native goal no longer enables Add with an invisible old target.

The initial inspection’s proposal-draft diagnosis above was provisional: browser
execution found missing navigation; tab remount already supplies clean defaults.
The regression locks in navigation and clean defaults together.

Comparison covered chore/template reward, schedule, proof, reminder and limit
fields; household thresholds, rates, windows, expiry and pause; kid appearance,
mode, digest and Family Link controls; goals, co-parents, navigation and Grit
summaries. Native pickers/split panels and web combined panels retain different
layouts while exposing the same capabilities. Browser/native checks cover the
changed fields and cancellation. Physical keyboard/scroll and deployment checks
remain in the acceptance plan; no production update is claimed.

## Expiry dry-run preview (2026-11-24)

- **Expiry dry-run preview (2026-11-02)** — before a parent turns `expiry_days` on (or changes it), settings shows 'N grit would lapse today' per kid, computed with the shared `expiryLapse` against the live ledger, so the first cron run is never a surprise. Read-only; web and mobile together. ~1-2 hrs.

Parent web/mobile use the shared oldest-first expiry replay against each kid’s
current full ledger and balance. They show the estimated loss, disabled/paused
wording, and block a changed positive expiry period until its preview succeeds.
Neither preview nor settings Save writes expiry adjustments. Real PocketBase
checks cover spent, fresh, non-earn and already-processed lots, authorization and
unchanged accounting; native and browser form checks pass. The browser also
verifies Save waits for a delayed preview. Owner rollout remains separate.

## Grant-delivery status freshness (2026-11-24)

- **Grant-delivery status freshness (2026-11-23)** — owner confirmed the parent-device override works, but Family Link receives the time about a minute before PayDirt shows Delivered. The backend currently imports worker receipts once per minute in [familylink.pb.js](../../pocketbase/pb_hooks/familylink.pb.js). Tighten receipt reconciliation/status propagation while retaining the cron recovery path and exactly-once delivery/accounting. Accepted as a follow-up, not a blocker for the shipped release.

Visible parent web/mobile and both kid layouts poll completed receipts every
five seconds only while queued. Polls do not overlap or run in the background.
The authenticated endpoint scopes parents to their household and kids to their
own rows; receipt import serializes with cron and never creates or replays jobs.
Changed/queued counts drive refreshes. Cron still repairs publication and handles
windows, deferred work and remaining portions, publishing jobs only after the
receipt transaction commits. A fail-before/pass-after probe verifies that ordering.

Isolated API checks cover simultaneous imports, household isolation, partial and
uncertain outcomes, replay protection and immutable accounting. A real native
screen and a browser with periodic import disabled prove the foreground path.
The browser-only fixture is copied into disposable hooks by the test runner and
is never part of production deployment. Google’s grant-call duration is unchanged;
this removes the status-import wait after a worker receipt exists. Owner rollout
and actual device/Family Link timing remain separate.
