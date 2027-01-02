import { test, expect, type Page } from "@playwright/test";
import { PaydirtClient } from "@paydirt/shared";
import { adminPb } from "../../../packages/shared/src/integration.cleanup";

// Layout guard: form controls, their label text and buttons must never touch.
// Measures every visible control / label-text pair on each dashboard tab with all disclosures open.
const MIN_GAP = 6;

// Grants and the heatmap load after the page does; wait, or they go unmeasured.
// Six grants for one kid also bring up "Show more time deliveries" on the Kids tab.
const grantName = `Spacing check ${Date.now()}`;
const grantIds: string[] = [];
test.beforeAll(async () => {
  const parent = new PaydirtClient(process.env.PB_URL ?? "http://127.0.0.1:3111");
  await parent.login("parent1@test.local", "password123");
  const [kid] = await parent.listChildren(parent.currentUser!.household);
  for (let i = 0; i < 6; i++) {
    const grant = await parent.pb.collection("time_grants").create({
      child: kid!.id, minutes: 15, description: grantName, request_key: `spacing_${Date.now()}_${i}`,
    });
    grantIds.push(grant.id);
    await parent.confirmBonusGrant(grant.id);
  }
});
test.afterAll(async () => {
  const admin = await adminPb();
  for (const id of grantIds) await admin.collection("time_grants").delete(id);
});
const pastGrantsLoaded = (page: Page) =>
  expect(page.getByRole("region", { name: "Past screen-time grants" }).locator(".card").filter({ hasText: grantName }).first()).toBeAttached();
const deliveriesLoaded = (page: Page) =>
  expect(page.locator("button", { hasText: "Show more time deliveries" }).first()).toBeAttached();
const heatmapLoaded = (page: Page) =>
  expect(page.getByRole("region", { name: "Household chore activity" }).getByRole("button").first()).toBeAttached();

async function signIn(page: Page) {
  await page.goto("/");
  await page.getByPlaceholder("Email").fill("parent1@test.local");
  await page.getByPlaceholder("Password").fill("password123");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("tab", { name: /Approvals/ })).toBeVisible();
}

async function touching(page: Page, minGap: number) {
  return page.evaluate((min) => {
    type Item = { rect: DOMRect; el: Element; desc: string; control: boolean };
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && s.opacity !== "0";
    };
    const describe = (el: Element) => {
      const text = (el.textContent || (el as HTMLInputElement).placeholder || el.getAttribute("aria-label") || "").trim().slice(0, 30);
      return `${el.tagName.toLowerCase()}${el.className && typeof el.className === "string" ? "." + el.className.split(" ").join(".") : ""} "${text}"`;
    };
    // Sticky/fixed chrome (tab bar, toasts) floats over scrolled content by design.
    const floating = (el: Element) => {
      for (let n: Element | null = el; n; n = n.parentElement) {
        const pos = getComputedStyle(n).position;
        if ((pos === "sticky" || pos === "fixed") && !n.classList.contains("edit-header")) return true;
      }
      return false;
    };
    const items: Item[] = [];
    document.querySelectorAll("input:not([type=hidden]), select, textarea, button").forEach((el) => {
      if (!visible(el)) return;
      const r = el.getBoundingClientRect();
      // Native checkbox / radio inputs are small; their own label text is what must clear them.
      items.push({ rect: r, el, desc: describe(el), control: true });
    });
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!node.textContent?.trim() || !parent || !visible(parent)) continue;
      if (parent.closest("button, select, option, textarea, script, style, [aria-hidden=true], .balance-action-help")) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const r of Array.from(range.getClientRects())) {
        if (r.width > 0 && r.height > 0) items.push({ rect: r, el: parent, desc: `text "${node.textContent!.trim().slice(0, 30)}"`, control: false });
      }
    }
    // An open dialog hides the page behind it, so only its contents can collide.
    const dialog = document.querySelector("dialog[open], [role=dialog]");
    const all = dialog ? items.filter((item) => dialog.contains(item.el)) : items;
    const found = new Set<string>();
    for (let i = 0; i < all.length; i++) {
      if (!all[i]!.control) continue;
      for (let j = 0; j < all.length; j++) {
        if (j === i || (all[j]!.control && j < i)) continue;
        const a = all[i]!, b = all[j]!;
        if (a.el === b.el || a.el.contains(b.el) || b.el.contains(a.el)) continue;
        if (floating(a.el) !== floating(b.el)) continue;
        const vOverlap = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
        const hOverlap = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
        const hGap = Math.max(a.rect.left, b.rect.left) - Math.min(a.rect.right, b.rect.right);
        const vGap = Math.max(a.rect.top, b.rect.top) - Math.min(a.rect.bottom, b.rect.bottom);
        const sameLine = vOverlap > Math.min(a.rect.height, b.rect.height) * 0.4 && hOverlap <= 0 && hGap < min;
        const stacked = hOverlap > Math.min(a.rect.width, b.rect.width) * 0.4 && vOverlap <= 0 && vGap < min - 2;
        if (sameLine || stacked) found.add(`${sameLine ? `h ${hGap.toFixed(1)}px` : `v ${vGap.toFixed(1)}px`}: ${a.desc}  <->  ${b.desc}`);
      }
    }
    return [...found];
  }, minGap);
}

