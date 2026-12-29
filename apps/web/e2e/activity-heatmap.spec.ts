import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";
import { adminPb, cleanupChores, cleanupUsers } from "../../../packages/shared/src/integration.cleanup";

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PASSWORD = "password123";

test.use({ viewport: { width: 320, height: 760 }, hasTouch: true, locale: "en-US" });

test("household activity combines kids and supports keyboard and touch on a narrow screen", async ({ page }) => {
  const admin = await adminPb();
  const suffix = randomUUID();
  const timeZone = "Pacific/Honolulu";
  const household = await admin.collection("households").create({
    name: `Activity ${suffix}`, grant_timezone: timeZone, goods_rate: 10, kids_see_stats: true,
  });
  const parentEmail = `heatmap-parent-${suffix}@test.local`;
  const userIds: string[] = [];
  const choreIds: string[] = [];

  try {
    for (const [index, role] of ["parent", "child", "child"].entries()) {
      const email = index === 0 ? parentEmail : `heatmap-kid-${index}-${suffix}@test.local`;
      const user = await admin.collection("users").create({
        email, role, display_name: `Heatmap user ${index}`, household: household.id,
        password: PASSWORD, passwordConfirm: PASSWORD, verified: true,
      });
      userIds.push(user.id);
    }
    const parent = new PaydirtClient(PB_URL);
    await parent.login(parentEmail, PASSWORD);
    const utcDay = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const instant = new Date(`${utcDay}T02:00:00Z`);
    const dateLabel = instant.toLocaleDateString("en-US", {
      weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone,
    });
    for (const [index, id] of userIds.slice(1).entries()) {
      const chore = await parent.createChore({
        household: household.id, name: `Heatmap chore ${index}`, type: "oneoff", active: true, reward: 7 + index * 3,
      });
      choreIds.push(chore.id);
      const assignment = await parent.assignChore(chore.id, id);
      await admin.collection("assignments").update(assignment.id, { status: "completed" });
      await parent.pb.collection("assignments").update(assignment.id, {
        status: "approved", credit_percent: 100, approved_at: instant.toISOString(),
      });
      await parent.updateChore(chore.id, { reward: 99 });
    }

    await page.goto("/");
    await page.getByPlaceholder("Email").fill(parentEmail);
    await page.getByPlaceholder("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
    await page.getByRole("tab", { name: /Chores/ }).click();
    const originalWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    const details = page.getByRole("button", { name: /Monthly activity details/ });
    await expect(details).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByText(/✅ Chores:/)).toHaveCount(0);
    const heatmap = page.getByRole("region", { name: "Household chore activity" });
    const cells = heatmap.getByRole("button");
    await expect(cells).toHaveCount(364);
    const busyDay = heatmap.getByRole("button", { name: `${dateLabel} · 2 chores · 17 Grit` });
    await busyDay.tap();
    await expect(heatmap.getByRole("status")).toHaveText(`${dateLabel} · 2 chores · 17 Grit`);
    await expect(busyDay).toHaveAttribute("aria-pressed", "true");
    await busyDay.press("ArrowLeft");
    await expect(heatmap.getByRole("status")).toContainText("0 chores · 0 Grit");
    await busyDay.press("Home");
    await expect(cells.first()).toBeFocused();
    await cells.first().press("End");
    await expect(cells.last()).toBeFocused();
    expect(await heatmap.evaluate((node) => node.getBoundingClientRect().right)).toBeLessThanOrEqual(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(originalWidth);
    await details.tap();
    await expect(page.getByText(/✅ Chores:/).first()).toBeVisible();
    await details.tap();
    await expect(page.getByText(/✅ Chores:/)).toHaveCount(0);
    await expect(cells.last()).toHaveAttribute("aria-pressed", "true");
  } finally {
    await cleanupChores(choreIds);
    await cleanupUsers(userIds);
    await admin.collection("households").delete(household.id);
  }
});
