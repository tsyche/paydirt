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