async function openEverything(page: Page) {
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
  for (const name of [/Add a chore/, /More/, /Advanced/]) {
    for (const button of await page.getByRole("button", { name }).all()) {
      if (await button.isVisible()) await button.click({ trial: false }).catch(() => {});
    }
  }
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
}

for (const viewport of [{ width: 1280, height: 900 }, { width: 390, height: 844 }]) {
for (const tab of [/Approvals/, /Kids/, /Chores/, /Ledger/, /Alerts/, /Shopping/]) {
  test(`controls, labels and buttons keep ${MIN_GAP}px apart on ${tab.source} at ${viewport.width}px`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await signIn(page);
    await page.getByRole("tab", { name: tab }).click();
    if (tab.source === "Approvals") await pastGrantsLoaded(page);
    if (tab.source === "Kids") await deliveriesLoaded(page);
    if (tab.source === "Chores") await heatmapLoaded(page);
    await openEverything(page);
    const problems = await touching(page, MIN_GAP);
    expect(problems, problems.join("\n")).toEqual([]);
    // Nothing may push the page wider than the screen, and every tab stays in view.
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(viewport.width);
    for (const button of await page.getByRole("tab").all()) await expect(button).toBeInViewport({ ratio: 1 });
  });
}
}

test("tab names and a two-digit badge fit inside their tabs on a 360px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await signIn(page);
  await page.locator(".tab-badge").evaluate((el) => { el.textContent = "12"; });
  const spilled = await page.getByRole("tab").evaluateAll((tabs) => tabs.flatMap((tab) => {
    const range = document.createRange();
    range.selectNodeContents(tab);
    const box = tab.getBoundingClientRect();
    const rects = Array.from(range.getClientRects());
    const left = Math.min(...rects.map((r) => r.left)) - box.left;
    const right = box.right - Math.max(...rects.map((r) => r.right));
    return left < 0 || right < 0 ? [`${tab.textContent}: left ${left.toFixed(1)}px, right ${right.toFixed(1)}px`] : [];
  }));
  expect(spilled).toEqual([]);
});

test(`household settings keep ${MIN_GAP}px between controls, labels and buttons`, async ({ page }) => {
  await signIn(page);
  await page.getByRole("button", { name: /Settings/ }).click();
  await pastGrantsLoaded(page);
  await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
  const problems = await touching(page, MIN_GAP);
  expect(problems, problems.join("\n")).toEqual([]);
});

test(`kid settings editors keep ${MIN_GAP}px between controls, labels and buttons`, async ({ page }) => {
  await signIn(page);
  await page.getByRole("tab", { name: /Kids/ }).click();
  await deliveriesLoaded(page);
  await page.getByRole("button", { name: /Edit avatar & settings/ }).first().click();
  // One editor is open at a time, so check each in turn.
  const names = await page.getByRole("button", { name: /^Edit / }).evaluateAll((els) =>
    els.map((el) => el.textContent?.trim() ?? "").filter((t) => /^Edit [a-z]/.test(t)));
  expect(names.length).toBeGreaterThan(0);
  for (const name of names) {
    await page.getByRole("button", { name, exact: true }).first().click();
    await page.evaluate(() => document.querySelectorAll("details").forEach((d) => { d.open = true; }));
    const problems = await touching(page, MIN_GAP);
    expect(problems, `${name}: ${problems.join("\n")}`).toEqual([]);
    await page.getByRole("button", { name: "Cancel", exact: true }).first().click();
  }
});

// ─── Phone header ───────────────────────────────────────────────────────────
// The header grows to hold its controls, and everything sticky stays below it.
const HEADER_MARGIN = 6;

