import { test, expect, type Page } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";
import { cleanupChores } from "../../../packages/shared/src/integration.cleanup";

// Parent dashboard golden path against a running, seeded PocketBase.
// The PaydirtClient plays the kid's part (completing the chore) and cleans up.

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PW = "password123";
const REWARD = 7;

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Email").fill("parent1@test.local");
  await page.getByPlaceholder("Password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  // The dashboard is tabbed (Approvals / Kids / Chores); land on Approvals.
  await expect(page.getByRole("tab", { name: /Approvals/ })).toBeVisible();
}

const goTab = (page: Page, name: RegExp) =>
  page.getByRole("tab", { name }).click();

test("approve screen time, see the manual fallback, and confirm the grant", async ({ page }) => {
  const parent = new PaydirtClient(PB_URL);
  const kid = new PaydirtClient(PB_URL);
  await parent.login("parent1@test.local", PW);
  await kid.login("child2@test.local", PW);
  const childId = kid.currentUser!.id;
  await parent.adjustBalance(childId, 100, "Screen-time E2E funds");
  const request = await kid.pb.collection("spend_requests").create({
    child: childId, amount: 15, description: `Screen-time E2E ${Date.now()}`, screen_minutes: 15,
  });
  try {
    await signIn(page);
    const row = page.locator(".card.row").filter({ hasText: request.description });
    await row.getByRole("button", { name: "Approve", exact: true }).click();
    await expect(row).toContainText(/needs manual review/i);
    await expect(row).toContainText("Family Link target is missing");
    // The server result remains visible after a reload.
    await page.reload();
    await expect(row).toContainText(/needs manual review/i);
    page.once("dialog", (dialog) => void dialog.accept());
    await row.getByRole("button", { name: "Mark granted manually" }).click();
    await page.getByRole("region", { name: "Past screen-time grants" }).locator("summary").click();
    await expect(page.getByRole("region", { name: "Past screen-time grants" }).locator(".card").filter({ hasText: request.description })).toContainText("Granted manually");
    await expect(row).toHaveCount(0);
    expect((await parent.pb.collection("spend_requests").getOne(request.id)).grant_status).toBe("manual_done");
  } finally {
    // Keep the append-only ledger and cached balance consistent after cleanup.
    const saved = await parent.pb.collection("spend_requests").getOne(request.id);
    await parent.adjustBalance(childId, -100 + (saved.status === "approved" ? saved.amount : 0), "Screen-time E2E cleanup");
    const admin = new PaydirtClient(PB_URL).pb;
    await admin.collection("_superusers").authWithPassword(
      process.env.PB_ADMIN_EMAIL ?? "admin@paydirt.local",
      process.env.PB_ADMIN_PASSWORD ?? PW,
    );
    for (const tx of await admin.collection("currency_transactions").getFullList({
      filter: admin.filter("related_spend_request = {:id}", { id: request.id }),
    })) {
      await admin.collection("currency_transactions").update(tx.id, { related_spend_request: null });
    }
    await admin.collection("spend_requests").delete(request.id);
  }
});

