import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import PocketBase from "pocketbase";
import { PaydirtClient } from "./client";
const repo = resolve(import.meta.dirname, "../../..");
const root = mkdtempSync(join(tmpdir(), "paydirt-ledger-audit-"));
const queue = join(root, "push");
let server: ChildProcess;
let parent: PaydirtClient;
let kid: PaydirtClient;
let admin: PocketBase;
beforeAll(async () => {
  const reservation = createServer();
  await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
  const port = (reservation.address() as { port: number }).port;
  await new Promise<void>((done) => reservation.close(() => done()));
  const url = `http://127.0.0.1:${port}`;
  const binary = join(repo, "pocketbase/pocketbase");
  const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
  execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
  execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", "password123", ...args], { stdio: "ignore" });
  server = spawn(binary, ["serve", ...args, "--hooksWatch=false", "--hooksDir", join(repo, "pocketbase/pb_hooks"), "--http", `127.0.0.1:${port}`], {
    stdio: "ignore", env: { ...process.env, NTFY_DISABLED: "1", NTFY_QUEUE_DIR: queue },
  });
  let healthy = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try { healthy = (await fetch(`${url}/api/health`)).ok; } catch { /* Startup. */ }
    if (healthy) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  if (!healthy) throw new Error("Isolated PocketBase did not start");
  execFileSync(process.execPath, [join(repo, "pocketbase/seed.mjs")], { stdio: "ignore", env: { ...process.env, PB_URL: url } });
  parent = new PaydirtClient(url);
  kid = new PaydirtClient(url);
  await parent.login("parent1@test.local", "password123");
  await kid.login("child1@test.local", "password123");
  admin = new PocketBase(url);
  await admin.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
  await admin.collection("households").update(parent.currentUser!.household, { quiet_start: "", quiet_end: "" });
  for (const user of await admin.collection("users").getFullList()) {
    await admin.collection("users").update(user.id, { ntfy_topic: "", up_endpoint: "" });
  }

}, 20_000);

afterAll(async () => {
  if (server?.exitCode === null) {
    const exited = new Promise<void>((done) => server.once("exit", () => done()));
    server.kill();
    await exited;
  }
  rmSync(root, { recursive: true, force: true });
});

it("rejects non-superuser manual checks", async () => {
  await expect(kid.pb.send("/api/paydirt/cron/ledger", { method: "POST" })).rejects.toMatchObject({ status: 403 });
  await expect(parent.pb.send("/api/paydirt/cron/ledger", { method: "POST" })).rejects.toMatchObject({ status: 403 });
});

it("is quiet when clean, alerts only household parents on drift and never repairs accounting", async () => {
  const check = () => admin.send("/api/paydirt/cron/ledger", { method: "POST" });
  const alerts = () => admin.collection("inbox").getFullList({ filter: "type = 'ledger_drift'" });
  expect(await alerts()).toHaveLength(0);
  await check();
  expect(await alerts()).toHaveLength(0);
  const child = await admin.collection("users").getOne(kid.currentUser!.id);
  const ledger = await admin.collection("currency_transactions").getFullList();
  // Simulate a historical failed cache update through the parent-only field.
  await parent.pb.collection("users").update(child.id, { balance: child.balance + 0.25 });
  try {
    await check();
    const notifications = await alerts();
    const parents = await admin.collection("users").getFullList({ filter: admin.filter("household = {:h} && role = 'parent'", { h: child.household }) });
    expect(notifications.map((n) => n.user).sort()).toEqual(parents.map((p) => p.id).sort());
    for (const n of notifications) {
      expect(n.body).toContain(child.display_name);
      expect(n.body).toContain("difference 0.25 Grit");
      expect(n.body).toContain("No balances were changed");
    }
    expect((await admin.collection("users").getOne(child.id)).balance).toBe(child.balance + 0.25);
    expect(await admin.collection("currency_transactions").getFullList()).toEqual(ledger);
    expect(await kid.pb.collection("inbox").getFullList({ filter: "type = 'ledger_drift'" })).toHaveLength(0);
  } finally {
    await parent.pb.collection("users").update(child.id, { balance: child.balance });
  }
  const count = (await alerts()).length;
  await check();
  expect(await alerts()).toHaveLength(count);
});

