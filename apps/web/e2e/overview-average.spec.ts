import { test, expect, type Page } from "@playwright/test";
import { DEFAULT_TIME_ZONE, PaydirtClient, setHouseholdTimeZone } from "@paydirt/shared";

// Overview "real four-week average". The API ignores a backdated `created`, so the
// kids' created dates and the four-week ledger rows are supplied with page.route.
// The browser clock is fixed at Wed 2026-11-04 (household timezone), which makes the
// window [2026-10-05, 2026-11-02).

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PW = "password123";
const OLD = "2026-01-05 18:00:00.000Z";
const CURRENCY = "Nuggets";

const parent = new PaydirtClient(PB_URL);
let household = "";
let kid1 = "";
let kid2 = "";
let originalCurrency = "";

test.beforeAll(async () => {
  await parent.login("parent1@test.local", PW);
  household = parent.currentUser!.household;
  const kids = await parent.listChildren(household);
  kid1 = kids.find((k) => k.display_name === "Kid 1")!.id;
  kid2 = kids.find((k) => k.display_name === "Kid 2")!.id;
  originalCurrency = (await parent.getHousehold(household)).currency_name ?? "";
  await parent.updateHousehold(household, { currency_name: CURRENCY });
});
test.afterAll(async () => {
  await parent.updateHousehold(household, { currency_name: originalCurrency });
});

type Row = { user: string; day: string; amount: number; type?: string };
type Reply = Row[] | "fail" | Promise<Row[]>;

interface Options {
  average: () => Reply;
  period?: "fail";
  created?: Record<string, string>;
}

/** Rewrites kid `created` dates and answers the four-week ledger request. */
async function fake(page: Page, opts: Options) {
  const calls = { average: 0 };
  await page.clock.setFixedTime(new Date("2026-11-04T20:00:00Z"));
  await page.route("**/api/collections/users/records**", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const body = await response.json();
    for (const user of body.items ?? [body]) {
      if (user.role === "child") user.created = opts.created?.[user.id] ?? OLD;
    }
    await route.fulfill({ response, json: body });
  });
  await page.route("**/api/collections/currency_transactions/records**", async (route) => {
    const filter = new URL(route.request().url()).searchParams.get("filter") ?? "";
    if (!filter.includes("created >=")) return route.continue();
    if (!(filter.includes("2026-10-05") && filter.includes("2026-11-02"))) {
      return opts.period === "fail" ? route.fulfill({ status: 500, json: { message: "period down" } }) : route.continue();
    }
    calls.average++;
    const reply = await opts.average();
    if (reply === "fail") return route.fulfill({ status: 500, json: { message: "average down" } });
    const items = reply
      .filter((r) => filter.includes(r.user))
      .map((r, i) => ({ id: `fake${i}${r.user}`, user: r.user, amount: r.amount, type: r.type ?? "earn", created: `${r.day} 20:00:00.000Z` }));
    await route.fulfill({ json: { page: 1, perPage: 1000, totalItems: items.length, totalPages: 1, items } });
  });
  return calls;
}

async function openOverview(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Email").fill("parent1@test.local");
  await page.getByPlaceholder("Password").fill(PW);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("tab", { name: /Approvals/ })).toBeVisible();
  await page.getByRole("button", { name: "Overview" }).click();
  await expect(page.getByRole("dialog", { name: "Overview" })).toBeVisible();
}

const dialog = (page: Page) => page.getByRole("dialog", { name: "Overview" });
const table = (page: Page) => dialog(page).getByRole("heading", { name: "Weekly potential per kid" }).locator("xpath=following::table[1]");
const kidRow = (page: Page, name: string) => table(page).locator("tbody tr").filter({ hasText: name });
const avg = (page: Page, name: string) => kidRow(page, name).locator('td[data-label*="Avg"]');
const pot = (page: Page, name: string) => kidRow(page, name).locator('td[data-label*="Potential"]');

const fourWeeks = (): Row[] => [
  { user: kid1, day: "2026-10-07", amount: 40 },
  { user: kid1, day: "2026-10-21", amount: 20 },
  { user: kid1, day: "2026-10-28", amount: 20 },
  { user: kid1, day: "2026-10-14", amount: 99, type: "kudos" },
  { user: kid1, day: "2026-10-14", amount: 99, type: "manual_adjustment" },
  { user: kid1, day: "2026-10-14", amount: -99, type: "spend" },
];

test("average and potential sit side by side, each labelled, with an explanation", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await fake(page, { average: fourWeeks });
  await openOverview(page);
  await expect(avg(page, "Kid 1")).toHaveText("20");
  await expect(avg(page, "Kid 2")).toHaveText("0");
  await expect(pot(page, "Kid 1")).toHaveText(/^\d+$/);
  for (const label of ["Avg", "Potential"]) {
    await expect(table(page).locator("th").filter({ hasText: label })).toContainText(CURRENCY);
    await expect(kidRow(page, "Kid 1").locator(`td[data-label*="${label}"]`)).toHaveAttribute("data-label", new RegExp(CURRENCY));
  }
  const a = (await avg(page, "Kid 1").boundingBox())!;
  const p = (await pot(page, "Kid 1").boundingBox())!;
  expect(Math.abs(a.y - p.y)).toBeLessThan(2);
  expect(Math.min(Math.abs(a.x + a.width - p.x), Math.abs(p.x + p.width - a.x))).toBeLessThan(2);
  await expect(dialog(page)).toContainText(/last (four|4) full weeks/i);
  await expect(dialog(page)).toContainText(/one-off chores? and streak bonus/i);
  await expect(dialog(page)).toContainText(/exceed/i);
  await expect(dialog(page)).toContainText("Potential is a ceiling: limits are advisory, one-offs are not counted");
});