test("create → assign → kid completes → approve → undo", async ({ page }) => {
  const choreName = `E2E chore ${Date.now()}`;
  const api = new PaydirtClient(PB_URL);
  await api.login("parent1@test.local", PW);
  const kids = await api.listChildren(api.currentUser!.household);
  const kid1 = kids.find((k) => k.display_name === "Kid 1");
  expect(kid1).toBeDefined();

  page.on("dialog", (d) => void d.accept());
  await signIn(page);

  // Balance is "<number> <currencyName>" — parse the leading integer so a
  // renamed currency doesn't break the test. Kid cards live in the Kids tab.
  const kidBalance = page
    .locator(".card")
    .filter({ hasText: "Kid 1" })
    .locator(".kid-balance");
  const readBalance = async () => parseInt((await kidBalance.innerText()).trim(), 10);
  await goTab(page, /Kids/);
  const startBalance = await readBalance();
  // Approval can cross a badge tier; its Grit bonus is separate from the chore reward.
  const badgeGrit = async () => (await api.listEarnedBadges(kid1!.id)).reduce((sum, row) => sum + (row.reward || 0), 0);
  const badgesBefore = await badgeGrit();
  const badgeDelta = async () => (await badgeGrit()) - badgesBefore;

  // Create the chore (Chores tab). The create form is a `.card-filled` block.
  await goTab(page, /Chores/);
  await page.getByRole("button", { name: "Add a chore" }).click();
  await page.getByPlaceholder("New chore name").fill(choreName);
  const createCard = page
    .locator(".card-filled")
    .filter({ has: page.getByPlaceholder("New chore name") });
  await createCard.getByPlaceholder("Reward").fill(String(REWARD));
  await page.getByRole("button", { name: "Add chore" }).click();

  // Assign it to Kid 1
  const choreRow = page
    .locator(".card.row")
    .filter({ hasText: choreName })
    .filter({ has: page.getByRole("button", { name: "Assign" }) });
  await expect(choreRow).toBeVisible();
  await choreRow.getByRole("checkbox", { name: /Kid 1/ }).check();
  await choreRow.getByRole("button", { name: "Assign" }).click();

  // Kid completes it (via API — the kid app is mobile)
  let assignmentId = "";
  let choreId = "";
  await expect
    .poll(async () => {
      const list = await api.listAssignmentsForChild(kid1!.id);
      const match = list.find(
        (a) => (a as { expand?: { chore?: { name?: string } } }).expand?.chore?.name === choreName,
      );
      assignmentId = match?.id ?? "";
      choreId = match?.chore ?? "";
      return assignmentId;
    })
    .not.toBe("");
  await api.markComplete(assignmentId);

  // The dashboard retains its selected tab across reloads.
  await page.reload();
  await goTab(page, /Approvals/);
  const approvalRow = page
    .locator(".card.row")
    .filter({ hasText: choreName })
    .filter({ has: page.getByRole("button", { name: "Approve", exact: true }) });
  await expect(approvalRow).toBeVisible();
  await approvalRow.getByRole("button", { name: "Approve", exact: true }).click();
  await goTab(page, /Kids/);
  await expect.poll(async () => (await readBalance()) - (await badgeDelta())).toBe(startBalance + REWARD);

  // Undo from "Recently approved" (Approvals tab) — balance must come back
  await goTab(page, /Approvals/);
  const undoRow = page
    .locator(".card.row")
    .filter({ hasText: choreName })
    .filter({ has: page.getByRole("button", { name: "Undo approval", exact: true }) });
  await expect(undoRow).toBeVisible();
  await undoRow.getByRole("button", { name: "Undo approval", exact: true }).click();
  await goTab(page, /Kids/);
  await expect.poll(async () => (await readBalance()) - (await badgeDelta())).toBe(startBalance);

  // Cleanup: close out the assignment and retire the chore
  await api.rejectAssignment(assignmentId, "e2e cleanup");
  await api.deactivateChore(choreId);
});

test("a chore that pays time banks minutes on approval and can't be undone", async ({ page }) => {
  const choreName = `E2E time chore ${Date.now()}`;
  const api = new PaydirtClient(PB_URL);
  await api.login("parent1@test.local", PW);
  const kids = await api.listChildren(api.currentUser!.household);
  const kid1 = kids.find((k) => k.display_name === "Kid 1");
  expect(kid1).toBeDefined();

  page.on("dialog", (d) => void d.accept());
  await signIn(page);

  // Create a chore that pays 10 minutes instead of bucks.
  await goTab(page, /Chores/);
  await page.getByRole("button", { name: "Add a chore" }).click();
  await page.getByPlaceholder("New chore name").fill(choreName);
  const createCard = page
    .locator(".card-filled")
    .filter({ has: page.getByPlaceholder("New chore name") });
  await createCard.getByLabel("Pay mode").selectOption("time");
  await expect(createCard.getByLabel("Reward")).toHaveCount(0);
  await createCard.getByLabel("Bonus minutes").fill("10");
  await page.getByRole("button", { name: "Add chore" }).click();

  const choreRow = page
    .locator(".card.row")
    .filter({ hasText: choreName })
    .filter({ has: page.getByRole("button", { name: "Assign" }) });
  await expect(choreRow).toBeVisible();
  await expect(choreRow).toContainText("10 min");
  await choreRow.getByRole("checkbox", { name: /Kid 1/ }).check();
  await choreRow.getByRole("button", { name: "Assign" }).click();

  let assignmentId = "";
  let choreId = "";
  await expect
    .poll(async () => {
      const list = await api.listAssignmentsForChild(kid1!.id);
      const match = list.find(
        (a) => (a as { expand?: { chore?: { name?: string } } }).expand?.chore?.name === choreName,
      );
      assignmentId = match?.id ?? "";
      choreId = match?.chore ?? "";
      return assignmentId;
    })
    .not.toBe("");
  await api.markComplete(assignmentId);

  await page.reload();
  await goTab(page, /Approvals/);
  const approvalRow = page
    .locator(".card.row")
    .filter({ hasText: choreName })
    .filter({ has: page.getByRole("button", { name: "Approve", exact: true }) });
  await expect(approvalRow).toBeVisible();
  await expect(approvalRow).toContainText("10 min");
  // Time approvals are irreversible: dismissing the confirm must not approve.
  let confirmText = "";
  page.removeAllListeners("dialog");
  page.once("dialog", (d) => { confirmText = d.message(); void d.dismiss(); });
  await approvalRow.getByRole("button", { name: "Approve", exact: true }).click();
  expect(confirmText).toContain("can't be undone");
  expect(confirmText).toContain("10 min");
  await expect(approvalRow).toBeVisible();
  page.on("dialog", (d) => void d.accept());
  await approvalRow.getByRole("button", { name: "Approve", exact: true }).click();

  // Bank is the default: no delivery job is created, and approval has no Undo.
  const approvedRow = page
    .locator(".card.row")
    .filter({ hasText: choreName })
    .filter({ has: page.getByRole("button", { name: `Archive ${choreName}`, exact: true }) });
  await expect(approvedRow).toBeVisible();
  await expect(approvedRow.getByRole("button", { name: "Undo approval", exact: true })).toHaveCount(0);

  const bank = await api.getTimeBank(kid1!.id);
  expect(bank.ledger.find((r) => r.assignment === assignmentId)).toMatchObject({ kind: "earn", minutes: 10 });
  expect((await api.listBonusGrants(api.currentUser!.household)).some((g) => g.assignment === assignmentId)).toBe(false);
  await goTab(page, /Kids/);
  await expect(page.getByTestId(`kid-card-${kid1!.id}`).getByRole("region", { name: "Saved earned time" })).toBeVisible();
  await api.deactivateChore(choreId);
});