it("settles sibling payments once, protects pending purchases and keeps transfers private", async () => {
  const sibling = new PaydirtClient(parent.pb.baseURL);
  await sibling.login("child2@test.local", "password123");
  const sender = kid.currentUser!;
  const recipient = sibling.currentUser!;
  const priorAlerts = await admin.collection("inbox").getFullList({ filter: "type = 'ledger_drift'" });
  const senderBefore = await kid.getBalance(sender.id);
  const recipientBefore = await sibling.getBalance(recipient.id);
  const purchase = await kid.submitSpendRequest(sender.id, senderBefore - 2, "Reserve Grit for a purchase");

  const household = await admin.collection("households").create({ name: "Another household" });
  const outsider = await admin.collection("users").create({
    role: "child", household: household.id, display_name: "Another kid",
    email: "outsider@test.local", password: "password123", passwordConfirm: "password123",
  });
  for (const target of [sender.id, parent.currentUser!.id, outsider.id]) {
    await expect(kid.sendGrit(target, 1, "invalid-target")).rejects.toMatchObject({ status: 400 });
  }
  for (const amount of [0, -1, 1.005]) {
    await expect(kid.sendGrit(recipient.id, amount, "invalid-amount")).rejects.toMatchObject({ status: 400 });
  }
  await expect(parent.sendGrit(recipient.id, 1, "not-a-kid")).rejects.toMatchObject({ status: 403 });
  await expect(parent.pb.collection("currency_transactions").create({ user: sender.id, amount: -1, type: "transfer" })).rejects.toMatchObject({ status: 403 });
  await expect(kid.sendGrit(recipient.id, 3, "over-reserve")).rejects.toMatchObject({ status: 400 });

  // Fail the credit after the debit was written, using the real SQLite backend.
  const fixture = new DatabaseSync(join(root, "data/data.db"));
  try {
    fixture.exec(`CREATE TRIGGER test_reject_transfer_credit BEFORE INSERT ON currency_transactions
      WHEN NEW.type = 'transfer' AND NEW.amount > 0 BEGIN SELECT RAISE(ABORT, 'test credit failure'); END;`);
    await expect(kid.sendGrit(recipient.id, 1, "credit-failure")).rejects.toBeDefined();
    expect(await kid.getBalance(sender.id)).toBe(senderBefore);
    expect(await sibling.getBalance(recipient.id)).toBe(recipientBefore);
    expect(await kid.listGritTransfers(sender.id)).toEqual([]);
  } finally {
    fixture.exec("DROP TRIGGER IF EXISTS test_reject_transfer_credit");
    fixture.close();
  }

  const [paid, retry] = await Promise.all([
    kid.sendGrit(recipient.id, 0.75, "same-payment"),
    kid.sendGrit(recipient.id, 0.75, "same-payment"),
  ]);
  expect(retry).toEqual(paid);
  await expect(kid.sendGrit(recipient.id, 2, "same-payment")).rejects.toMatchObject({ status: 400 });
  const competing = await Promise.allSettled([
    kid.sendGrit(recipient.id, 1.25, "competing-payment-a"),
    kid.sendGrit(recipient.id, 1.25, "competing-payment-b"),
    parent.approveSpendRequest(purchase.id, parent.currentUser!.id),
  ]);
  expect(competing.slice(0, 2).filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(competing[2]?.status).toBe("fulfilled");
  expect(await kid.getBalance(sender.id)).toBe(0);
  expect(await sibling.getBalance(recipient.id)).toBe(recipientBefore + 2);
  const sent = await kid.listGritTransfers(sender.id);
  const received = await sibling.listGritTransfers(recipient.id);
  expect(sent.map((row) => [row.amount, row.reason] as const).sort((a, b) => a[0] - b[0])).toEqual([[-1.25, `Sent to ${recipient.display_name}`], [-0.75, `Sent to ${recipient.display_name}`]]);
  expect(received.map((row) => [row.amount, row.reason] as const).sort((a, b) => a[0] - b[0])).toEqual([[0.75, `Received from ${sender.display_name}`], [1.25, `Received from ${sender.display_name}`]]);
  expect(await sibling.listGritTransfers(sender.id)).toEqual([]);
  expect(await parent.listGritTransfers(sender.id)).toHaveLength(2);
  await admin.send("/api/paydirt/cron/ledger", { method: "POST" });
  expect(await admin.collection("inbox").getFullList({ filter: "type = 'ledger_drift'" })).toEqual(priorAlerts);
});
