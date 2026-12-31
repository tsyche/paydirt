import { randomUUID } from "node:crypto";
import { expect, test, type Locator } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";
import { adminPb, cleanupChores, cleanupUsers } from "../../../packages/shared/src/integration.cleanup";

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PASSWORD = "password123";

test.use({ viewport: { width: 390, height: 844 } });

/** press() does not wait for a button to be enabled, and a keypress on a disabled one is lost. */
async function pressEnter(target: Locator) {
  await expect(target).toBeEnabled();
  await target.press("Enter");
}

test("a parent offers a suggested chore and approves the promised Grit and saved minutes", async ({ page }) => {
  const admin = await adminPb();
  const suffix = randomUUID();
  const household = await admin.collection("households").create({
    name: `Time asks ${suffix}`, goods_rate: 10, screen_rate: 1,
    grant_weekday_window: "none", grant_weekend_window: "none",
    time_offer_daily_cap_minutes: 15, time_offer_nudges_enabled: true,
  });
  const parentEmail = `offer-parent-${suffix}@test.local`;
  const kidEmail = `offer-kid-${suffix}@test.local`;
  const siblingEmail = `offer-sibling-${suffix}@test.local`;
  const userIds: string[] = [];

  try {
    for (const user of [
      { email: parentEmail, role: "parent", display_name: "Time offer parent" },
      { email: kidEmail, role: "child", display_name: "Time offer kid" },
      { email: siblingEmail, role: "child", display_name: "Time offer sibling" },
    ]) {
      const record = await admin.collection("users").create({
        ...user, household: household.id, password: PASSWORD, passwordConfirm: PASSWORD, verified: true,
      });
      userIds.push(record.id);
    }
    const parent = new PaydirtClient(PB_URL);
    const kid = new PaydirtClient(PB_URL);
    const sibling = new PaydirtClient(PB_URL);
    await parent.login(parentEmail, PASSWORD);
    const child = await kid.login(kidEmail, PASSWORD);
    const otherChild = await sibling.login(siblingEmail, PASSWORD);
    const source = await parent.createChore({
      household: household.id, name: "Sweep the hallway", type: "oneoff", active: true,
      pay_mode: "both", reward: 20, reward_minutes: 10,
    });
    const note = "Could I do an extra chore for game time?";
    const ask = await kid.askForTime(note);

    page.on("dialog", (dialog) => void dialog.accept());
    await page.goto("/");
    await page.getByPlaceholder("Email").fill(parentEmail);
    await page.getByPlaceholder("Password").fill(PASSWORD);
    await pressEnter(page.getByRole("button", { name: "Sign in", exact: true }));
    await pressEnter(page.getByRole("tab", { name: /Approvals/ }));
    await expect(page.getByText("Time asks", { exact: true })).toBeVisible();
    await expect(page.getByText(note, { exact: true })).toBeVisible();
    await pressEnter(page.getByRole("button", { name: "Offer chore", exact: true }));

    const timeAsks = page.getByRole("region", { name: "Time asks" });
    const suggestions = timeAsks.getByRole("combobox");
    const bonus = page.getByLabel("Bonus minutes", { exact: true });
    await expect(suggestions.locator("option").filter({ hasText: source.name })).toHaveCount(1);
    await expect(timeAsks.getByRole("button", { name: "Offer chore", exact: true })).toBeDisabled();
    await suggestions.selectOption(source.id);
    await bonus.fill("15");
    await pressEnter(page.getByRole("button", { name: "Send offer", exact: true }));

    const getAsk = () => kid.pb.collection("time_asks").getOne(ask.id);
    await expect.poll(getAsk).toMatchObject({ status: "offered", bonus_minutes: 15 });
    const offer = await getAsk();
    expect(offer.assignment).toBeTruthy();
    expect(await kid.getBalance(child.id)).toBe(0);
    expect((await kid.getTimeBank(child.id)).ledger).toHaveLength(0);

    await parent.updateChore(source.id, { reward: 60, reward_minutes: 45 });
    await parent.updateHousehold(household.id, { time_offer_daily_cap_minutes: 10 });
    await kid.markComplete(offer.assignment);
    await page.reload();
    await page.getByRole("tab", { name: /Approvals/ }).click();
    const approval = page.locator(".card.row").filter({ hasText: source.name }).filter({
      has: page.getByRole("button", { name: "Approve", exact: true }),
    });
    const approve = approval.getByRole("button", { name: "Approve", exact: true });
    await pressEnter(approve);
    await expect(page.getByText(/daily .*?(cap|limit)/i)).toBeVisible();
    expect((await kid.getConversationAssignment(offer.assignment)).status).toBe("completed");
    expect((await kid.getTimeBank(child.id)).ledger).toHaveLength(0);

    await parent.updateHousehold(household.id, { time_offer_daily_cap_minutes: 15 });
    await pressEnter(approve);
    await expect.poll(async () => (await kid.getConversationAssignment(offer.assignment)).status).toBe("approved");

    const earnings = await admin.collection("currency_transactions").getFullList({
      filter: admin.filter("related_assignment = {:id} && type = 'earn'", { id: offer.assignment }),
    });
    expect(earnings).toHaveLength(1);
    expect(earnings[0]!.amount).toBe(20);
    const bank = await kid.getTimeBank(child.id);
    const given = bank.ledger.filter((row) => row.assignment === offer.assignment && row.kind === "earn");
    expect(given).toHaveLength(1);
    expect(given[0]!.minutes).toBe(25);
    expect(bank.grants).toHaveLength(0);

    const otherAsk = await sibling.askForTime("Could I earn some time too?");
    await expect(timeAsks.getByText(otherAsk.note!)).toBeVisible();
    await pressEnter(timeAsks.getByRole("button", { name: "Decline", exact: true }));
    await timeAsks.getByRole("combobox").selectOption({ label: "Not today" });
    await pressEnter(timeAsks.getByRole("button", { name: "Decline request", exact: true }));
    await expect.poll(() => sibling.listTimeAsks(otherChild.id)).toMatchObject([
      { id: otherAsk.id, status: "denied", denial_reason: "Not today" },
    ]);
    await expect(timeAsks.getByText("No time requests waiting.")).toBeVisible();

    await pressEnter(timeAsks.getByRole("button", { name: "Send bonus chore nudge", exact: true }));
    await timeAsks.getByRole("combobox", { name: /^Kid/ }).selectOption(otherChild.id);
    await timeAsks.getByRole("combobox", { name: /^Chore/ }).selectOption(source.id);
    await bonus.fill("10");
    await pressEnter(timeAsks.getByRole("button", { name: "Send nudge", exact: true }));
    await expect.poll(() => sibling.listTimeAsks(otherChild.id)).toMatchObject([
      { origin: "nudge", status: "offered", bonus_minutes: 10 },
    ]);
  } finally {
    const filter = admin.filter("household = {:id}", { id: household.id });
    for (const row of await admin.collection("time_asks").getFullList({ filter })) {
      await admin.collection("time_asks").delete(row.id);
    }
    const chores = await admin.collection("chores").getFullList({ filter });
    await cleanupChores(chores.map((row) => row.id));
    await cleanupUsers(userIds);
    await admin.collection("households").delete(household.id);
  }
});
