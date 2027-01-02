import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Guard for the 'Parent parity' rule: parent-facing logic that must come from @paydirt/shared
// on both platforms, so a rule change can't land on only one. Add a row when a new
// parent feature gets shared logic. A one-sided helper needs a reason in ROADMAP.md instead.
const root = join(__dirname, "../../..");
const web = ["apps/web/app/components/Dashboard.tsx", "apps/web/app/components/ParentBadgeSummary.tsx", "apps/web/app/components/OverviewView.tsx"];
const mobile = ["apps/mobile/components/KidDetail.tsx", "apps/mobile/components/ParentBadgeSummary.tsx", "apps/mobile/components/GoalTargetInput.tsx", "apps/mobile/components/AssignKids.tsx", "apps/mobile/screens/ParentHome.tsx", "apps/mobile/components/OverviewView.tsx"];

const shared = [
  "goalProgressTarget",
  "goalTargetLabel",
  "goalBadgeStatus",
  "goalBadgeMinimumWarning",
  "computeBadges",
  "countEarnedBadges",
  "assignState",
  "takeOffQuestion",
  "unassignChore",
  "trailingWeeksRange",
  "weeklyAverage",
];

const read = (files: string[]) => files.map((f) => readFileSync(join(root, f), "utf8")).join("\n");

describe("parent parity: shared helpers used on both platforms", () => {
  const webSrc = read(web);
  const mobileSrc = read(mobile);
  it.each(shared)("%s is used by web and mobile parent screens", (name) => {
    const re = new RegExp(`\\b${name}\\b`);
    expect(re.test(webSrc), `web does not use ${name}`).toBe(true);
    expect(re.test(mobileSrc), `mobile does not use ${name}`).toBe(true);
  });
});