const headerControls = (page: Page) => {
  const header = page.locator("header.app-bar");
  return {
    "logo link": header.getByRole("link", { name: "PayDirt home" }),
    "Grit chip": header.getByTestId("grit-chip"),
    palette: header.getByRole("button", { name: "Theme and colors" }),
    Overview: header.getByRole("button", { name: /Overview/ }),
    Settings: header.getByRole("button", { name: /Settings/ }),
    "Sign out": header.getByRole("button", { name: "Sign out" }),
  };
};

/** Every header control is shown, inside the header with room above and below, and not covered. */
async function expectHeaderFits(page: Page) {
  const controls = headerControls(page);
  for (const control of Object.values(controls)) await expect(control).toBeVisible();
  await expect(async () => {
    const header = (await page.locator("header.app-bar").boundingBox())!;
    const problems: string[] = [];
    for (const [name, control] of Object.entries(controls)) {
      const result = await control.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, hit: !!hit && el.contains(hit) };
      });
      const above = result.top - header.y;
      const below = header.y + header.height - result.bottom;
      if (above < HEADER_MARGIN - 0.5) problems.push(`${name}: ${above.toFixed(1)}px above`);
      if (below < HEADER_MARGIN - 0.5) problems.push(`${name}: ${below.toFixed(1)}px below`);
      if (result.left < header.x - 0.5 || result.right > header.x + header.width + 0.5) problems.push(`${name}: sticks out sideways`);
      if (!result.hit) problems.push(`${name}: something else is at its centre`);
    }
    expect(problems, problems.join("\n")).toEqual([]);
  }).toPass({ timeout: 5_000 });
}

/** Scrolls down 600px; the tab bar must stick just below the header with every tab usable. */
async function expectTabsBelowHeader(page: Page) {
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  expect(await page.evaluate(() => window.scrollY), "the tab needs 600px of scrollable content").toBeGreaterThanOrEqual(599);
  await expect(async () => {
    const header = (await page.locator("header.app-bar").boundingBox())!;
    const tabs = (await page.getByRole("tablist").boundingBox())!;
    const gap = tabs.y - (header.y + header.height);
    expect(gap, "tab bar top minus header bottom").toBeGreaterThanOrEqual(-0.5);
    // Following the header also means not being left far below it.
    expect(gap, "tab bar top minus header bottom").toBeLessThanOrEqual(24);
  }).toPass({ timeout: 5_000 });
  const all = await page.getByRole("tab").all();
  expect(all.length).toBe(6);
  for (const tab of all) {
    await expect(tab).toBeInViewport({ ratio: 1 });
    expect(await tab.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return !!hit && el.contains(hit);
    }), `${await tab.textContent()} is covered`).toBe(true);
    await tab.click({ trial: true });
  }
}

async function onKidsTab(page: Page, width: number, height = 844) {
  await page.setViewportSize({ width, height });
  await signIn(page);
  await page.getByRole("tab", { name: /Kids/ }).click();
  await deliveriesLoaded(page);
}

async function setPaused(paused: boolean) {
  const parent = new PaydirtClient(process.env.PB_URL ?? "http://127.0.0.1:3111");
  await parent.login("parent1@test.local", "password123");
  await parent.updateHousehold(parent.currentUser!.household, { paused });
}

for (const width of [360, 390, 540, 700]) {
  test(`header holds every control and the tabs stay below it at ${width}px`, async ({ page }) => {
    await onKidsTab(page, width);
    await expectHeaderFits(page);
    // Only 520px and below may drop the Grit number.
    if (width > 520) await expect(page.locator("header.app-bar .grit-num")).toBeVisible();
    await expectTabsBelowHeader(page);
    await expectHeaderFits(page);
  });
}

test("header holds every control and the tabs stay below it at 390px while paused", async ({ page }) => {
  await setPaused(true);
  try {
    await onKidsTab(page, 390);
    await expect(headerControls(page).Settings).toContainText("paused");
    await expectHeaderFits(page);
    await expectTabsBelowHeader(page);
  } finally {
    await setPaused(false);
  }
});

