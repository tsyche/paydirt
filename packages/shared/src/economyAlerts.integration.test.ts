import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import PocketBase from "pocketbase";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PaydirtClient } from "./client";
import { effectiveGoodsRate, weeklyPotential } from "./overview";
import type { Chore, Household } from "./types";

const repo = resolve(import.meta.dirname, "../../..");
const scratch = mkdtempSync(join(tmpdir(), "paydirt-economy-alerts-"));
const queue = join(scratch, "push", "pending");
let server: ChildProcess;
let admin: PocketBase;
let sequence = 0;
let port: number;
const binary = join(repo, "pocketbase/pocketbase");
const hooks = join(scratch, "hooks");
const args = ["--dir", join(scratch, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];

beforeAll(async () => {
  const reservation = createServer();
  await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
  port = (reservation.address() as { port: number }).port;
  await new Promise<void>((done) => reservation.close(() => done()));
  execFileSync(binary, ["migrate", "up", ...args], { stdio: "pipe" });
  execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", "password123", ...args], { stdio: "pipe" });
  cpSync(join(repo, "pocketbase/pb_hooks"), hooks, { recursive: true });
  writeFileSync(join(hooks, "zz_test_economy_alerts.pb.js"), `
    routerAdd("POST", "/api/test/economy-alerts", (e) => {
      const { household, now } = e.requestInfo().body;
      require(__hooks + "/lib/economyAlerts.js").evaluate(e.app, household, null, ["earned"], new Date(now));
      return e.json(200, {});
    }, $apis.requireSuperuserAuth());
  `);
  mkdirSync(queue, { recursive: true });
  admin = new PocketBase(await startServer(join(scratch, "push")));
  await admin.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
}, 20_000);

async function startServer(queueDir: string) {
  const url = `http://127.0.0.1:${port}`;
  server = spawn(binary, ["serve", ...args, "--hooksWatch=false", "--hooksDir", hooks, "--http", `127.0.0.1:${port}`], {
    stdio: "ignore",
    env: { ...process.env, NTFY_DISABLED: "", NTFY_QUEUE_DIR: queueDir, NTFY_SERVER: url, FL_AUTOMATION_ENABLED: "" },
  });
  for (let attempt = 0; attempt < 50; attempt++) {
    try { if ((await fetch(`${url}/api/health`)).ok) return url; } catch { /* Startup. */ }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error("Isolated PocketBase did not start");
}

async function stopServer() {
  if (server?.exitCode === null) {
    const exited = new Promise<void>((done) => server.once("exit", () => done()));
    server.kill();
    await exited;
  }
}

afterAll(async () => {
  await stopServer();
  rmSync(scratch, { recursive: true, force: true });
});

async function member(household: string, role: "parent" | "child", displayName: string, rate = 0) {
  const email = `${role}${++sequence}@test.local`;
  await admin.collection("users").create({ household, role, email, password: "password123", passwordConfirm: "password123",
    display_name: displayName, goods_rate: rate });
  const client = new PaydirtClient(admin.baseURL);
  await client.login(email, "password123");
  return client;
}

async function family(opts: Partial<Household> = {}) {
  const household = await admin.collection("households").create<Household>({
    name: "Economy fixture", goods_rate: 100, grant_timezone: "America/Los_Angeles",
    grant_weekday_window: "none", grant_weekend_window: "none", ...opts,
  });
  const parent = await member(household.id, "parent", "Parent");
  const otherParent = await member(household.id, "parent", "Co-parent");
  return { household, parent, otherParent };
}

function chore(parent: PaydirtClient, patch: Partial<Chore> = {}) {
  return parent.createChore({
    household: parent.currentUser!.household, name: "Economy fixture", reward: 1,
    type: "oneoff", created_by: parent.currentUser!.id, active: true, ...patch,
  });
}

async function approve(parent: PaydirtClient, kid: PaydirtClient, task: Chore) {
  const assignment = await parent.assignChore(task.id, kid.currentUser!.id);
  await kid.markComplete(assignment.id);
  return parent.approveAssignment(assignment.id);
}

function alerts(kid: PaydirtClient, kind?: string) {
  const filter = admin.filter("source ~ {:source}", {
    source: `economy_alerts:${kid.currentUser!.id}:${kind ? `${kind}:` : ""}`,
  });
  return admin.collection("inbox").getFullList({ filter });
}

it("prices distinct active recurring assignments like Overview, alerts both parents once, and keeps dismissals durable", async () => {
  const { household, parent, otherParent } = await family();
  const kid = await member(household.id, "child", "Potential kid", 22);
  const child = kid.currentUser!.id;
  const sibling = await member(household.id, "child", "Sibling");
  const daily = await chore(parent, { type: "recurring", cadence: "daily", reward: 22, max_per_period: 1 });
  const weekly = await chore(parent, { type: "recurring", cadence: "weekly", reward: 22, pay_mode: "both", reward_minutes: 5 });
  const monthly = await chore(parent, { type: "recurring", cadence: "monthly", reward: 32.14, max_per_period: 2 });
  const time = await chore(parent, { type: "recurring", cadence: "daily", pay_mode: "time", reward_minutes: 5 });
  const inactive = await chore(parent, { type: "recurring", cadence: "daily", reward: 1000, active: false });
  const oneOff = await chore(parent, { reward: 1000 });
  for (const row of [daily, daily, weekly, monthly, time, inactive, oneOff]) await parent.assignChore(row.id, child);
  expect(await alerts(kid)).toEqual([]);

  const rate = effectiveGoodsRate(kid.currentUser!.goods_rate, household.goods_rate);
  const overviewChores = (await parent.listChores(household.id)).filter((row) => row.id !== inactive.id);
  const atLimit = weeklyPotential(overviewChores, rate, 1).dollars!;
  await parent.updateHousehold(household.id, { weekly_potential_alert_dollars: atLimit });
  await expect(kid.updateHousehold(household.id, { weekly_potential_alert_dollars: 1 })).rejects.toThrow();
  await parent.assignChore(daily.id, child);
  expect(await alerts(kid)).toEqual([]);

  await parent.updateChore(monthly.id, { reward: 32.15 });
  const potential = weeklyPotential((await parent.listChores(household.id)), rate, 1).dollars!;
  const result = await alerts(kid, "potential");
  expect(result.map((row) => row.user).sort()).toEqual([parent.currentUser!.id, otherParent.currentUser!.id].sort());
  expect(result.every((row) => row.body.includes(`$${potential.toFixed(2)}`))).toBe(true);
  expect(await alerts(sibling)).toEqual([]);
  for (const row of result) await admin.collection("inbox").delete(row.id);
  await parent.updateChore(monthly.id, { reward: 90 });
  expect(await alerts(kid)).toEqual([]);
});

it("stays quiet on vacation, cron-made renewals, and unrelated edits, then sends one parent set on concurrent assignment", async () => {
  const { parent, otherParent, household } = await family({
    weekly_potential_alert_dollars: 1, paused: true, goods_rate: 10,
  });
  for (const user of [parent, otherParent]) {
    await admin.collection("users").update(user.currentUser!.id, { ntfy_topic: `economy-fixture-${user.currentUser!.id}` });
  }
  const kid = await member(household.id, "child", "Vacation kid");
  const child = kid.currentUser!.id;
  const recurring = await chore(parent, { type: "recurring", cadence: "weekly", reward: 20 });
  await parent.assignChore(recurring.id, child);
  await parent.updateChore(recurring.id, { reward: 21 });
  expect(await alerts(kid)).toEqual([]);
  await parent.updateHousehold(household.id, { paused: false });
  await parent.updateChore(recurring.id, { description: "No payout change" });
  await admin.collection("assignments").create({ chore: recurring.id, child, status: "assigned", auto_created: true });
  expect(await alerts(kid)).toEqual([]);

  const assignments = parent.pb.collection("assignments");
  await Promise.all([weeklyAssignment(), weeklyAssignment()]);
  function weeklyAssignment() {
    return assignments.create({ chore: recurring.id, child, status: "assigned" }, { requestKey: null });
  }
  const messages = await alerts(kid, "potential");
  expect(messages).toHaveLength(2);
  const files = readdirSync(queue);
  for (const row of messages) {
    const name = files.find((file) => file.startsWith(row.id));
    expect(name).toBeDefined();
    const request = JSON.parse(readFileSync(join(queue, name!), "utf8"));
    expect(request.url).toMatch(/economy-fixture-/);
    expect(request.body).toBe(row.body);
  }
});

it("uses actual held and paid amounts, excludes other money and time, and detects independent strict thresholds after approval", async () => {
  const { household, parent } = await family({ weekly_earned_alert_dollars: 2, weekly_screen_alert_minutes: 45 });
  const kid = await member(household.id, "child", "Actual kid", 22);
  const child = kid.currentUser!.id;
  await parent.adjustBalance(child, 100, "Manual funds");
  const both = await chore(parent, { reward: 44, pay_mode: "both", reward_minutes: 30 });
  const paid = await approve(parent, kid, both);
  expect(paid.status).toBe("approved");
  await parent.updateChore(both.id, { reward: 1000, reward_minutes: 120 });
  expect(await alerts(kid)).toEqual([]);

  const purchase = await kid.submitScreenTimeRequest(child, 15, 1);
  await parent.approveSpendRequest(purchase.id, parent.currentUser!.id);
  expect(await alerts(kid)).toEqual([]);
  const denied = await kid.submitScreenTimeRequest(child, 30, 1);
  await parent.denySpendRequest(denied.id, parent.currentUser!.id);
  const goods = await kid.submitSpendRequest(child, 20, "Pay for a book");
  await parent.approveSpendRequest(goods.id, parent.currentUser!.id);
  const direct = await parent.giveBonusMinutes(child, 15, "Direct gift", "weekly_test_direct");
  await parent.confirmBonusGrant(direct.id);
  const redeemed = await kid.redeemSavedTime(15, "weekly_test_redeem", true);
  const grant = (await kid.getTimeBank(child)).grants.find((item) => item.redemption === redeemed.id)!;
  await parent.confirmBonusGrant(grant.id);
  expect(await alerts(kid)).toEqual([]);

  const extra = await kid.submitScreenTimeRequest(child, 15, 1);
  const resolved = await parent.pb.collection("spend_requests").update(extra.id, { status: "approved", resolved_by: parent.currentUser!.id });
  expect(resolved.resolved_at).toBe("");
  const screen = await alerts(kid, "screen");
  expect(screen).toHaveLength(2);
  expect(screen[0]!.body).toContain("60 screen minutes");
  expect(await alerts(kid, "earned")).toEqual([]);

  await approve(parent, kid, await chore(parent, { reward: 22 }));
  const earned = await alerts(kid, "earned");
  expect(earned).toHaveLength(2);
  expect(earned[0]!.body).toContain("$3.00");
  expect(await alerts(kid, "screen")).toHaveLength(2);
  expect((await kid.pb.collection("inbox").getFullList()).some((row) => row.type.startsWith("economy_"))).toBe(false);
});

it("does not alert on floating-point noise at the exact limit and still detects real sub-cent overages", async () => {
  const { parent, household } = await family({ weekly_earned_alert_dollars: 0.30, goods_rate: 1 });
  const kid = await member(household.id, "child", "Fractional earner");
  await approve(parent, kid, await chore(parent, { reward: 0.10 }));
  await approve(parent, kid, await chore(parent, { reward: 0.20 }));
  expect(await alerts(kid, "earned")).toEqual([]);

  await parent.updateHousehold(household.id, { weekly_earned_alert_dollars: 0.003, goods_rate: 100 });
  await approve(parent, kid, await chore(parent, { reward: 0.01 }));
  const result = await alerts(kid, "earned");
  expect(result).toHaveLength(2);
  expect(result[0]!.body).toContain("$0.0031");

  await parent.updateHousehold(household.id, { weekly_earned_alert_dollars: 2.80, goods_rate: 1 });
  const repeat = await member(household.id, "child", "Repeated fractional earner");
  for (let index = 0; index < 27; index++) {
    await admin.collection("currency_transactions").create({
      user: repeat.currentUser!.id, type: "earn", amount: 0.10, reason: "Historical fractional chore payment",
    });
  }
  await approve(parent, repeat, await chore(parent, { reward: 0.10 }));
  expect(await alerts(repeat, "earned")).toEqual([]);
});

it("uses local Monday bounds across DST and allows a new notice in the next household week", async () => {
  const { parent, household } = await family();
  const kid = await member(household.id, "child", "Week boundary kid", 10);
  const dates = [
    "2026-03-02 07:59:59.999Z", "2026-03-02 08:00:00.000Z",
    "2026-03-09 06:59:59.999Z", "2026-03-09 07:00:00.000Z",
  ];
  const db = new DatabaseSync(join(scratch, "data", "data.db"));
  try {
    for (const [offset, date] of dates.entries()) {
      const assignment = await approve(parent, kid, await chore(parent, { reward: (offset + 1) * 10 }));
      db.prepare("UPDATE currency_transactions SET created = ? WHERE related_assignment = ? AND type = 'earn'").run(date, assignment.id);
    }
  } finally { db.close(); }
  await parent.updateHousehold(household.id, { weekly_earned_alert_dollars: 3 });
  for (const now of ["2026-03-09T06:59:59.999Z", "2026-03-09T07:00:00.000Z"]) {
    await admin.send("/api/test/economy-alerts", { method: "POST", body: { household: household.id, now } });
  }
  const found = await alerts(kid, "earned");
  expect(found.filter((row) => row.source.endsWith("2026-03-02") && row.body.includes("$5.00"))).toHaveLength(2);
  expect(found.filter((row) => row.source.endsWith("2026-03-09") && row.body.includes("$4.00"))).toHaveLength(2);
});

it("rejects cross-household assignments and parent-created fake earnings without blocking ordinary adjustments", async () => {
  const { parent, household } = await family();
  const other = await family();
  const kid = await member(household.id, "child", "Own child");
  const outsider = await member(other.household.id, "child", "Other household");
  const task = await chore(parent);
  const child = kid.currentUser!.id;
  await expect(parent.assignChore(task.id, outsider.currentUser!.id)).rejects.toThrow();
  const assignment = await parent.assignChore(task.id, child);
  await expect(parent.pb.collection("assignments").update(assignment.id, { child: outsider.currentUser!.id }))
    .rejects.toThrow();
  await expect(parent.pb.collection("currency_transactions").create({ user: child, type: "earn", amount: 10 }))
    .rejects.toThrow();
  await expect(parent.adjustBalance(child, 10, "Real manual adjustment")).resolves.toMatchObject({ amount: 10 });
});

it("writes the inbox immediately and defers direct ntfy transport to one scheduler tick without a worker queue", async () => {
  await stopServer();
  await startServer("");
  const requests: string[] = [];
  const push = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => { body += chunk; });
    req.on("end", () => { requests.push(body); res.end("ok"); });
  });
  await new Promise<void>((done) => push.listen(0, "127.0.0.1", done));
  try {
    const endpoint = `http://127.0.0.1:${(push.address() as { port: number }).port}/push`;
    const { parent, household } = await family({ weekly_earned_alert_dollars: 1, goods_rate: 10 });
    const kid = await member(household.id, "child", "Deferred push kid");
    const assignment = await parent.assignChore((await chore(parent, { reward: 20 })).id, kid.currentUser!.id);
    await kid.markComplete(assignment.id);
    await admin.collection("users").update(parent.currentUser!.id, { up_endpoint: endpoint });
    await parent.approveAssignment(assignment.id);
    expect(await alerts(kid, "earned")).toHaveLength(2);
    expect(requests).toEqual([]);
    await admin.send("/api/paydirt/cron/tick", { method: "POST" });
    await admin.send("/api/paydirt/cron/tick", { method: "POST" });
    expect(requests).toHaveLength(1);
    expect(JSON.parse(requests[0]!)).toMatchObject({ type: "economy_earned_alert" });

    const away = await member(household.id, "child", "Vacation fallback kid");
    const next = await parent.assignChore((await chore(parent, { reward: 20 })).id, away.currentUser!.id);
    await away.markComplete(next.id);
    await parent.approveAssignment(next.id);
    await parent.updateHousehold(household.id, { paused: true });
    await admin.send("/api/paydirt/cron/tick", { method: "POST" });
    await parent.updateHousehold(household.id, { paused: false });
    await admin.send("/api/paydirt/cron/tick", { method: "POST" });
    expect(requests.map((row) => JSON.parse(row).type)).toEqual(["economy_earned_alert", "chore_completed"]);
  } finally {
    await new Promise<void>((done) => push.close(() => done()));
  }
});