test("a kid without a full week shows a dash; a newer kid uses their own weeks", async ({ page }) => {
  await fake(page, {
    created: { [kid1]: "2026-10-28 20:00:00.000Z", [kid2]: "2026-10-14 20:00:00.000Z" },
    average: () => [
      { user: kid1, day: "2026-10-29", amount: 50 },
      { user: kid2, day: "2026-10-15", amount: 50 },
      { user: kid2, day: "2026-10-20", amount: 20 },
      { user: kid2, day: "2026-10-27", amount: 20 },
    ],
  });
  await openOverview(page);
  await expect(avg(page, "Kid 2")).toHaveText("20");
  await expect(avg(page, "Kid 1")).toHaveText("–");
});

test("switching and paging periods neither changes nor refetches the average", async ({ page }) => {
  const calls = await fake(page, { average: fourWeeks });
  await openOverview(page);
  await expect(avg(page, "Kid 1")).toHaveText("20");
  await page.waitForLoadState("networkidle");
  const before = calls.average;
  expect(before).toBeGreaterThan(0);
  for (const kind of ["Week", "Year", "Month"]) {
    await dialog(page).getByRole("button", { name: kind, exact: true }).click();
    await dialog(page).getByRole("button", { name: "Previous period" }).click();
    await dialog(page).getByRole("button", { name: "Previous period" }).click();
    await dialog(page).getByRole("button", { name: "Next period" }).click();
    await expect(avg(page, "Kid 1")).toHaveText("20");
  }
  await page.waitForLoadState("networkidle");
  expect(calls.average).toBe(before);
});

test("shows '…' while first loading and keeps the figure during a background refresh", async ({ page }) => {
  let release!: (rows: Row[]) => void;
  let pending = new Promise<Row[]>((resolve) => { release = resolve; });
  const calls = await fake(page, { average: () => pending });
  await openOverview(page);
  await expect(avg(page, "Kid 1")).toHaveText("…");
  release(fourWeeks());
  await expect(avg(page, "Kid 1")).toHaveText("20");
  await page.waitForLoadState("networkidle");

  const before = calls.average;
  pending = new Promise<Row[]>((resolve) => { release = resolve; });
  // A balance change reaches the dashboard over realtime and reloads it.
  await parent.adjustBalance(kid1, 1, "e2e overview refresh");
  try {
    await expect.poll(() => calls.average).toBeGreaterThan(before);
    await expect(avg(page, "Kid 1")).toHaveText("20");
    release([{ user: kid1, day: "2026-10-07", amount: 120 }]);
    await expect(avg(page, "Kid 1")).toHaveText("30");
  } finally {
    await parent.adjustBalance(kid1, -1, "e2e overview refresh undo");
  }
});

test("a failed four-week request shows an error and no figure, and stays after a period change", async ({ page }) => {
  await fake(page, { average: () => "fail" });
  await openOverview(page);
  const check = async () => {
    await expect(dialog(page).locator(".error")).toBeVisible();
    await expect(avg(page, "Kid 1")).not.toHaveText(/[\d–…]/);
    await expect(dialog(page).getByTestId("cost-strip")).toBeVisible();
  };
  await check();
  await dialog(page).getByRole("button", { name: "Week", exact: true }).click();
  await page.waitForLoadState("networkidle");
  await check();
});

test("a failed period request still shows the average", async ({ page }) => {
  await fake(page, { average: fourWeeks, period: "fail" });
  await openOverview(page);
  await expect(dialog(page).locator(".error")).toBeVisible();
  await expect(avg(page, "Kid 1")).toHaveText("20");
});

for (const width of [390, 720, 1280]) {
  test(`the section fits the dialog without sideways scrolling at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await fake(page, {
      average: () => [
        { user: kid1, day: "2026-10-07", amount: 4_000_000 },
        { user: kid2, day: "2026-10-07", amount: 4_000_000 },
      ],
    });
    await openOverview(page);
    await expect(avg(page, "Kid 1")).toHaveText("1000000");
    await expect(dialog(page).getByTestId("cost-strip")).toBeVisible();
    const fits = await dialog(page).evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(fits).toBeLessThanOrEqual(0);
    const box = (await dialog(page).boundingBox())!;
    const cells = await table(page).locator("tbody td").evaluateAll((tds) => tds.map((td) => ({
      label: td.getAttribute("data-label") ?? "",
      before: getComputedStyle(td, "::before").content,
      left: td.getBoundingClientRect().left,
      right: td.getBoundingClientRect().right,
    })));
    for (const cell of cells) {
      expect(cell.left).toBeGreaterThanOrEqual(box.x);
      expect(cell.right).toBeLessThanOrEqual(box.x + box.width);
      expect(cell.label).not.toBe("");
      // Narrow layout hides the header row, so each value must carry its label.
      if (width <= 700) expect(cell.before).toContain(cell.label);
    }
    if (width > 700) await expect(table(page).locator("thead")).toBeVisible();
  });
}

// The four-week query must return the rows on the window's first day. No fake here:
// this runs against the real backend, with UTC as the household day so the
// boundary is the same at any time of the test run.
test("a ledger range includes rows created on its first day", async () => {
  await parent.adjustBalance(kid2, 1, "e2e range start");
  await parent.adjustBalance(kid2, -1, "e2e range start undo");
  const newest = (await parent.listTransactions(kid2))[0]!;
  const day = newest.created.slice(0, 10);
  const next = new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  setHouseholdTimeZone("UTC");
  try {
    const found = await parent.listTransactionsInRange([kid2], day, next);
    expect(found.map((t) => t.id)).toContain(newest.id);
  } finally {
    setHouseholdTimeZone(DEFAULT_TIME_ZONE);
  }
});