test("the tab bar follows the header after a resize, without a reload", async ({ page }) => {
  // A short window, so the desktop Kids tab has 600px to scroll.
  await onKidsTab(page, 1280, 600);
  await expectTabsBelowHeader(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectHeaderFits(page);
  await expectTabsBelowHeader(page);
  await page.setViewportSize({ width: 1280, height: 600 });
  await expect.poll(async () => (await page.getByRole("tablist").boundingBox())!.y).toBeCloseTo(72, 0);
});

test("the tab bar follows the header when the household becomes paused at 390px", async ({ page }) => {
  try {
    await onKidsTab(page, 390);
    await headerControls(page).Settings.click();
    await page.getByText("Household preferences", { exact: true }).click();
    await page.locator(".settings-row").filter({ hasText: "Vacation mode" }).getByRole("checkbox").check();
    await page.getByRole("button", { name: /^Save/ }).first().click();
    await expect(headerControls(page).Settings).toContainText("paused");
    await expectHeaderFits(page);
    await expectTabsBelowHeader(page);
  } finally {
    await setPaused(false);
  }
});

/** Opens whichever of the first kid's settings editors is tallest, so there is room to scroll inside it. */
async function openTallestEditor(page: Page) {
  await page.getByRole("button", { name: /Edit avatar & settings/ }).first().click();
  const names = await page.getByRole("button", { name: /^Edit / }).evaluateAll((els) =>
    els.map((el) => el.textContent?.trim() ?? "").filter((t) => /^Edit [a-z]/.test(t)));
  let tallest = { name: "", height: 0 };
  for (const name of names) {
    await page.getByRole("button", { name, exact: true }).first().click();
    const height = (await page.locator(".kid-section:has(.edit-header)").boundingBox())!.height;
    if (height > tallest.height) tallest = { name, height };
    await page.getByRole("button", { name: "Cancel", exact: true }).first().click();
  }
  await page.getByRole("button", { name: tallest.name, exact: true }).first().click();
  await expect(page.locator(".edit-header")).toBeVisible();
}

/** Scrolls into the open editor; its header must stick below the tabs with Save and Cancel usable. */
async function expectEditHeaderBelowTabs(page: Page) {
  const section = page.locator(".kid-section:has(.edit-header)");
  // Put the section's top behind the sticky bars.
  await section.evaluate((el) => window.scrollBy({ top: el.getBoundingClientRect().top - 40, behavior: "instant" }));
  const header = page.locator(".edit-header");
  await expect(async () => {
    const tabs = (await page.getByRole("tablist").boundingBox())!;
    const edit = (await header.boundingBox())!;
    expect((await section.boundingBox())!.y, "the edit header must be stuck, not in its natural place").toBeLessThan(edit.y - 1);
    expect(edit.y, "edit header top against tab bar bottom").toBeGreaterThanOrEqual(tabs.y + tabs.height - 0.5);
    for (const button of await header.getByRole("button").all()) {
      expect(await button.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return !!hit && el.contains(hit);
      }), `${await button.textContent()} is covered`).toBe(true);
    }
  }).toPass({ timeout: 5_000 });
  expect(await header.getByRole("button").count()).toBe(2);
  for (const button of await header.getByRole("button").all()) await button.click({ trial: true });
}

test("a sticky edit header sits below the header and tabs at 390px", async ({ page }) => {
  await onKidsTab(page, 390);
  await expectHeaderFits(page);
  await openTallestEditor(page);
  await expectEditHeaderBelowTabs(page);
});

test("a sticky edit header moves with the header after resizing from 1280px to 390px", async ({ page }) => {
  await onKidsTab(page, 1280);
  await openTallestEditor(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await expectHeaderFits(page);
  await expectEditHeaderBelowTabs(page);
});

for (const width of [360, 390]) {
  test(`no sideways scrolling and the palette popover stays on screen at ${width}px`, async ({ page }) => {
    await onKidsTab(page, width);
    const scrollWidth = () => page.evaluate(() => document.documentElement.scrollWidth);
    expect(await scrollWidth()).toBeLessThanOrEqual(width);
    await headerControls(page).palette.click();
    const popover = page.getByRole("dialog", { name: "Appearance" });
    await expect(popover).toBeInViewport({ ratio: 1 });
    const box = (await popover.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await scrollWidth()).toBeLessThanOrEqual(width);
  });
}

test("the desktop header stays one 64px row and the tabs stick 72px from the top", async ({ page }) => {
  await onKidsTab(page, 1280);
  await expectHeaderFits(page);
  expect((await page.locator(".app-bar-inner").boundingBox())!.height).toBe(64);
  const centres = await Promise.all(Object.values(headerControls(page)).map(async (control) => {
    const box = (await control.boundingBox())!;
    return box.y + box.height / 2;
  }));
  expect(Math.max(...centres) - Math.min(...centres), "controls share one row").toBeLessThanOrEqual(4);
  await page.evaluate(() => window.scrollTo({ top: 600, behavior: "instant" }));
  await expect.poll(async () => (await page.getByRole("tablist").boundingBox())!.y).toBeCloseTo(72, 0);
});
