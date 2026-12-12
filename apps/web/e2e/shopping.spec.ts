import { expect, test } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";

const url = process.env.PB_URL || "http://127.0.0.1:3111";

test("parents manage one shared shopping row and kids see the purchase in their history", async ({ page }) => {
  const first = new PaydirtClient(url);
  const sibling = new PaydirtClient(url);
  await first.login("child1@test.local", "password123");
  await sibling.login("child2@test.local", "password123");
  const name = `Shopping milk ${Date.now()}`;
  const { id } = await first.requestShoppingItem(name);
  await sibling.requestShoppingItem(name.toUpperCase());

  await page.goto("/");
  await page.getByPlaceholder("Email").fill("parent1@test.local");
  await page.getByPlaceholder("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("tab", { name: "Shopping", exact: true }).click();
  const card = page.getByRole("article").filter({ has: page.getByText(name, { exact: true }) });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("Kid 1");
  await expect(card).toContainText("Kid 2");
  const liveItem = `${name} live add`;
  await sibling.requestShoppingItem(liveItem);
  await expect(page.getByRole("article").filter({ hasText: liveItem })).toBeVisible();
  await card.getByRole("button", { name: "Bought" }).click();
  await expect(card).toHaveCount(0);
  await page.getByText("Shopping history", { exact: true }).click();
  await expect(page.getByText(`${name} · Bought`)).toBeVisible();
  expect((await first.listShoppingItems()).find((item) => item.id === id)?.status).toBe("bought");

  const parentItem = `${name} parent add`;
  await page.getByLabel("Item name").fill(parentItem);
  await page.getByRole("button", { name: "Add item" }).click();
  const added = page.getByRole("article").filter({ hasText: parentItem });
  await expect(added).toBeVisible();
  await added.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByText(`${parentItem} · Dismissed`)).toBeVisible();
});
