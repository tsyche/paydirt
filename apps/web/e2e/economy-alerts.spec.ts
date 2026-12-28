import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";
import { adminPb, cleanupChores, cleanupUsers } from "../../../packages/shared/src/integration.cleanup";

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PASSWORD = "password123";

test.use({ viewport: { width: 390, height: 844 } });

test("a parent saves weekly economy limits and sees a potential alert after assigning a chore", async ({ page }) => {
  const admin = await adminPb();
  const suffix = randomUUID();
  const household = await admin.collection("households").create({ name: `Weekly limits ${suffix}`, goods_rate: 10 });
  const parentEmail = `weekly-parent-${suffix}@test.local`;
  const kidName = "Weekly limits kid";
  const userIds: string[] = [];
  const choreIds: string[] = [];

  try {
    for (const user of [
      { email: parentEmail, role: "parent", display_name: "Weekly limits parent" },
      { email: `weekly-kid-${suffix}@test.local`, role: "child", display_name: kidName },
    ]) {
      const record = await admin.collection("users").create({
        ...user, household: household.id, password: PASSWORD, passwordConfirm: PASSWORD, verified: true,
      });
      userIds.push(record.id);
    }
    const parent = new PaydirtClient(PB_URL);
    await parent.login(parentEmail, PASSWORD);
    const chore = await parent.createChore({
      household: household.id, name: "Sweep front steps", reward: 35,
      type: "recurring", cadence: "weekly", active: true,
    });
    choreIds.push(chore.id);

    await page.goto("/");
    await page.getByPlaceholder("Email").fill(parentEmail);
    await page.getByPlaceholder("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in", exact: true }).press("Enter");
    await expect(page.getByRole("tab", { name: /Chores/ })).toBeVisible();

    const panel = page.locator(".settings-panel");
    const potential = panel.getByLabel("Weekly potential dollars");
    const earned = panel.getByLabel("Weekly earned dollars");
    const screen = panel.getByLabel("Weekly screen minutes");
    const save = panel.getByRole("button", { name: "Save", exact: true });
    const openLimits = async () => {
      await page.getByRole("button", { name: /Settings/ }).press("Enter");
      const group = panel.getByText("Weekly economy alerts", { exact: true });
      await expect(group).toBeVisible();
      await group.press("Enter");
    };
    await openLimits();
    await expect(potential).toHaveValue(/^(?:0)?$/);
    await expect(earned).toHaveValue(/^(?:0)?$/);
    await expect(screen).toHaveValue(/^(?:0)?$/);
    await potential.fill("2.75");
    await earned.fill("13.25");
    await screen.fill("45.5");
    await save.press("Enter");
    await expect(panel.getByText(/whole screen minutes/)).toBeVisible();
    await expect(potential).toHaveValue("2.75");
    await screen.fill("45");
    await save.press("Enter");
    await expect(panel).toBeHidden();

    await page.reload();
    await openLimits();
    await expect(potential).toHaveValue("2.75");
    await expect(earned).toHaveValue("13.25");
    await expect(screen).toHaveValue("45");
    await potential.fill("10");
    await panel.getByRole("button", { name: "Cancel", exact: true }).press("Enter");
    await expect(panel).toBeHidden();

    await page.getByRole("tab", { name: /Chores/ }).click();
    const choreRow = page.locator(".card.row").filter({ hasText: chore.name });
    await choreRow.getByRole("checkbox", { name: kidName }).check();
    await choreRow.getByRole("button", { name: "Assign (1)", exact: true }).press("Enter");
    await expect(choreRow.getByRole("status")).toContainText(`Assigned to ${kidName}`);

    await page.getByRole("tab", { name: /Alerts/ }).click();
    const alert = page.locator(".card.row")
      .filter({ hasText: kidName })
      .filter({ hasText: "$3.50" });
    await expect(alert).toHaveCount(1);
    await expect(alert).toContainText("$2.75");

    await openLimits();
    await potential.fill("");
    await save.press("Enter");
    await expect(panel).toBeHidden();
    await expect.poll(async () => await parent.getHousehold(household.id)).toMatchObject({
      weekly_potential_alert_dollars: 0,
      weekly_earned_alert_dollars: 13.25,
      weekly_screen_alert_minutes: 45,
    });
  } finally {
    await cleanupChores(choreIds);
    await cleanupUsers(userIds);
    await admin.collection("households").delete(household.id);
  }
});
