# Features

**TL;DR:** This tracks PayDirt's implemented and planned features. See [ROADMAP.md](./ROADMAP.md) for rollout status and priorities.

## Implemented

- **Data model** — MVP collections ([docs/DATA_MODEL.md](./docs/DATA_MODEL.md)) as a verified PocketBase migration; TypeScript mirror in `packages/shared`.
- **Access rules** — household-scoped API rules for all collections; guard hook blocks kids from self-approving chores.
- **Currency hooks** — chore approval earns parentBucks, spend approval deducts, Kudos credits, ledger maintains cached balance, over-spending blocked, re-approval idempotent.
- **Notification hooks** — ntfy fires for chore assigned/completed/approved/rejected, Kudos awards, and spend submitted/resolved. Topics set per user; end-to-end delivery confirmed.
- **Shared client** (`packages/shared`) — typed PocketBase wrapper (auth, chores, assignments, currency, Kudos, spend). Integration-tested against live server.
- **Mobile sessions** — refresh saved account details and tokens at launch and on return to the app. Network/server failures preserve the saved login; authentication rejection returns to login.
- **Web dashboard** (`apps/web`, Next.js) — parent login, kids' balances, pending approvals (approve/reject), spend requests (approve/deny), create/assign chores, per-kid adjustment and Kudos action.
- **Mobile app** (`apps/mobile`, Expo + react-native-paper) — role-gated; kid screen (balance, chores, mark done, spend request); simplified mode for young kids; runs on emulator.
- **Simplified mode** — `SimpleKidHome` screen with giant text/buttons for early readers; branches on `simplified_mode` user field.
- **Adjust balances** — one parent control on web and mobile for Grit and screen time. Add Grit or dollars, direct screen minutes, or both. Remove Grit or available saved minutes with a reason. Time grants use the delivery window. Adjustments appear in their ledgers without earning Kudos.
- **Earned-time bank** — all new time-paying chore submissions bank their earnings on parent approval, including submissions from old APKs. Stored legacy Use now choices remain supported until the old-APK cleanup. Both kid layouts redeem 15–60 minutes in 15-minute steps without another approval or Grit charge. The kid selector shows the exact amount on its Use button and confirms the amount requested. Both kid layouts and parent web/mobile bank details show recent delivery results: queued, delivered, needs parent help, or returned to savings, including partial delivery and parent-confirmed delivery; extra accounting and history expand on demand. Held minutes never auto-deliver or expire; explicit queue confirmation handles after-hours use. Main Kids cards show only banked available time; each child's collapsed bank section expands into stacked saved, reserved, requested and queued totals plus history. Parent web/mobile share immutable history and retry-safe reservations. Existing queued grants remain unchanged. Foreground parent/kid screens check completed delivery receipts every five seconds while grants are queued; the minute cron retains publication/recovery duties.
- **Direct bonus time access** — Household settings can hide screen-time adjustments and Kudos time rewards for individual parents. Grit adjustments and Kudos remain available.
- **Read-only kid preview** — parents on mobile can inspect the child’s standard or simplified screen, including bank, chores, goals, family content, and alerts. Child actions and acknowledgments stay disabled.
- **Chore streaks** — once approved, a chore counts on the day the kid submitted it in the household’s timezone. Multiple chores submitted on the same day count as one streak day.
- **Badge shelf** — kids and the parent’s mobile kid preview show earned badges and a Show all badges tile. The catalog dims locked badges and lets kids tap any badge to see its requirements, progress and reward.
- **First-unlock badge rewards** — approved-chore and savings-goal milestones award Grit. First balance crossings at 100 and 500 each award 30 saved minutes. Both rewards respect bank caps. Badge minutes stay saved until redeemed.
- **Streak badges** — tap a streak badge to see how many distinct runs reached that milestone, the household date of each unlock, and any recorded reward. Both kid layouts and the parent’s mobile kid preview use the same badge shelf.
- **Dollar or Grit entry** — parents can enter Kudos, adjustments, chore and template rewards, and household reward amounts in either unit on web and mobile. Kids can use either unit when requesting a purchase, suggesting a chore, setting a goal, or paying a sibling. Individual actions use the acting or receiving kid’s effective conversion as appropriate. Shared rewards use the household conversion. Transactions still settle in Grit.
- **$100 Grit bank cap** — both kid layouts require acknowledgment at $75, $95, and $100 and show a red warning when full. Parents see the warning tier on web and mobile. Spending or a parent-recorded manual cash-out frees space for future earnings.
- **Kudos** — parents recognize a child with an optional note, Grit, screen time, or both. Every award counts once toward the kid’s badge and private history. Grit goes to the currency ledger and time follows the delivery window. Both parent surfaces explain how Kudos differs from a balance adjustment.
- **Kid-to-kid Grit payments** — both kid layouts let kids send in-app Grit to another child in their household without a parent approval. Pending purchases reserve their Grit. Both kids see their own recent payments, and parents see both sides in the ledger.
- **Sibling visibility** — separate household switches, both off by default, let kids see each other's balances and stats (streaks, approved chores, leaderboard); enforced by the server.
- **Delivery batch results and grant traces** — parent web/mobile report each delivery override and retry only failed requests. The parent bank shows dated approval, reservation, return, and delivery history. Pooled earned minutes are attributed oldest first for display.
- **Parent dashboard refresh status** — web and mobile retain dashboard rows and drafts after a failed refresh, show the last successful refresh, and offer a read-only retry.
- **Ledger view** — web "📒 Ledger" tab (per-kid + month filter, net total) and a mobile ledger tab show the full transaction history with household-timezone dates and times.
- **photo_required enforcement** — server guard ([guards.pb.js](pocketbase/pb_hooks/guards.pb.js)) rejects completion without a photo; `KidHome` shows camera button for photo-required chores (`expo-image-picker`).
- **Chore repeat limits** — optional `max_per_period` per chore (and every starter chore); assigning a kid past it prompts "assign anyway?" in web and mobile. Manual assignments are advisory; automatic recurrence enforces the limit.
- **Take a kid off a recurring chore** — parents on web and mobile stop a recurring chore for one kid without archiving it for everyone. Their unfinished occurrence closes, submitted work still waits for approval, and assigning the chore again puts them back on.
- **Chore notes** — optional plain-text instructions (up to 1,000 characters) in web/mobile create and edit forms, copied through templates and shown on kid cards and approval rows. Existing assignments display the current chore note.
- **Starter chores** — curated chores by age band (4-6, 7-9, 10-12, 13+) in [packages/shared/src/starterChores.ts](packages/shared/src/starterChores.ts); web Chores tab picker skips ones already added, and `just go-live` can seed whole bands.
- **Approval undo** — "Recently approved" section in dashboard; `undoApproval()` moves the assignment back to completed and a server hook writes the compensating ledger entry (double-undo impossible; kids blocked from touching approved chores).
- **Parent approval ordering** — pending chore approvals, spend requests, chore ideas, and pending screen-time grants appear before settled history. Approval and time-grant sections remain visible with empty messages. Past screen time starts collapsed above expanded recently approved chores. Web and mobile start past grants and recently approved chores at five items each; Show more loads ten more until the end. Outstanding actions remain unlimited.
- **Web navigation** — the selected dashboard tab is kept in the URL across refresh and browser Back/Forward. Kid chore sections start collapsed.
- **Web header on phones** — the header grows to fit its buttons, so none are cut off or hidden, and the sticky tab bar stays below it. Desktop keeps one 64px row.
- **Partial credit** — parent-only percentage approval on web/mobile, with 25/50/75% picks and a custom percentage. Grit scales to two decimals; minutes round down to five-minute steps. Approval closes the chore and counts as done (including race resolution); no remainder stays open. Zero-payout percentages are rejected. Undo reverses the actual payout; time grants remain irreversible. Installed-device acceptance is pending.
- **Real-time updates** — kid screens subscribe to their assignments + balance via PocketBase realtime (`subscribeToKidUpdates()`); approvals appear without pull-to-refresh. SSE polyfill (`react-native-sse`) on mobile.
- **Household broadcast** — parent sends a one-liner to all kids from the dashboard; `broadcasts` collection + ntfy fan-out hook; only parents can send. The other parent gets the full text (attributed to the sender) and the kids can answer with one-tap canned replies (`broadcast_replies`), which push to both parents.
- **Household shopping list** — kids request items on mobile using text or repeat staples. Parents add, buy, and dismiss items on web and mobile. Matching open names merge within a household. Kids see their own requests and get a Bought notification.
- **Integration test suite** — live API tests for the shared client and every PB hook/guard (currency math, undo reversal, photo guard, balance guard, role guards, broadcast rules, realtime). `just test-integration`.
- **Playwright e2e** — dashboard golden path (create → assign → complete → approve → undo) and broadcast UI. `just test-e2e`.
- **ntfy kill-switch** — `NTFY_DISABLED=1` suppresses all sends so test runs don't blast the real public topics.
- **Chore conversations** — private, occurrence-specific threads on parent web/mobile and both kid layouts. Send message is separate from Approve/Reject; kids can submit a note with proof. Messages and decision events remain available before/after approval and through personal archives. 1,000-character messages, protected reference photos on rejections and partial approvals, with live camera capture on mobile, corrections via follow-up replies, persistent drafts and retry deduplication. Author, time, and recipient scope are server-owned; reassignment does not expose the prior kid's messages. Legacy feedback is retained in context. Alerts reopen the exact thread; Android push routing requires the updated APK. New text messages are limited to 20 per person per chore in a rolling 10-minute window; accepted retries and decisions are exempt. Throttled drafts remain saved and editable on web/mobile.
- **Optional half credit without a photo** — per-chore opt-in on parent web and mobile. Both kid layouts show the expected half reward and ask for confirmation before accepting a photo-free submission. Parents can award 50% or less, or send it back for fresh proof and full credit.
- **Rejected-chore flow** — kids reply to rejections (`kid_response`, parents notified + shown in dashboard) or resubmit; resubmission requires a freshly uploaded photo, enforced server-side. Simplified mode gets a big "Try again 📷" button.
- **Kid history** — both layouts fetch the latest 50 approvals. Standard mode starts collapsed and shows those records when expanded; simplified mode shows Past chores directly, starting with 5 and revealing 10 more per tap.
- **Deadlines + escalating reminders** — optional `due_at` per chore; cron escalates 24h → 2h → overdue (parents pinged on overdue).
- **Recurring due days** — daily due time, weekly weekday/time, or monthly day/time on chores and templates (household timezone). Each new assignment snapshots its next deadline; overdue chores stay open at full pay and reminders escalate once per stage. Monthly days clamp to month end. Daily recurrence resets at household midnight: yesterday's pending approval does not block today, but an older occurrence completed today counts toward today's limit.
- **Race mechanic** — race chores assigned to everyone; first approval wins, the rest auto-close with a "who won" notification.
- **Kid-proposed chores** — kids pitch a chore + asking price; parents approve at a negotiated reward (auto-creates chore + assignment) or decline.
- **Savings goals** — kid and parent targets with progress bars; parents on web/mobile and kids in the standard view can enter targets in Grit or dollars and preview both amounts. The dollar target stays fixed until edited. The Grit requirement follows the kid’s effective rate, and older goals with no saved dollar amount retain their Grit target. A hook marks the goal achieved and notifies both sides when a credit reaches the Grit requirement.
- **Bank threshold** — ntfy nudge on each upward crossing to the kid when their balance crosses the household threshold.
- **Weekly economy alerts** — optional parent alerts for potential dollars, actual earned dollars, and bought or earned screen minutes. Household settings apply each limit per child. One alert per child, metric, and household week. Web and mobile have the same settings, and vacation mode suppresses alerts.
- **Currency expiry** — optional: unspent earn lots older than N days lapse via compensating adjustments (daily cron), capped at current balance. Parent web/mobile settings preview each kid’s loss from the current ledger before a positive expiry change can be saved; previewing or saving the setting does not deduct rewards.
- **Goods conversion display** — household `goods_rate` (bucks per $1) shown on spend requests and the kid's spend dialog.
- **Per-chore pay mode** — each chore (and template) pays bucks, screen minutes, or both (`pay_mode`, `reward_minutes`); change it any time, it applies to future approvals. Minutes enter the held earned-time bank; explicit redemption creates `time_grants` with the existing manual fallback; approval of a chore that granted time can't be undone. Web + mobile forms, badges on chore cards, kid views and approvals. Plan: [bonus-minutes-and-time-asks](docs/plans/bonus-minutes-and-time-asks.md).
- **Ask for more time** — kids can send a private request with an optional note. Parents on web and mobile can decline with a preset or offer an eligible chore with bonus minutes. A household can enable parent-initiated offers and cap the bonus minutes credited per kid per day. Approval pays the promised reward into the held bank. The kid redeems explicitly to start delivery. See [time asks](docs/DATA_MODEL.md#time_asks).
- **Chore activity calendar** — the parent Activity report on web and mobile shows a combined household grid for the last 52 weeks. Kids see their own activity on Home, with a current-month strip in Calm and Simple layouts. Parents can turn sibling heatmaps on or off in Household preferences. Sharing is off by default. Each day shows the approved chore count and posted Grit for those assignments.
- **Screen-time requests** — kids pick 15/30/45/60 min (both kid UIs); the server prices it at the household `screen_rate` (bucks per minute, default 1:1). Opt-in Family Link approval grants use a serialized worker; both parent UIs show results and manual completion. Host rollout remains in [ROADMAP Phase 2](ROADMAP.md#phase-2--family-link-automation).
- **Scheduled chore reminders** — per-chore "HH:MM"; cron reminds assigned kids once a day.
- **Approval nudges** — parents pinged when a completion sits unapproved longer than `nudge_hours`.
- **Help cancellation** — both kid layouts offer Cancel help request while help is requested. It clears the flag and linked parent alerts while preserving the chore’s completion state. Native interaction acceptance remains open.
- **Approval reactions** — parents react with an emoji from "Recently approved"; shown in the kid's history. The web/mobile reaction group stays at the top-right of the approved card, separate from Conversation.
- **Web approval-card context** — Partial credit has a percent control below Approve with an overlay editor; resubmissions have a badge, labelled previous parent feedback, and a separate child reply. Browser layout and partial-payout checks pass.
- **Approval feedback** — parents can approve with an optional private comment on web/mobile. The child sees it in the approval alert and standard history. Quick approval stays available; feedback does not change the payout.
- **Kid reminders** — kids set one-shot reminders (30m / 1h / 3h / tomorrow morning) on their own chores.
- **Chore swap** — kid offers a chore to a sibling, who accepts (takes ownership) or declines; guarded server-side.
- **Streak bonuses** — consecutive earn-days tracked per kid (🔥 shown in both apps); milestone bonuses at 3/7/14/30 days.
- **Weekly digest** — Sunday-evening ntfy summary to parents (per-kid chores, earned/spent, balances, pending approvals).
- **Vacation mode** — household pause switch suspends cron reminders, nudges, digest, and expiry.
- **Household settings panel** — currency name, bank threshold, expiry days, goods rate, screen rate, nudge hours, quiet hours, allowance, Kudos default, streak bonuses, vacation mode — all in the dashboard, with instant ⓘ tips.
- **Dev tooling** — `just fresh` starts PB + web + Expo in one command with emulator check, health polling, and cache clear; `just stop` kills everything including the emulator app; `just fresh nuke=1` wipes node_modules and reseeds. `just seed`, `just reset-db`, `just lint`, `just typecheck`.
- **CI pipeline** — GitHub Actions runs lint + typecheck + unit tests on pushes to `main` and PRs; integration + e2e (against a self-contained ephemeral PocketBase) run on `workflow_dispatch`.
- **Ledger integrity verifier** — `just verify-ledger` recomputes every user's balance from `currency_transactions` and diffs it against the cached value; non-zero exit on mismatch. Runs as part of `just test-all` / CI. A nightly read-only check at 03:15 alerts household parents only on drift; clean checks are silent and quiet hours still apply.
- **Scheduled-job test coverage** — fire/no-fire decision logic for reminders, deadline escalation, currency expiry, weekly digest, and streak milestones extracted into `packages/shared` as pure, clock-injectable functions, with vacation-mode-gated unit tests. `pb_hooks` can't import `packages/shared` (Goja has no TS/ESM support), so [scheduler.js](pocketbase/pb_hooks/lib/scheduler.js)/[streaks.js](pocketbase/pb_hooks/lib/streaks.js)/[balanceReactions.js](pocketbase/pb_hooks/lib/balanceReactions.js) mirror the same logic by hand, each pointing back at its tested counterpart.
- **Offline/unreachable-backend UX** — mobile app detects an unreachable PocketBase ([apps/mobile/lib/reachability.ts](apps/mobile/lib/reachability.ts)), shows a banner with manual retry, retries automatically on reconnect, and keeps last-known balance/data visible instead of blanking.
- **Notification deep links (Android)** — tapping a push notification opens the relevant screen via a `paydirt://` deep link ([apps/mobile/lib/deepLinks.ts](apps/mobile/lib/deepLinks.ts)); JS routing logic is unit-tested, verified on-device 2026-10-21 (warm and cold start).

- **Alerts and personal archives** — alerts, Kudos, approved chores, and settled screen-time grants can be archived per user with Undo and restored from Archived. Mobile history archives on a left swipe, with Archive also available in More actions. Editable parent chores swipe left to archive or right to edit and retain visible labelled action icons. Web has explicit actions. Rewards, badge totals, source records, and other users’ views stay intact. Unarchived alerts expire after 30 days; archived alerts are retained unless their underlying action is resolved. Native gesture/tray acceptance remains open.
- **Scheduled allowance** — household `allowance_amount`/`allowance_cadence` (daily/weekly) paid by cron, with kid notification.
- **Kid weekly recap** — Sunday 10 AM household time: Grit earned with its approximate dollar value at the kid’s current effective rate, chore-earned screen-time minutes, approved chores, and nearest savings goal. Counts earning events from the past seven days; spending/reserving/delivering minutes never earns them again. Missing dollar rates show unavailable; vacation mode pauses recaps.
- **"I need help" flag** — kid taps it on a chore; parents are pinged and see it in the approval queue.
- **Goal auto-save nudge** — `auto_save_percent` sends an informational percentage-based nudge after a positive ledger credit; it does not transfer or reserve funds. Goals share the current Grit balance.
- **Approval photo grid** — inline photo thumbnails with tap-to-enlarge in both approval queues.
- **Quiet hours** — household window that suppresses pushes without replay (still logged to the inbox).
- **Deliver now** — parents can confirm a one-off override on each queued bonus, saved-time redemption, or approved purchase from web/mobile Approvals. It bypasses PayDirt’s delivery window for the remaining minutes, preserves normal schedules/expiry and uses existing receipts to prevent replay. Family Link restrictions still apply; uncertain/manual grants remain manual-review tasks.
- **Banked-time queue confirmation and temporary delivery windows** — kids see the next opening and choose whether to queue or leave minutes saved. Parents can open a temporary per-kid window on web or mobile for 15, 30, 60, or 120 minutes. Eligible queued grants start delivery automatically. Parents can end the window early, and the saved schedule resumes. Family Link restrictions still apply.
- **Screen-time delivery windows** — weekday/weekend household windows, an optional IANA timezone, per-kid overrides, and optional queue expiry in web/mobile settings. Blank household window means unrestricted; blank kid override inherits and `all` overrides to unrestricted. Rewards are split to fit before closing, accounting for existing bonus; the remainder stays queued for automatic delivery at the next opening. Web/mobile show the queued remainder separately from kid-held saved minutes. Expiry routes to manual review without automatic refunds. Published jobs retain their settings snapshot; an in-flight grant can finish after closing. Device validation is deferred.
- **Timed chores** — optional continuous 1–480 minute timers on web/mobile chore and template forms. Assignment duration is fixed on creation; kids start once using the server clock. Both kid homes offer “I already did this” when the timer was unused or incomplete, requiring an explanation while preserving photo proof. Parent web/mobile approval rows show the explanation and timer evidence at submission, with no payout until approval. Progress survives restart and a local completion reminder survives navigation; successful submission cancels it. No pause/resume; parent approval still decides whether the work was done. Validation is deferred.
- **Backups + in-app updates** — nightly PocketBase backups (7 kept) and APK self-update from the host (`just ship`); see [docs/DEPLOYMENT.md](./docs/DEPLOYMENT.md).
- **Parent Overview** — chart-icon modal (web + mobile): paid vs. potential for a week/month/year, screen-time vs. real-money redemptions, per-kid chores, streak and earnings, weekly potential beside each kid's actual average (last four full weeks, household timezone, new kids divided by their own full weeks, one-offs and streak bonuses included).
- **Kid My Bank** — both kid homes separate available grit, total/pending spending, alternative dollar/screen-minute values, estimated chore earnings, banked screen time, and savings goals. Goals share the bank balance rather than reserving separate pots. Phone/tablet browser renders and calculation tests pass; native acceptance remains open.
- **In-app update** — the app downloads the new APK in-process with progress, then hands it to the installer (survives the "Install unknown apps" restart).

## Not Yet Implemented

- **Off-LAN access** — devices reach PocketBase only on the home LAN; see [ROADMAP.md](./ROADMAP.md).

## MVP Target

**Chores**
- Create/edit/delete chores (name, description, reward)
- One-off and recurring (daily, weekly, custom cadence)
- Assign to one or multiple children
- Status flow: assigned → completed (child) → approved/rejected (parent)
- Rejection notification with optional parent message
- Optional photo proof on completion

**Kid app**
- View assigned chores
- Mark complete (with optional photo)
- View parentBucks balance
- Submit spend request (parent notified immediately)
- Spend request history

**Parent app (web + Android)**
- Dashboard: pending approvals, chore status, balances
- Manage chores and assignments
- Approve/reject completions
- Approve/deny spend requests

**Currency**
- Configurable currency name and per-chore reward
- Earned on parent approval
- Spend flow: request → approve/deny → deduct

**Notifications (ntfy)**
- Child: chore assigned, spend approved/denied, chore rejected
- Parent: chore pending approval, spend request submitted
- Configurable topic per user
- Actionable alerts clear after their linked action succeeds; unrelated alerts remain.
  In-app lists refresh live. Android tray cleanup requires the updated APK.
  Older alerts without an action link remain manually dismissible.