test("assigning past a chore's repeat limit asks first, and can be overridden", async ({ page }) => {
  const choreName = `E2E limit ${Date.now()}`;
  const api = new PaydirtClient(PB_URL);
  await api.login("parent1@test.local", PW);
  const kids = await api.listChildren(api.currentUser!.household);
  const kid1 = kids.find((k) => k.display_name === "Kid 1")!;
  const chore = await api.createChore({
    household: api.currentUser!.household,
    name: choreName,
    reward: 1,
    type: "recurring",
    cadence: "daily",
    max_per_period: 1,
    created_by: api.currentUser!.id,
    active: true,
  });
  const first = await api.assignChore(chore.id, kid1.id); // limit now reached
  // Approve it: the box stays ticked (standing assignment) but is free again —
  // click selects Kid 1 for an override assign; approved still counts toward the limit.
  await api.pb.collection("assignments").update(first.id, { status: "approved" });
  const count = async () =>
    (await api.pb.collection("assignments").getList(1, 1, { filter: api.pb.filter("chore = {:c}", { c: chore.id }) })).totalItems;
  try {
    await signIn(page);
    await goTab(page, /Chores/);
    const row = page
      .locator(".card.row")
      .filter({ hasText: choreName })
      .filter({ has: page.getByRole("button", { name: "Assign" }) });
    // Standing keeps the box checked after approval; click adds Kid 1 to the pick list.
    await expect(row.getByRole("checkbox", { name: /Kid 1/ })).toBeChecked();
    await expect(row.locator("label").filter({ hasText: "Kid 1" })).toContainText("done · at limit (1 per day)");
    await row.getByRole("checkbox", { name: /Kid 1/ }).click();
    await expect(row.locator("label").filter({ hasText: "Kid 1" })).toContainText("adding another");

    // Cancel: warned, nothing created.
    let message = "";
    page.once("dialog", (d) => { message = d.message(); void d.dismiss(); });
    await row.getByRole("button", { name: "Assign (1)" }).click();
    await expect.poll(() => message).toContain("Assign anyway?");
    expect(message).toContain("1 per day");
    expect(message).toContain("Kid 1 (1 already)");
    expect(await count()).toBe(1);

    // Confirm: the parent override goes through.
    page.once("dialog", (d) => void d.accept());
    await row.getByRole("button", { name: "Assign (1)" }).click();
    await expect.poll(count).toBe(2);
  } finally {
    for (const a of await api.pb.collection("assignments").getFullList({ filter: api.pb.filter("chore = {:c}", { c: chore.id }) })) {
      await api.rejectAssignment(a.id, "e2e cleanup");
    }
    await api.deactivateChore(chore.id);
    void first;
  }
});

