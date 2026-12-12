import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import PocketBase from "pocketbase";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PaydirtClient } from "./client";

const repo = resolve(import.meta.dirname, "../../..");
const root = mkdtempSync(join(tmpdir(), "paydirt-shopping-"));
const password = "password123";
let server: ChildProcess | undefined;
let admin: PocketBase;
let parent: PaydirtClient;
let first: PaydirtClient;
let second: PaydirtClient;
let url: string;

beforeAll(async () => {
  const reservation = createServer();
  await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
  const port = (reservation.address() as { port: number }).port;
  await new Promise<void>((done) => reservation.close(() => done()));
  url = `http://127.0.0.1:${port}`;
  const binary = join(repo, "pocketbase/pocketbase");
  const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
  execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
  execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", password, ...args], { stdio: "ignore" });
  server = spawn(binary, ["serve", ...args, "--hooksWatch=false", "--hooksDir", join(repo, "pocketbase/pb_hooks"), "--http", `127.0.0.1:${port}`], {
    stdio: "ignore", env: { ...process.env, NTFY_DISABLED: "1" },
  });
  let ready = false;
  for (let attempt = 0; attempt < 50; attempt++) {
    try { ready = (await fetch(`${url}/api/health`)).ok; } catch { /* Starting up. */ }
    if (ready) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  if (!ready) throw new Error("PocketBase did not start.");
  execFileSync(process.execPath, [join(repo, "pocketbase/seed.mjs")], {
    stdio: "ignore", env: { ...process.env, PB_URL: url, PB_ADMIN_EMAIL: "admin@paydirt.local", PB_ADMIN_PASSWORD: password, SEED_PASSWORD: password },
  });
  admin = new PocketBase(url);
  await admin.collection("_superusers").authWithPassword("admin@paydirt.local", password);
  parent = new PaydirtClient(url);
  first = new PaydirtClient(url);
  second = new PaydirtClient(url);
  await Promise.all([
    parent.login("parent1@test.local", password), first.login("child1@test.local", password), second.login("child2@test.local", password),
  ]);
}, 20_000);

afterAll(async () => {
  if (server && server.exitCode === null) {
    const exited = new Promise<void>((done) => server!.once("exit", () => done()));
    server.kill();
    await exited;
  }
  rmSync(root, { recursive: true, force: true });
});

describe("Household shopping list", () => {
  it("joins concurrent requests, keeps kid history private, and sends one notification per review", async () => {
    const grit = await first.getBalance(first.currentUser!.id);
    const [milk, duplicate] = await Promise.all([
      first.requestShoppingItem("Oat  Milk "),
      second.requestShoppingItem(" oat milk"),
    ]);
    expect(duplicate.id).toBe(milk.id);
    const privateItem = await first.requestShoppingItem("Apples");
    const list = await parent.listShoppingItems();
    expect(list).toHaveLength(2);
    expect(list.find((item) => item.id === milk.id)?.expand?.requested_by?.map((user) => user.id).sort()).toEqual([
      first.currentUser!.id, second.currentUser!.id,
    ].sort());
    expect(await second.listShoppingItems()).toEqual([expect.objectContaining({ id: milk.id, status: "requested" })]);
    const own = (await first.listShoppingItems()).find((item) => item.id === milk.id);
    expect(own).not.toHaveProperty("requested_by");
    await expect(second.pb.collection("shopping_items").getOne(milk.id, { expand: "requested_by" })).rejects.toThrow();
    await expect(first.resolveShoppingItem(milk.id, "bought")).rejects.toThrow();
    const otherHousehold = await admin.collection("households").create({ name: "Other shopping household" });
    const outsiderEmail = "other-shopping-parent@test.local";
    await admin.collection("users").create({ email: outsiderEmail, password, passwordConfirm: password,
      verified: true, role: "parent", display_name: "Other parent", household: otherHousehold.id });
    const outsider = new PaydirtClient(url);
    await outsider.login(outsiderEmail, password);
    expect(await outsider.listShoppingItems()).toEqual([]);
    await expect(outsider.resolveShoppingItem(milk.id, "bought")).rejects.toMatchObject({ status: 403 });

    await admin.send("/api/paydirt/cron/tick", { method: "POST" });
    await admin.send("/api/paydirt/cron/tick", { method: "POST" });
    const batches = (await parent.listInbox(parent.currentUser!.id)).filter((notice) => notice.type === "shopping_requested");
    expect(batches).toHaveLength(1);
    expect(batches[0]?.body).toMatch(/apples/i);
    expect(batches[0]?.body).toMatch(/oat milk/i);

    await parent.resolveShoppingItem(milk.id, "bought");
    await parent.resolveShoppingItem(milk.id, "bought");
    await parent.resolveShoppingItem(privateItem.id, "dismissed");
    await expect(parent.resolveShoppingItem(milk.id, "dismissed")).rejects.toThrow();
    for (const child of [first, second]) {
      expect((await child.listShoppingItems()).find((item) => item.id === milk.id)?.status).toBe("bought");
      const notices = (await child.listInbox(child.currentUser!.id)).filter((notice) => notice.type === "shopping_bought");
      expect(notices).toEqual([expect.objectContaining({ body: expect.stringMatching(/oat milk was bought/i) })]);
    }
    expect(await first.getBalance(first.currentUser!.id)).toBe(grit);
    expect((await parent.requestShoppingItem("Oat milk")).id).not.toBe(milk.id);
  });

  it("rejects large drafts and limits new items without charging retries against the limit", async () => {
    const household = parent.currentUser!.household;
    const email = "shopping-limits@test.local";
    await admin.collection("users").create({ email, password, passwordConfirm: password, verified: true,
      role: "child", display_name: "Shopping limits", household });
    const child = new PaydirtClient(url);
    await child.login(email, password);
    await expect(child.requestShoppingItem(" ")).rejects.toThrow();
    await expect(child.requestShoppingItem("x".repeat(81))).rejects.toThrow();
    const firstItem = await child.requestShoppingItem("Item 0");
    for (let i = 1; i < 10; i++) await child.requestShoppingItem(`Item ${i}`);
    await expect(child.requestShoppingItem(" item 0 ")).resolves.toEqual(firstItem);
    await expect(child.requestShoppingItem("Item 10")).rejects.toMatchObject({ status: 429 });
  });
});
