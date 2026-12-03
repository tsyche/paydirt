import { afterAll, beforeAll, expect, it } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:http";
import PocketBase from "pocketbase";
import { PaydirtClient } from "./client";

// users.balance caches the ledger sum. A user save that loaded the record before
// a ledger entry committed must not write the old balance back.
const repo = resolve(import.meta.dirname, "../../..");
const root = mkdtempSync(join(tmpdir(), "paydirt-balance-cache-"));
let server: ChildProcess;
let parent: PaydirtClient;
let kid: PaydirtClient;
let admin: PocketBase;

// Test-only hook: commits a 7 Grit ledger entry after the API request has loaded
// the user record and before that record is saved.
const raceHook = `
onRecordUpdateRequest((e) => {
  if (String(e.requestInfo().body.up_endpoint || "").endsWith("/race")) {
    const row = new Record(e.app.findCollectionByNameOrId("currency_transactions"));
    row.set("user", e.record.id);
    row.set("amount", 7);
    row.set("type", "manual_adjustment");
    row.set("reason", "Concurrent bonus");
    e.app.save(row);
  }
  e.next();
}, "users");
`;

beforeAll(async () => {
  const reservation = createServer();
  await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
  const port = (reservation.address() as { port: number }).port;
  await new Promise<void>((done) => reservation.close(() => done()));
  const url = `http://127.0.0.1:${port}`;
  const binary = join(repo, "pocketbase/pocketbase");
  const hooks = join(root, "hooks");
  cpSync(join(repo, "pocketbase/pb_hooks"), hooks, { recursive: true });
  writeFileSync(join(hooks, "zz_race_test.pb.js"), raceHook);
  const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
  execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
  execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", "password123", ...args], { stdio: "ignore" });
  server = spawn(binary, ["serve", ...args, "--hooksWatch=false", "--hooksDir", hooks, "--http", `127.0.0.1:${port}`], {
    stdio: "ignore", env: { ...process.env, NTFY_DISABLED: "1", NTFY_QUEUE_DIR: join(root, "push") },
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
}, 20_000);

afterAll(async () => {
  if (server?.exitCode === null) {
    const exited = new Promise<void>((done) => server.once("exit", () => done()));
    server.kill();
    await exited;
  }
  rmSync(root, { recursive: true, force: true });
});

it("keeps a ledger entry that lands while a user record is being saved", async () => {
  const id = kid.currentUser!.id;
  const before = await kid.getBalance(id);
  // The same self-update the mobile app makes when it registers for push.
  await kid.pb.collection("users").update(id, { up_endpoint: "https://ntfy.invalid/race" });
  expect(await kid.getBalance(id)).toBe(before + 7);
});

it("does not let a parent write the cached balance directly", async () => {
  const id = kid.currentUser!.id;
  const before = await kid.getBalance(id);
  await expect(parent.pb.collection("users").update(id, { balance: before + 100 })).rejects.toMatchObject({ status: 403 });
  expect(await kid.getBalance(id)).toBe(before);
});

it("still lets a superuser repair a drifted cache", async () => {
  const id = kid.currentUser!.id;
  const before = await kid.getBalance(id);
  await admin.collection("users").update(id, { balance: before + 3 });
  expect(await kid.getBalance(id)).toBe(before + 3);
  await admin.collection("users").update(id, { balance: before });
  expect(await kid.getBalance(id)).toBe(before);
});