test("a finished recurring chore keeps its kid ticked, a finished one-off does not", async ({ page }) => {
  const api = new PaydirtClient(PB_URL);
  await api.login("parent1@test.local", PW);
  const household = api.currentUser!.household;
  const kid1 = (await api.listChildren(household)).find((k) => k.display_name === "Kid 1")!;
  const stamp = Date.now();
  const chores = [
    await api.createChore({ household, name: `E2E standing ${stamp}`, reward: 1, type: "recurring", cadence: "daily", created_by: api.currentUser!.id, active: true }),
    await api.createChore({ household, name: `E2E one-off ${stamp}`, reward: 1, type: "oneoff", created_by: api.currentUser!.id, active: true }),
  ];
  try {
    for (const chore of chores) {
      const assignment = await api.assignChore(chore.id, kid1.id);
      await api.pb.collection("assignments").update(assignment.id, { status: "approved" });
    }
    await signIn(page);
    await goTab(page, /Chores/);
    const kidLabel = (name: string) =>
      page.locator(".card.row").filter({ hasText: name }).locator("label").filter({ hasText: "Kid 1" });
    const standing = kidLabel(chores[0]!.name);
    const oneoff = kidLabel(chores[1]!.name);

    await expect(standing.getByRole("checkbox")).toBeChecked();
    await expect(standing).toContainText("✓ assigned");
    await expect(oneoff.getByRole("checkbox")).not.toBeChecked();
    await expect(oneoff).not.toContainText("assigned");

    // The box stays ticked, so the words have to say what a click did.
    await standing.getByRole("checkbox").click();
    await expect(standing.getByRole("checkbox")).toBeChecked();
    await expect(standing).toContainText("adding another");
    await standing.getByRole("checkbox").click();
    await expect(standing).toContainText("✓ assigned");
  } finally {
    await cleanupChores(chores.map((chore) => chore.id));
  }
});

test("a parent takes one kid off a recurring chore and can put them back", async ({ page }) => {
  const api = new PaydirtClient(PB_URL);
  await api.login("parent1@test.local", PW);
  const household = api.currentUser!.household;
  const kids = await api.listChildren(household);
  const chore = await api.createChore({ household, name: `E2E take off ${Date.now()}`, reward: 1, type: "recurring", cadence: "daily", created_by: api.currentUser!.id, active: true });
  try {
    for (const name of ["Kid 1", "Kid 2"]) await api.assignChore(chore.id, kids.find((k) => k.display_name === name)!.id);
    await signIn(page);
    await goTab(page, /Chores/);
    const row = page.locator(".card.row").filter({ hasText: chore.name });
    const box = (name: string) => row.getByRole("checkbox", { name: new RegExp(name) });
    const takeOff = row.getByRole("button", { name: `Take Kid 1 off ${chore.name}` });
    await expect(box("Kid 1")).toBeDisabled();

    page.once("dialog", (d) => void d.dismiss());
    await takeOff.click();
    await expect(box("Kid 1")).toBeChecked();

    page.once("dialog", (d) => void d.accept());
    await takeOff.click();
    await expect(row.getByRole("status")).toHaveText("Kid 1 is off this chore");
    await expect(box("Kid 1")).not.toBeChecked();
    await expect(box("Kid 1")).toBeEnabled();
    await expect(takeOff).toHaveCount(0);
    await expect(box("Kid 2")).toBeChecked();

    await box("Kid 1").click();
    await row.getByRole("button", { name: "Assign (1)" }).click();
    await expect(takeOff).toBeVisible();
    await expect(box("Kid 1")).toBeChecked();
  } finally {
    await cleanupChores([chore.id]);
  }
});

test("broadcast a message to all kids", async ({ page }) => {
  await signIn(page);
  await goTab(page, /Kids/);
  await page
    .getByPlaceholder("Message all kids (e.g. Dinner in 10 minutes!)")
    .fill("E2E broadcast test");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Sent to all kids 📣")).toBeVisible();

  // Archive this sender copy without deleting unrelated alerts.
  await goTab(page, /Alerts/);
  const row = page.locator(".card.row").filter({ hasText: "E2E broadcast test" }).first();
  const archive = row.getByRole("button", { name: /^Archive / });
  const label = await archive.getAttribute("aria-label");
  await archive.click();
  await expect(page.getByRole("status")).toContainText("Archived.");
  await page.getByRole("status").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("button", { name: label!, exact: true }).first()).toBeVisible();
});
