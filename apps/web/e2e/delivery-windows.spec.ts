import { expect, test, type Page } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";

const url = process.env.PB_URL || "http://127.0.0.1:3111";
const blank = { grant_weekday_window: "", grant_weekend_window: "", grant_day_windows: "" };

async function openOverrides(page: Page, kidId: string) {
  await page.getByRole("tab", { name: /Kids/ }).click();
  const card = page.getByTestId(`kid-card-${kidId}`);
  await card.getByRole("button", { name: /Edit avatar & settings/ }).click();
  await card.getByText("Time delivery overrides").click();
  return card;
}

test("two delivery windows survive save and reload, and an old screen leaves other hours alone", async ({ page }) => {
  const parent = new PaydirtClient(url), child = new PaydirtClient(url);
  await parent.login("parent1@test.local", "password123");
  await child.login("child1@test.local", "password123");
  const household = await parent.getHousehold(parent.currentUser!.household);
  const kid = await parent.pb.collection("users").getOne(child.currentUser!.id);
  try {
    await parent.pb.collection("households").update(household.id, blank);
    await parent.pb.collection("users").update(kid.id, blank);
    await page.goto("/");
    await page.getByPlaceholder("Email").fill("parent1@test.local");
    await page.getByPlaceholder("Password").fill("password123");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();

    let card = await openOverrides(page, kid.id);
    await expect(card.getByRole("listitem").filter({ hasText: "Monday" })).toHaveText("Monday: All day · household");
    await expect(card.getByLabel("Weekdays mode")).toHaveCount(0);
    await card.getByRole("button", { name: "Edit delivery windows" }).click();

    // Later window first, to prove the save puts them in time order.
    await card.getByLabel("Weekdays mode").selectOption("hours");
    await card.getByRole("button", { name: "+ Add window" }).click();
    await card.getByLabel("Weekdays 2 start").fill("05:30");
    await card.getByLabel("Weekdays 2 end").fill("08:50");

    // Another screen changes the weekend while this editor is still open.
    await parent.pb.collection("users").update(kid.id, { grant_weekend_window: "09:00-18:00" });
    await card.getByRole("button", { name: "Save delivery windows" }).click();
    await expect(card.getByText("Delivery windows saved.")).toBeVisible();
    const saved = await parent.pb.collection("users").getOne(kid.id);
    expect(saved.grant_weekday_window).toBe("05:30-08:50,15:00-20:00");
    expect(saved.grant_weekend_window).toBe("09:00-18:00");

    await page.reload();
    card = await openOverrides(page, kid.id);
    await expect(card.getByRole("listitem").filter({ hasText: "Monday" }))
      .toHaveText("Monday: 5:30 AM – 8:50 AM, 3:00 PM – 8:00 PM · own weekday hours");
    await card.getByRole("button", { name: "Edit delivery windows" }).click();
    await expect(card.getByLabel("Weekdays 1 start")).toHaveValue("05:30");
    await expect(card.getByLabel("Weekdays 2 start")).toHaveValue("15:00");

    // A single-day change locks the basics until it is removed.
    await card.getByText("Advanced: set single days").click();
    await card.locator("summary").filter({ hasText: "Monday" }).click();
    await card.getByLabel("Monday delivery mode").selectOption("none");
    await expect(card.getByLabel("Weekdays mode")).toHaveCount(0);
    await card.getByRole("button", { name: "Remove single-day changes" }).click();
    await expect(card.getByLabel("Weekdays 2 start")).toHaveValue("15:00");
  } finally {
    await parent.pb.collection("households").update(household.id, {
      grant_weekday_window: household.grant_weekday_window,
      grant_weekend_window: household.grant_weekend_window,
      grant_day_windows: household.grant_day_windows,
    });
    await parent.pb.collection("users").update(kid.id, {
      grant_weekday_window: kid.grant_weekday_window,
      grant_weekend_window: kid.grant_weekend_window,
      grant_day_windows: kid.grant_day_windows,
    });
  }
});
