import { test, expect, type Page } from "@playwright/test";

// Chores-tab name filter against a running, seeded PocketBase.

const PW = "password123";

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Email").fill("parent1@test.local");
  await page.getByPlaceholder("Password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tab", { name: /Approvals/ })).toBeVisible();
}

test("the chore list filter narrows by name", async ({ page }) => {
  await signIn(page);
  await page.getByRole("tab", { name: /Chores/ }).click();

  const filter = page.getByPlaceholder("Filter chores");
  await expect(filter).toBeVisible();

  // Seed ships "Take out trash" and "Do the dishes".
  const row = (name: string) => page.locator(".chore-row").filter({ hasText: name });
  await expect(row("Take out trash")).toBeVisible();
  await expect(row("Do the dishes")).toBeVisible();

  await filter.fill("trash");
  await expect(row("Take out trash")).toBeVisible();
  await expect(row("Do the dishes")).toBeHidden();

  await filter.fill("zzz-no-such-chore");
  await expect(page.getByText(/No chores match/)).toBeVisible();
  await expect(row("Take out trash")).toBeHidden();

  // Clearing the filter restores the full list.
  await filter.fill("");
  await expect(row("Do the dishes")).toBeVisible();
  await expect(page.getByText(/No chores match/)).toHaveCount(0);
});
