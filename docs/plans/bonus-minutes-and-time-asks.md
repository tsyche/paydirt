# Bonus minutes and kid time asks

**TL;DR:** Kids can ask for more time. A parent can offer a chore, decline with a preset, or send a proactive offer when enabled. Approved offers pay into the held bank and require explicit redemption.

**Status:** Decided. Implemented locally. Device and rollout checks are in the roadmap.

**Last updated:** 2026-12-28

**Fold into:** [DATA_MODEL.md](../DATA_MODEL.md), [FEATURES.md](../../FEATURES.md), [DEPLOYMENT.md](../DEPLOYMENT.md#family-link-grants)

## Current ask and offer decisions

- Each kid can have one pending private request, with an optional note of up to 240 characters and one hour between requests. Both kid layouts show the response.
- Parents on web and mobile can decline with a preset or offer an eligible chore. Suggestions start with the least recently approved household chore. Parents can adjust bonus minutes in steps of five.
- A proactive offer uses the same one-off assignment and reward snapshot. Nudges are off by default and limited per kid per household day when enabled. The standalone parent bonus action remains available.
- Approval uses the normal and bonus rewards recorded on the offer. The optional daily cap counts the bonus minutes actually credited after the bank capacity limit, on the household approval date. If the credit would exceed the daily cap, the assignment stays in review.
- The existing earned-time bank owns redemption. Approval never starts delivery.

## Built: per-chore pay mode (2026-10-31)

- `pay_mode` (`bucks`/`time`/`both`) + `reward_minutes` on `chores` and `chore_templates`; `reward` is no longer required (a time-only chore pays 0).
- Approval pays by mode: Grit earn transaction and/or a held `time_ledger` earn. An explicit Use now choice or later redemption reserves 15–60 minutes; excess stays saved. Existing legacy queued rewards and direct parent bonuses retain the worker's 5–120-minute limit.
- **No assignment snapshot** (changed from the original draft): like `reward`, the Grit/minute earn rows are the snapshot, so editing a chore only affects future approvals.
- Undo now reverses the net of the assignment's own ledger rows (it used the chore's current reward, a latent bug), and is blocked once a minute earn or legacy time grant exists.
- Time-only approvals still count toward streaks. Web + mobile forms, badges and grant lists; tests in [chorePay.test.ts](../../packages/shared/src/chorePay.test.ts), [hooks.integration.test.ts](../../packages/shared/src/hooks.integration.test.ts), `familylinkQueue*.test.ts` and the web e2e.
- **Rollout:** the owner confirmed production Family Link purchases and chore grants on 2026-11-02. Later held-bank and redemption UX changes have separate deployment/device checks in [ROADMAP.md](../../ROADMAP.md#release-checks-for-implemented-work).

## Historical draft decisions

The `bonus_minutes` fields and always-bucks-plus-time model below were superseded by `pay_mode` and `reward_minutes`. The current ask and offer decisions supersede this draft.

- **Ask is free and not a currency event.** The kid taps 'Ask for more time' (optional note). Parents get a push and an inbox item.
- **Reply is one tap:** offer a chore with bonus minutes, deny with a preset reason, or give a small amount directly.
- **Bonus is on top of bucks, never instead of them.** A chore pays its normal reward plus `bonus_minutes`.
- **Per-chore default, per-assignment snapshot.** `chores.bonus_minutes` (default 0, so nothing changes until set) is copied to `assignments.bonus_minutes` at assign time. Later chore edits don't change what a kid was promised, matching how spend terms are immutable. A parent offering a chore to a kid who asked just sets or edits `bonus_minutes` on that assignment.
- **Nudges are parent-triggered, never automatic.** Household settings: nudges on/off, max nudges per day, quiet hours (already exist), and a daily bonus-minutes cap per kid.
- **New `time_grants` collection**, not `spend_requests` with amount 0. A fake spend would need bypasses around the positive-amount guard, the approval-time `-amount` ledger transaction, and the immutable-terms rule, and would show up as a purchase in both apps.

## Deferred or rejected (and why)

- **Kid picks bucks or time.** At `screen_rate` the two are equal value, so choosing time just auto-spends bucks. It saves the kid one request step they already have, and the 6-year-old would always pick time, starving banking, goals and goods. Revisit as a per-chore 'kid's choice' mode only if asking stays constant after v1.
- **Staleness premium** (pay more for chores nobody has done lately). Rewards neglect. If added later, keep it small, capped, and based on the household rather than the kid.
- **Automatic nudges.** Kids learn to wait for offers and stop doing chores at normal prices.
- **LLM suggestions.** 'Smart' means a ranked query, below.

## Historical queue integration sketch

The existing [`lib/familylink.js`](../../pocketbase/pb_hooks/lib/familylink.js)
already reconciles `spend_requests` and `time_grants`. A future ask/offer should
reuse held earnings and explicit redemption, preserving immutable accounting,
existing queue jobs, and retry-safe worker receipts; no fake zero-price purchase
or duplicate grant path is needed.

## Original phases (require re-scoping)

| Phase | Scope | Rough effort |
|-------|-------|--------------|
| v1 | Ask button (KidHome + SimpleKidHome), parent reply sheet (web + mobile), `bonus_minutes` on chores and assignments, `time_grants` + generalized Family Link hooks, approval grants minutes, ntfy for ask/offer/result, household cap | 12-16 hrs |
| v2 | Suggested chores and minutes on the reply sheet: rank by days since the household last completed the chore, skip already-assigned, filter by kid; minutes = chore bucks / `screen_rate`, rounded to 5, editable | ~4 hrs |
| v3 | Parent-triggered nudge ('do this, get time') with per-day cap, using the same offer entity as the ask reply | ~4 hrs |

Ship v1 and watch whether asking drops before building v2/v3. Estimates are unverified.

## Original v1 rules (require re-scoping)

- **Approval:** a bonus assignment approval writes the normal earn transaction and creates a `time_grants` row (`queued` or `manual`, same rules as purchases). Streaks count the completion either way.
- **Undo:** Family Link grants are additive and can't be clawed back. Disable approval-undo for assignments with `bonus_minutes > 0`, or warn and reverse only the bucks. Prefer disabling.
- **Daily cap:** one total per kid covering purchased and bonus minutes, so the cap can't leak. Check first whether purchased time has a cap today; if not, define it here.
- **Guards, all server-side:** one open ask per kid, a cooldown between asks, bonus minutes in multiples of 5, no grant when the cap would be exceeded (convert to a plain no-bonus approval).
- **Kid UI:** the 6-year-old can read, but a denied ask still needs an icon-and-color state, not just a reason string.

## Original ask/offer test outline

- **Unit:** minutes rounding and cap math (shared package), suggestion ranking (v2).
- **Integration (live PB):** snapshot immutability, approval creates exactly one `time_grants` row, cap enforcement, ask guards, undo blocked, `verify-ledger` unaffected.
- **E2E:** ask → offer → complete → approve → grant row visible, on the Playwright dashboard.
- **Queue:** `reconcile` handles both collections without double-publishing a job (receipt keyed by id).

## Original open questions

- Does purchased screen time already have a daily cap? (Not checked. Time chores are uncapped except the advisory `max_per_period`.)
- Does the existing parent 'grant bonus' button stay as the direct give-a-few-minutes path, or fold into the reply sheet?
