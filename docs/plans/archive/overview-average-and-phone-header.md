# Overview weekly average and phone header

**TL;DR:** Two small parent-facing fixes. The Overview shows what each kid really earned per week over the last four full weeks, next to the best-case "Weekly potential". The web header stops cutting off its buttons on phones.
**Status:** Archived 2027-01-02; shipped 2027-01-01, see the shipped entries for [the average](../../ledger/ROADMAP_SHIPPED.md#2027-01-01--overview-four-week-average-beside-weekly-potential) and [the phone header](../../ledger/ROADMAP_SHIPPED.md#2027-01-01--web-header-fits-its-buttons-on-phones)
**Last updated:** 2027-01-01
**Fold into:** [FEATURES.md](../../../FEATURES.md)

## Part 1: Four-week average in the Overview

**Problem:** "Weekly potential per kid" assumes that every recurring chore is done every time. Nothing beside it shows what a kid really earns, so the number looks high.

**Where:** the "Weekly potential per kid" section of `OverviewView.tsx` in `apps/web/app/components/` and in `apps/mobile/components/`. The calculation goes in `packages/shared/src/overview.ts`, so both apps use the same one.

**Rules**

- The average covers the last four full weeks, Monday to Sunday, in the household timezone. The current week is left out, because a part week would pull the average down.
- It counts the same Grit as the existing "Earned" figure: `summarizePeriod(...).earned`. Kudos, parent adjustments and spending are not included.
- Divide by 4. For a kid whose account is newer than that, divide by the number of full weeks since the account was created.
- A kid without one full week shows "–". A kid with full weeks but no earnings shows 0.
- The average does not change when the parent switches between Week, Month and Year or pages through periods.

**Acceptance criteria**

1. On web and mobile, each kid's entry shows the average in Grit per week beside the potential Grit per week.
2. Labels make clear which figure is the real average and which is the ceiling. The explanation under the section says that the average covers the last four full weeks.
3. Earnings from the current week, and from more than four full weeks ago, do not change the average.
4. Kudos, adjustments and spending do not change the average.
5. A new kid is divided by their own full weeks; a kid without one full week shows "–".
6. Switching or paging the period leaves the average as it was.
7. If the average cannot be loaded, the existing error message shows and no false 0 appears.
8. At 390px wide, the web section has no sideways scrolling and every value keeps its label.

**Tests:** unit tests in `packages/shared/src/overview.test.ts` for the week boundaries, new kids and excluded transaction types. One web browser test and one mobile component test for the display.

## Part 2: Web header on phones

**Problem:** at 390px wide the header buttons wrap to two rows, but `.app-bar-inner` has a fixed height of 64px. The top row is cut off and the second touches the lower edge.

**Where:** `.app-bar-inner` and the sticky `.tabs` rule (`top: 72px`) in `apps/web/app/globals.css`, and the header in `apps/web/app/components/Dashboard.tsx`.

**Acceptance criteria**

1. At 360px and 390px wide, every header control is fully visible inside the header, with space above and below it, and can be clicked.
2. After scrolling, the sticky tab bar sits below the header and does not overlap it.
3. The page has no sideways scrolling at 360px and 390px.
4. At 1280px wide the header keeps its 64px height and single row.

**Tests:** extend `apps/web/e2e/ui-spacing.spec.ts`, which already checks these widths. The new check must fail before the fix.

## Order

Build Part 1 and Part 2 as separate slices, each with its own commit. They do not depend on each other.

## Out of scope

- The "Overview reassessment" roadmap item: the dollar figure in the header, lifetime totals for kids, and the trend chart.
- Changes to the potential calculation, chore pay or the database.
- Deploying, building an APK or publishing a release.

## When done

- Move both roadmap items to `docs/ledger/ROADMAP_SHIPPED.md`. The average is listed twice in `ROADMAP.md`: under "Recommended next" and in the backlog as "Overview weekly potential looks high".
- Update the Parent Overview line in `FEATURES.md`.
