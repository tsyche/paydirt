import { grantTraceLines, grantTraces } from "./grantTrace";
import { removeBadgePayoutFixtures, rollbackCount } from "./integration.fixtures";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import PocketBase from "pocketbase";
import { PaydirtClient } from "./client";
import { EventSource } from "eventsource";
import { createRefreshQueue } from "./realtime";
import { timeBankOccupiedMinutes, timeBankTotals } from "./timeBank";
import { processFamilyLinkQueue } from "./familylinkQueue";

(globalThis as { EventSource?: unknown }).EventSource = EventSource;

// Real PocketBase, migrations, hooks and disk; no Google session or network.
describe("Earned-time bank (isolated PocketBase)", () => {
  const repo = resolve(import.meta.dirname, "../../..");
  const root = mkdtempSync(join(tmpdir(), "paydirt-fl-test-"));
  const queue = join(root, "familylink");
  let server: ChildProcess | undefined;
  let parent: PaydirtClient;
  let kid: PaydirtClient;
  let admin: PocketBase;
  let url: string;

  beforeAll(async () => {
    const reservation = createServer();
    await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
    const port = (reservation.address() as { port: number }).port;
    await new Promise<void>((done) => reservation.close(() => done()));
    url = `http://127.0.0.1:${port}`;
    const hooks = join(root, "hooks");
    cpSync(join(repo, "pocketbase/pb_hooks"), hooks, { recursive: true });
    // Test-only trigger for the real cron handler. Never shipped to the host.
    writeFileSync(join(hooks, "test.pb.js"), `
      routerAdd("POST", "/test/reconcile", (e) => {
        const at = e.requestInfo().query.at;
        require(__hooks + "/lib/familylink.js").reconcile(e.app, at ? new Date(at) : undefined);
        return e.json(200, {});
      });
      routerAdd("POST", "/test/legacy-time", (e) => {
        const r = new Record(e.app.findCollectionByNameOrId("time_grants"));
        r.set("child", e.app.findFirstRecordByData("users", "email", "child1@test.local").id);
        r.set("minutes", 10); r.set("grant_status", "queued");
        r.set("description", "Existing queued chore time"); e.app.save(r);
        return e.json(200, { id: r.id });
      });
      routerAdd("POST", "/test/rollback/{id}", (e) => {
        e.app.runInTransaction((tx) => {
          const a = tx.findRecordById("assignments", e.request.pathValue("id"));
          a.set("status", "approved"); tx.save(a);
          throw new BadRequestError("Intentional transaction rollback");
        });
      });
      routerAdd("POST", "/test/streak/{id}", (e) => {
        const kid = e.app.findRecordById("users", e.request.pathValue("id"));
        const hh = e.app.findRecordById("households", kid.getString("household"));
        require(__hooks + "/lib/balanceReactions.js").refreshStreak(e.app, kid, hh);
        return e.json(200, {});
      });
      routerAdd("POST", "/test/badge-submission/{id}", (e) => {
        const assignment = e.app.findRecordById("assignments", e.request.pathValue("id"));
        assignment.set("completed_at", e.requestInfo().body.at);
        assignment.set("status", "completed");
        e.app.save(assignment);
        return e.json(200, {});
      }, $apis.requireSuperuserAuth());
      routerAdd("POST", "/test/goal-badges", (e) => {
        require(__hooks + "/lib/badgeGoals.js").tick(e.app, new Date(e.requestInfo().body.at));
        return e.json(200, {});
      }, $apis.requireSuperuserAuth());
    `);
    const binary = join(repo, "pocketbase/pocketbase");
    const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
    execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
    execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", "password123", ...args], { stdio: "ignore" });
    server = spawn(binary, ["serve", ...args, "--hooksDir", hooks, "--http", `127.0.0.1:${port}`], {
      stdio: "ignore",
      env: { ...process.env, NTFY_DISABLED: "1", PAYDIRT_BADGE_REPAIR: "1", FL_AUTOMATION_ENABLED: "1", FL_QUEUE_DIR: queue },
    });
    let healthy = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      try { healthy = (await fetch(`${url}/api/health`)).ok; } catch { /* Startup. */ }
      if (healthy) break;
      await new Promise((done) => setTimeout(done, 100));
    }
    if (!healthy) throw new Error("Isolated PocketBase did not start");
    execFileSync(process.execPath, [join(repo, "pocketbase/seed.mjs")], {
      stdio: "ignore", env: { ...process.env, PB_URL: url },
    });
    parent = new PaydirtClient(url);
    kid = new PaydirtClient(url);
    await parent.login("parent1@test.local", "password123");
    await kid.login("child1@test.local", "password123");
    admin = new PocketBase(url);
    await admin.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
  }, 20_000);

  afterAll(async () => {
    if (server && server.exitCode === null) {
      const exited = new Promise<void>((done) => server!.once("exit", () => done()));
      server.kill();
      await exited;
    }
    rmSync(root, { recursive: true, force: true });
  });


  const child = () => kid.currentUser!.id;
  const hh = () => parent.currentUser!.household;
  async function badgeKid(name: string) {
    const email = `${name}@test.local`;
    const user = await admin.collection("users").create({
      email, password: "password123", passwordConfirm: "password123", role: "child",
      display_name: name, household: hh(),
    });
    const client = new PaydirtClient(url);
    await client.login(email, "password123");
    return { user, client };
  }

  it("awards race, photo, variety and Kudos milestones only once", async () => {
    const { user, client } = await badgeKid("expansion-badges");
    const photo = new Blob([Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64",
    )], { type: "image/png" });
    for (let i = 0; i < 11; i++) {
      const chore = await parent.createChore({ household: hh(), name: `Race badge ${i}`, reward: 1,
        type: "oneoff", created_by: parent.currentUser!.id, active: true, race: true, photo_required: true });
      const assignments = await parent.startRace(chore.id, [user.id, child()]);
      const winner = assignments.find((row) => row.child === user.id)!;
      await client.markComplete(winner.id, photo);
      await parent.approveAssignment(winner.id);
      const loser = assignments.find((row) => row.child !== user.id)!;
      expect((await admin.collection("assignments").getOne(loser.id)).status).toBe("closed");
    }
    const db = new DatabaseSync(join(root, "data/data.db"));
    try {
      const setCreated = db.prepare("UPDATE kudos SET created = ? WHERE id = ?");
      for (let i = 0; i < 9; i++) {
        const award = await parent.giveKudos(user.id, 0, "Practice award");
        const date = new Date(Date.now() - (9 - i) * 86_400_000).toISOString().replace("T", " ");
        setCreated.run(date, award.id);
      }
    } finally { db.close(); }
    await parent.giveKudos(user.id, 0, "Tenth day");
    await parent.giveKudos(user.id, 0, "Same day again");
    const badges = await client.listEarnedBadges(user.id);
    for (const [badge, reward] of Object.entries({
      race_winner_3: 50, race_winner_10: 100, photo_proven_10: 25,
      chore_explorer: 0, kudos_collector_3: 0, kudos_collector_10: 100,
    })) {
      expect(badges.filter((row) => row.badge === badge)).toEqual([expect.objectContaining({ reward })]);
    }
    const credits = await admin.collection("currency_transactions").getFullList({ filter: `user = '${user.id}' && badge_key != ''` });
    expect(credits.filter((row) => row.badge_key.startsWith("race_winner")).map((row) => row.amount).sort((a, b) => a - b)).toEqual([50, 100]);
    expect(credits.filter((row) => row.badge_key === "kudos_collector_10")).toHaveLength(1);

    const explorer = await admin.collection("earned_badges").getFirstListItem(`child = '${user.id}' && badge = 'chore_explorer'`);
    await admin.collection("earned_badges").delete(explorer.id);
    const entries = [{ child: user.id, badge: "chore_explorer", earned_at: explorer.earned_at }];
    const repair = (mode: string) => admin.send("/api/badge-rewards/repair", { method: "POST", body: { mode, entries } });
    const balance = await parent.getBalance(user.id);
    expect((await repair("preview")).entries[0].status).toBe("fits");
    expect((await repair("apply")).entries[0]).toMatchObject({ status: "posted", amount: 0 });
    expect((await repair("apply")).entries[0].status).toBe("already posted");
    expect(await parent.getBalance(user.id)).toBe(balance);
  }, 25_000);

  it("awards the second badge batch from approved work and fulfilled purchases", async () => {
    const { user, client } = await badgeKid("badge-batch-two");
    const photo = new Blob([Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64",
    )], { type: "image/png" });
    for (let i = 0; i < 10; i++) {
      const idea = await client.proposeChore(hh(), user.id, `Invented chore ${i}`, 2);
      await parent.approveProposal(idea, parent.currentUser!.id);
    }
    for (let i = 0; i < 13; i++) {
      const chore = await parent.createChore({ household: hh(), name: `Second batch ${i}`, reward: 2,
        type: "oneoff", created_by: parent.currentUser!.id, active: true });
      const assignment = await parent.assignChore(chore.id, user.id);
      await client.markComplete(assignment.id);
      if (i < 3) {
        await parent.rejectAssignment(assignment.id, "Try again");
        await client.markComplete(assignment.id, photo);
      }
      await parent.approveAssignment(assignment.id);
      if (i === 11) expect((await client.listEarnedBadges(user.id)).some((row) => row.badge === "reliable_finisher")).toBe(false);
    }
    const spendIds = [];
    for (let i = 0; i < 10; i++) {
      const spend = await client.submitSpendRequest(user.id, 1, `Purchase ${i}`);
      spendIds.push(spend.id);
      await parent.approveSpendRequest(spend.id, parent.currentUser!.id);
    }
    expect((await client.listEarnedBadges(user.id)).some((row) => row.badge.startsWith("first_spend"))).toBe(false);
    await expect(client.confirmSpendFulfillment(spendIds[0]!)).rejects.toMatchObject({ status: 403 });
    for (const id of spendIds) await parent.confirmSpendFulfillment(id);
    await parent.confirmSpendFulfillment(spendIds[0]!);
    const badges = await client.listEarnedBadges(user.id);
    const expectations = [
      ["reliable_finisher", 50, 0], ["comeback_kid_3", 25, 0], ["chore_inventor_3", 25, 0],
      ["chore_inventor_10", 100, 60], ["early_bird", 25, 30], ["first_spend_5", 25, 0], ["first_spend_10", 50, 0],
    ] as const;
    for (const [badge, reward, reward_minutes] of expectations) {
      expect(badges.filter((row) => row.badge === badge)).toEqual([expect.objectContaining({ reward, reward_minutes })]);
    }
  }, 25_000);

  it("counts late approvals on their submission days and awards four qualifying weekends", async () => {
    const { user, client } = await badgeKid("calendar-badges");
    const create = (name: string, due_at: string) => parent.createChore({
      household: hh(), name, due_at, reward: 1, type: "oneoff", created_by: parent.currentUser!.id, active: true,
    });
    const blocked = await create("Unfinished due chore", "2026-01-01T18:00:00Z");
    await parent.assignChore(blocked.id, user.id);
    const approveOn = async (day: string, due = day) => {
      const chore = await create(`Calendar badge ${day}`, `${due}T18:00:00Z`);
      const row = await parent.assignChore(chore.id, user.id);
      await admin.send(`/test/badge-submission/${row.id}`, { method: "POST", body: { at: `${day}T19:00:00Z` } });
      await parent.approveAssignment(row.id);
    };
    for (const day of ["03", "04", "06", "07", "08", "09"]) await approveOn(`2026-01-${day}`);
    expect((await client.listEarnedBadges(user.id)).some((row) => row.badge === "daily_doer_7")).toBe(false);
    await approveOn("2026-01-05");
    for (const day of ["10", "11", "17", "18", "24"]) await approveOn(`2026-01-${day}`);
    await approveOn("2026-01-25", "2026-01-26");
    expect((await client.listEarnedBadges(user.id)).some((row) => row.badge === "weekend_warrior")).toBe(false);
    await approveOn("2026-01-25");
    await approveOn("2026-01-25");
    const rows = await client.listEarnedBadges(user.id);
    expect(rows.filter((row) => row.badge === "daily_doer_3")).toEqual([expect.objectContaining({ reward_minutes: 15 })]);
    expect(rows.filter((row) => row.badge === "daily_doer_7")).toEqual([expect.objectContaining({ reward_minutes: 30 })]);
    expect(rows.filter((row) => row.badge === "weekend_warrior")).toEqual([expect.objectContaining({ reward: 50, reward_minutes: 60 })]);
    expect(rows.some((row) => row.badge === "all_clear")).toBe(false);
  }, 20_000);

  it("resets rising runs on ties and gaps and counts late approvals on submission dates", async () => {
    const { user, client } = await badgeKid("rising-chore-badges");
    const complete = async (day: number, count: number) => {
      for (let i = 0; i < count; i++) {
        const chore = await parent.createChore({ household: hh(), name: `Rising ${day} chore ${i}`, reward: 1,
          type: "oneoff", created_by: parent.currentUser!.id, active: true });
        const row = await parent.assignChore(chore.id, user.id);
        const at = `2026-01-${String(day).padStart(2, "0")}T19:00:00Z`;
        await admin.send(`/test/badge-submission/${row.id}`, { method: "POST", body: { at } });
        await parent.approveAssignment(row.id);
      }
    };
    const rising = async () => (await client.listEarnedBadges(user.id))
      .filter((badge) => badge.badge.startsWith("rising_chore_streak_"));

    await complete(1, 2);
    await complete(2, 2);
    await complete(3, 3);
    await complete(5, 4);
    expect(await rising()).toHaveLength(0);

    for (const day of [10, 11, 13, 14, 15, 16]) await complete(day, day - 9);
    expect(await rising()).toEqual([expect.objectContaining({ badge: "rising_chore_streak_3", reward: 50 })]);
    await complete(12, 3);
    await complete(17, 8);
    expect(await rising()).toEqual(expect.arrayContaining([
      expect.objectContaining({ badge: "rising_chore_streak_3", reward: 50 }),
      expect.objectContaining({ badge: "rising_chore_streak_7", reward: 250 }),
    ]));
    expect(await rising()).toHaveLength(2);
  }, 25_000);

  it("awards All Clear on the last due approval and banks only the minutes that fit", async () => {
    const { user, client } = await badgeKid("all-clear-badge");
    const household = await admin.collection("households").getOne(hh());
    await admin.collection("households").update(hh(), { time_bank_cap_minutes: 45 });
    try {
      const make = async (name: string, due_at: string, active = true, childId = user.id) => {
        const chore = await parent.createChore({ household: hh(), name, due_at, reward: 1,
          type: "oneoff", created_by: parent.currentUser!.id, active: true });
        const assignment = await parent.assignChore(chore.id, childId);
        if (!active) await parent.deactivateChore(chore.id);
        return assignment;
      };
      const past = new Date(Date.now() - 3_600_000).toISOString();
      const future = new Date(Date.now() + 3_600_000).toISOString();
      await make("Sibling due", past, true, child());
      await make("Archived due", past, false);
      await make("Future due", future);
      const first = await make("First due", past);
      const last = await make("Last due", past);
      await client.markComplete(first.id);
      await parent.approveAssignment(first.id);
      expect((await client.listEarnedBadges(user.id)).some((row) => row.badge === "all_clear")).toBe(false);
      await client.markComplete(last.id);
      await parent.approveAssignment(last.id);
      expect((await client.listEarnedBadges(user.id)).filter((row) => row.badge === "all_clear"))
        .toEqual([expect.objectContaining({ reward: 993, reward_minutes: 45 })]);
      expect(await admin.collection("currency_transactions").getFirstListItem(`related_assignment = '${last.id}' && type = 'earn'`))
        .toMatchObject({ amount: 1 });
      const bank = await client.getTimeBank(user.id);
      expect(bank.ledger.filter((row) => row.event_key.endsWith(":all_clear")))
        .toEqual([expect.objectContaining({ minutes: 45, capped_minutes: 75 })]);
      expect(bank.grants).toEqual([]);
    } finally {
      await admin.collection("households").update(hh(), { time_bank_cap_minutes: household.time_bank_cap_minutes });
    }
  });

  it("requires an aged goal and allocates each chore payment to one goal only", async () => {
    const { user, client } = await badgeKid("qualified-goal-badges");
    const small = await client.createGoal(user.id, "Small", 10);
    const first = await client.createGoal(user.id, "First", 100);
    const second = await client.createGoal(user.id, "Second", 100);
    await parent.adjustBalance(user.id, 100, "Existing savings");
    expect((await client.listGoals(user.id)).find((row) => row.id === small.id)).toMatchObject({
      achieved: true, badge_saved_grit: 0, badge_qualified_at: "",
    });
    const chore = await parent.createChore({ household: hh(), name: "Save for goal", reward: 120,
      type: "oneoff", created_by: parent.currentUser!.id, active: true });
    const assignment = await parent.assignChore(chore.id, user.id);
    await client.markComplete(assignment.id);
    await parent.approveAssignment(assignment.id);
    const get = async (id: string) => (await client.listGoals(user.id)).find((row) => row.id === id)!;
    expect(await get(first.id)).toMatchObject({ badge_saved_grit: 100, badge_qualified_at: "" });
    expect(await get(second.id)).toMatchObject({ badge_saved_grit: 0 });
    await client.updateGoal(first.id, "First", "", { goal_amount: 120, goal_unit: "grit", target: 120, target_dollars: "12.00" });
    expect(await get(first.id)).toMatchObject({ badge_saved_grit: 100, badge_ready_at: "" });
    await client.updateGoal(first.id, "First", "", { goal_amount: 100, goal_unit: "grit", target: 100, target_dollars: "10.00" });
    expect(await get(first.id)).toMatchObject({ badge_saved_grit: 100, badge_qualified_at: "" });
    const tick = (at: string) => admin.send("/test/goal-badges", { method: "POST", body: { at } });
    const ready = Date.parse((await get(first.id)).badge_ready_at!.replace(" ", "T"));
    await tick(new Date(ready - 1).toISOString());
    expect((await client.listEarnedBadges(user.id)).some((row) => row.badge === "first_goal")).toBe(false);
    await tick(new Date(ready).toISOString());
    await tick(new Date(ready + 1).toISOString());
    expect((await client.listEarnedBadges(user.id)).filter((row) => row.badge === "first_goal"))
      .toEqual([expect.objectContaining({ reward: 10 })]);
    expect(await get(first.id)).toMatchObject({ badge_qualified_at: expect.any(String) });
    expect(await get(second.id)).toMatchObject({ badge_saved_grit: 0, badge_qualified_at: "" });
  });

  it("posts first-unlock badge credits once and keeps saved badge minutes out of streaks", async () => {
    const { user, client } = await badgeKid("live-badges");
    const household = await admin.collection("households").getOne(hh());
    await admin.collection("households").update(hh(), { time_bank_cap_minutes: 45 });
    try {
      await parent.adjustBalance(user.id, 500, "Reach both balance tiers");
      await parent.adjustBalance(user.id, -500, "Spend down");
      await parent.adjustBalance(user.id, 500, "Cross both tiers again");
      let bank = await client.getTimeBank(user.id);
      expect(bank.ledger.filter((row) => row.kind === "badge").map((row) => row.minutes).sort()).toEqual([15, 30]);
      expect(timeBankOccupiedMinutes(bank.ledger)).toBe(45);
      expect(timeBankTotals(bank.ledger, bank.grants).available).toBe(45);
      await fetch(`${url}/test/streak/${user.id}`, { method: "POST" });
      expect((await admin.collection("users").getOne(user.id)).streak_count).toBe(0);
      const goal = await admin.collection("savings_goals").create({ child: user.id, name: "Test goal", target: 501 });
      await parent.adjustBalance(user.id, 1, "Reach first goal");
      expect((await admin.collection("savings_goals").getOne(goal.id)).achieved).toBe(true);
      const chore = await parent.createChore({ household: hh(), name: "Badge chore", reward: 2,
        type: "oneoff", created_by: parent.currentUser!.id, active: true });
      const assignment = await parent.assignChore(chore.id, user.id);
      await client.markComplete(assignment.id);
      await parent.approveAssignment(assignment.id);
      const rows = await client.listEarnedBadges(user.id);
      expect(rows.find((row) => row.badge === "first_chore")).toMatchObject({ reward: 5 });
      expect(rows.find((row) => row.badge === "first_goal")).toBeUndefined();
      expect(await parent.getBalance(user.id)).toBe(508);
      bank = await client.getTimeBank(user.id);
      expect(bank.grants).toEqual([]);
      const redemption = await client.redeemSavedTime(15, "badge_reward_redemption", true);
      const after = await client.getTimeBank(user.id);
      const [trace] = grantTraces(after.ledger, after.grants.filter((grant) => grant.redemption === redemption.id));
      expect(trace?.sources[0]).toMatchObject({ minutes: 15, source: { kind: "badge" } });
    } finally {
      await admin.collection("households").update(hh(), { time_bank_cap_minutes: household.time_bank_cap_minutes });
    }
  });

  it("previews historical badges read-only and repairs them once with separate posting dates", async () => {
    const { user } = await badgeKid("historic-badges");
    const earnedAt = "2026-01-03T12:00:00.000Z";
    for (const badge of ["first_chore", "century", "half_k"]) {
      await admin.collection("earned_badges").create({ child: user.id, badge, earned_at: earnedAt });
    }
    const entries = ["first_chore", "century"].map((badge) => ({ child: user.id, badge, earned_at: earnedAt }));
    const path = "/api/badge-rewards/repair";
    const call = (mode: string, reviewed = entries) => admin.send(path, { method: "POST", body: { mode, entries: reviewed } });
    await expect(parent.pb.send(path, { method: "POST", body: { mode: "apply", entries } })).rejects.toThrow();
    const preview = await call("preview");
    expect(preview.entries.map((row: { status: string }) => row.status)).toEqual(["fits", "fits"]);
    expect(await parent.getBalance(user.id)).toBe(0);
    expect((await parent.getTimeBank(user.id)).ledger).toHaveLength(0);
    await expect(call("apply", [...entries, { child: user.id, badge: "half_k", earned_at: "2026-01-04T12:00:00.000Z" }])).rejects.toThrow();
    expect(await parent.getBalance(user.id)).toBe(0);
    const applied = await call("apply");
    expect(applied.entries.map((row: { status: string }) => row.status)).toEqual(["posted", "posted"]);
    for (const row of applied.entries) expect(new Date(row.posted_at).getTime()).toBeGreaterThan(new Date(earnedAt).getTime());
    const retry = await call("apply");
    expect(retry.entries.map((row: { status: string }) => row.status)).toEqual(["already posted", "already posted"]);
    expect(await parent.getBalance(user.id)).toBe(5);
    expect((await parent.getTimeBank(user.id)).ledger).toHaveLength(1);
    for (const row of (await parent.listEarnedBadges(user.id)).filter((row) => row.badge !== "half_k")) {
      expect(new Date(row.earned_at).toISOString()).toBe(earnedAt);
    }
  });

  /** Simulates a legacy stored choice: the API now coerces "use" to "bank", so write it directly. */
  const legacyUse = (id: string) => {
    const db = new DatabaseSync(join(root, "data/data.db"));
    db.exec("PRAGMA busy_timeout = 5000");
    db.prepare("UPDATE assignments SET time_choice = 'use' WHERE id = ?").run(id);
    db.close();
  };
  async function totals() {
    const bank = await kid.getTimeBank(child());
    return timeBankTotals(bank.ledger, bank.grants, bank.purchases);
  }
  async function earn(minutes: number, choice: "bank" | "use" = "bank", mode: "time" | "both" = "time") {
    const chore = await parent.createChore({ household: hh(), name: "Bank test chore", reward: mode === "both" ? 10 : 0,
      type: "oneoff", created_by: parent.currentUser!.id, active: true, pay_mode: mode, reward_minutes: minutes });
    const assignment = await parent.assignChore(chore.id, child());
    await kid.markComplete(assignment.id);
    if (choice === "use") legacyUse(assignment.id);
    await parent.approveAssignment(assignment.id);
    return assignment;
  }
  const tick = async (at?: string) => {
    const response = await fetch(`${url}/test/reconcile${at ? "?at=" + encodeURIComponent(at) : ""}`, { method: "POST" });
    expect(response.ok).toBe(true);
  };

  it("holds bedtime earnings through morning; delivers only the explicitly redeemed portion without charging Grit", async () => {
    await parent.pb.collection("users").update(child(), { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    await parent.pb.collection("households").update(hh(), { grant_timezone: "America/Los_Angeles", grant_weekday_window: "none", grant_weekend_window: "none", grant_expiry_days: 0 });
    const assignment = await earn(45);
    const balance = await kid.getBalance(child());
    expect((await totals()).available).toBe(45);
    expect((await parent.listBonusGrants(hh())).some((g) => g.assignment === assignment.id)).toBe(false);
    await tick("2099-11-05T04:00:00.000Z");
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "all", grant_weekend_window: "all" });
    await tick("2099-11-05T16:00:00.000Z");
    expect((await totals()).available).toBe(45);
    const request = await kid.redeemSavedTime(15, "morning_partial_redemption");
    await kid.redeemSavedTime(15, "morning_partial_redemption");
    expect((await totals()).available).toBe(30);
    const grant = (await parent.listBonusGrants(hh())).find((g) => g.redemption === request.id)!;
    expect(grant.minutes).toBe(15);
    expect(grant.grant_dispatch_started).toBe(true);
    let delivered = 0;
    await processFamilyLinkQueue(queue, async (job) => { delivered += job.seconds; return 0; }, true);
    await tick(); await tick();
    expect(delivered).toBe(900);
    expect((await totals()).available).toBe(30);
    expect(await kid.getBalance(child())).toBe(balance);
    const history = (await kid.getTimeBank(child())).ledger;
    expect(history.filter((r) => r.redemption === request.id).map((r) => r.kind).sort()).toEqual(["redeem", "reserve"]);
  });

  it("rejects forged amounts, keys, ownership, and sibling reads; parents can see their kids", async () => {
    for (const minutes of [0, -15, 5, 10, 16, 15.5, 135]) {
      await expect(kid.redeemSavedTime(minutes, "invalid_amount_key")).rejects.toThrow();
    }
    await expect(kid.redeemSavedTime(15, "short")).rejects.toThrow();
    await expect(parent.redeemSavedTime(15, "parent_cannot_spend")).rejects.toThrow();
    await expect(kid.pb.collection("time_ledger").create({ child: child(), kind: "earn", minutes: 900, event_key: "forged" })).rejects.toThrow();
    const sibling = new PaydirtClient(url);
    await sibling.login("child2@test.local", "password123");
    const ledger = (await parent.getTimeBank(child())).ledger;
    expect(ledger.length).toBeGreaterThan(0);
    await expect(sibling.pb.collection("time_ledger").getOne(ledger[0]!.id)).rejects.toThrow();
    expect((await sibling.pb.collection("time_ledger").getFullList()).length).toBe(0);
    const grant = (await parent.pb.collection("time_grants").getFullList())[0]!;
    await expect(sibling.pb.collection("time_grants").getOne(grant.id)).rejects.toThrow();
    await expect(kid.pb.collection("time_ledger").update(ledger[0]!.id, { minutes: 999 })).rejects.toThrow();
    await expect(parent.pb.collection("time_ledger").delete(ledger[0]!.id)).rejects.toThrow();
  });

  it("blocks sibling purchase-request reads used by the bank totals", async () => {
    await parent.adjustBalance(child(), 100, "Private request fixture");
    const request = await kid.submitScreenTimeRequest(child(), 15, 1);
    const sibling = new PaydirtClient(url);
    await sibling.login("child2@test.local", "password123");
    await expect(sibling.pb.collection("spend_requests").getOne(request.id)).rejects.toThrow();
    expect(await sibling.pb.collection("spend_requests").getFullList({ filter: sibling.pb.filter("child = {:c}", { c: child() }) })).toHaveLength(0);
    expect((await parent.pb.collection("spend_requests").getOne(request.id)).id).toBe(request.id);
    await parent.denySpendRequest(request.id, parent.currentUser!.id);
  });

  it("serializes concurrent debits, dedupes retries, and rejects reuse for a different amount", async () => {
    const before = (await totals()).available;
    const minutes = 45;
    expect(before).toBeGreaterThanOrEqual(minutes);
    expect(before).toBeLessThan(minutes * 2);
    const calls = await Promise.allSettled([
      kid.redeemSavedTime(minutes, "concurrent_bank_one"), kid.redeemSavedTime(minutes, "concurrent_bank_two"),
    ]);
    expect(calls.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect((await totals()).available).toBe(before - minutes);
    const success = calls.findIndex((r) => r.status === "fulfilled");
    const key = success === 0 ? "concurrent_bank_one" : "concurrent_bank_two";
    await kid.redeemSavedTime(minutes, key);
    await expect(kid.redeemSavedTime(15, key)).rejects.toThrow();
    expect((await totals()).available).toBe(before - minutes);
    await processFamilyLinkQueue(queue, async () => 0, true); await tick();
  });

  it("requires explicit after-hours queueing and never drains the rest", async () => {
    await earn(30, "bank", "both");
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "none", grant_weekend_window: "none" });
    const before = await totals();
    await expect(kid.redeemSavedTime(15, "after_hours_confirm")).rejects.toThrow();
    expect((await totals()).available).toBe(before.available);
    await kid.redeemSavedTime(15, "after_hours_confirm", true);
    expect((await totals()).available).toBe(before.available - 15);
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "all", grant_weekend_window: "all" });
    await tick(); await processFamilyLinkQueue(queue, async () => 0, true); await tick();
    expect((await totals()).available).toBe(before.available - 15);
  });

  it("cancels only unpublished queued reservations and releases once", async () => {
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "none", grant_weekend_window: "none" });
    const before = (await totals()).available;
    const request = await kid.redeemSavedTime(15, "cancel_unstarted_time", true);
    expect((await totals()).available).toBe(before - 15);
    await kid.cancelSavedTime(request.id); await kid.cancelSavedTime(request.id);
    expect((await totals()).available).toBe(before);
    expect((await kid.getTimeRedemption(request.id)).cancelled).toBe(true);
    await kid.redeemSavedTime(15, "cancel_unstarted_time", true);
    expect((await totals()).available).toBe(before);
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "all", grant_weekend_window: "all" });
    const queued = await kid.redeemSavedTime(15, "cannot_cancel_queued");
    await expect(kid.cancelSavedTime(queued.id)).rejects.toThrow();
    await processFamilyLinkQueue(queue, async () => 2, true); await tick();
    await expect(kid.cancelSavedTime(queued.id)).rejects.toThrow();
  });

  it("defaults to Bank, keeps sub-15 rewards saved, and snapshots partial pay exactly once", async () => {
    const before = (await totals()).available;
    await earn(10, "use");
    expect((await totals()).available).toBe(before + 10);
    const chore = await parent.createChore({ household: hh(), name: "Partial bank", reward: 20, type: "oneoff",
      created_by: parent.currentUser!.id, active: true, pay_mode: "both", reward_minutes: 30 });
    const assignment = await parent.assignChore(chore.id, child());
    await kid.markComplete(assignment.id);
    const decisions = await Promise.allSettled([parent.approveAssignment(assignment.id, 50), parent.approveAssignment(assignment.id, 50)]);
    expect(decisions.some((r) => r.status === "fulfilled")).toBe(true);
    const ledger = (await kid.getTimeBank(child())).ledger.filter((r) => r.assignment === assignment.id);
    expect(ledger).toHaveLength(1); expect(ledger[0]!.minutes).toBe(15);
    await parent.updateChore(chore.id, { reward_minutes: 60 });
    expect((await kid.getTimeBank(child())).ledger.find((r) => r.id === ledger[0]!.id)?.minutes).toBe(15);
    await expect(parent.pb.collection("assignments").update(assignment.id, { status: "assigned" })).rejects.toThrow();
    const rejected = await parent.assignChore(chore.id, child());
    await kid.markComplete(rejected.id); await parent.rejectAssignment(rejected.id);
    expect((await kid.getTimeBank(child())).ledger.some((r) => r.assignment === rejected.id)).toBe(false);
  });
  it("banks the minutes even when an old client submits time_choice 'use'", async () => {
    const chore = await parent.createChore({ household: hh(), name: "Old APK dialog", reward: 0, type: "oneoff",
      created_by: parent.currentUser!.id, active: true, pay_mode: "time", reward_minutes: 30 });
    const a = await parent.assignChore(chore.id, child());
    await kid.markComplete(a.id, undefined, "use");
    expect((await parent.pb.collection("assignments").getOne(a.id)).time_choice).toBe("bank");
    await parent.approveAssignment(a.id);
    const bank = await kid.getTimeBank(child());
    expect(bank.ledger.some((r) => r.assignment === a.id && r.kind === "earn" && r.minutes === 30)).toBe(true);
    expect(bank.grants.some((g) => g.assignment === a.id)).toBe(false);
  });
  it("rolls approval, earnings, reservation and outbox back together on failure", async () => {
    const chore = await parent.createChore({ household: hh(), name: "Atomic bank rollback", reward: 0, type: "oneoff",
      created_by: parent.currentUser!.id, active: true, pay_mode: "time", reward_minutes: 30 });
    const a = await parent.assignChore(chore.id, child());
    await kid.markComplete(a.id); legacyUse(a.id);
    const before = readdirSync(join(queue, "pending")).sort();
    const response = await fetch(`${url}/test/rollback/${a.id}`, { method: "POST" });
    expect(response.status).toBe(400);
    expect((await parent.pb.collection("assignments").getOne(a.id)).status).toBe("completed");
    expect((await kid.getTimeBank(child())).ledger.some((r) => r.assignment === a.id)).toBe(false);
    expect(await parent.pb.collection("time_grants").getFullList({ filter: parent.pb.filter("assignment = {:a}", { a: a.id }) })).toHaveLength(0);
    expect(readdirSync(join(queue, "pending")).sort()).toEqual(before);
  });

  it("preserves legacy queued grants without silently converting them into held earnings", async () => {
    const before = await totals();
    const response = await fetch(`${url}/test/legacy-time`, { method: "POST" });
    const legacy = await response.json() as { id: string };
    expect((await totals()).available).toBe(before.available);
    expect((await totals()).queued).toBe(before.queued + 10);
    await tick();
    let seconds = 0;
    await processFamilyLinkQueue(queue, async (job) => { if (job.id === legacy.id) seconds += job.seconds; return 0; }, true);
    await tick();
    expect(seconds).toBe(600);
    expect((await totals()).available).toBe(before.available);
  });

  it("coalesces parent and kid realtime bursts without losing the latest bank totals", async () => {
    let parentEvents = 0, kidEvents = 0;
    let parentReads = 0, kidReads = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let parentBank: Awaited<ReturnType<PaydirtClient["getTimeBank"]>>;
    let kidBank: typeof parentBank;
    const refreshParent = createRefreshQueue(async () => {
      parentReads++;
      parentBank = await parent.getTimeBank(child());
      await gate;
    });
    const refreshKid = createRefreshQueue(async () => {
      kidReads++;
      kidBank = await kid.getTimeBank(child());
      await gate;
    });
    const stopParent = await parent.subscribeToDashboardUpdates(hh(), () => { parentEvents++; void refreshParent(); });
    const stopKid = await kid.subscribeToKidUpdates(child(), () => { kidEvents++; void refreshKid(); });
    const initial = Promise.all([refreshParent(), refreshKid()]);
    try {
      // Hold the first reads open while real approval hooks publish multiple events.
      for (let i = 0; i < 50 && (!parentReads || !kidReads); i++) await new Promise((done) => setTimeout(done, 10));
      await earn(15);
      for (let i = 0; i < 50 && (!parentEvents || !kidEvents); i++) await new Promise((done) => setTimeout(done, 20));
      expect(parentEvents).toBeGreaterThan(0); expect(kidEvents).toBeGreaterThan(0);
      // Manual completion refreshes share the same queue as realtime events.
      const completed = Promise.all([refreshParent(), refreshKid()]);
      expect(parentReads).toBe(1); expect(kidReads).toBe(1);
      release();
      await Promise.all([initial, completed]);
      expect(parentReads).toBe(2); expect(kidReads).toBe(2);
      const own = await totals();
      expect(timeBankTotals(parentBank!.ledger, parentBank!.grants, parentBank!.purchases)).toEqual(own);
      expect(timeBankTotals(kidBank!.ledger, kidBank!.grants, kidBank!.purchases)).toEqual(own);
    } finally {
      stopParent(); stopKid(); release();
      await initial;
    }
  });

  it("deducts only available saved minutes and retries the same adjustment once", async () => {
    await earn(25);
    const before = (await totals()).available;
    await expect(parent.deductSavedTime(child(), before + 1, "Too much", "time_deduct_overdraw")).rejects.toMatchObject({ status: 400 });
    await expect(kid.deductSavedTime(child(), 5, "Not a parent", "time_deduct_child")).rejects.toMatchObject({ status: 403 });
    await parent.deductSavedTime(child(), 7, "Correct saved time", "time_deduct_retry");
    await parent.deductSavedTime(child(), 7, "Correct saved time", "time_deduct_retry");
    expect((await totals()).available).toBe(before - 7);
    expect((await kid.getTimeBank(child())).ledger.filter((row) => row.reason === "Correct saved time")).toMatchObject([{ kind: "deduct", minutes: 7 }]);
  });

  it("gives Kudos with optional rewards and credits a retried combined award once", async () => {
    const fresh = await admin.collection("users").create({ email: "optional-kudos@test.local", password: "password123", passwordConfirm: "password123",
      verified: true, role: "child", display_name: "Optional Kudos", household: hh() });
    const before = await parent.getBalance(fresh.id);
    await parent.giveKudos(fresh.id, 0, "Nice work");
    expect(await parent.getBalance(fresh.id)).toBe(before);
    const time = await parent.giveKudos(fresh.id, 0, "Time reward", 5, "kudos_time_only");
    const both = await parent.giveKudos(fresh.id, 4, "Two rewards", 10, "kudos_both_retry");
    expect((await parent.giveKudos(fresh.id, 4, "Two rewards", 10, "kudos_both_retry")).id).toBe(both.id);
    expect(await parent.getBalance(fresh.id)).toBe(before + 4);
    expect(await parent.listKudosForChild(fresh.id)).toHaveLength(3);
    expect(time.minutes).toBe(5);
    expect((await parent.listBonusGrants(hh())).filter((row) => row.child === fresh.id)).toHaveLength(2);
    const parentId = parent.currentUser!.id;
    await parent.updateHousehold(hh(), { direct_time_bonus_excluded: [parentId] });
    try {
      await expect(parent.giveKudos(fresh.id, 2, "Unavailable time reward", 5, "kudos_disabled_time")).rejects.toMatchObject({ status: 403 });
      await expect(parent.deductSavedTime(child(), 1, "Unavailable time adjustment", "time_disabled_remove")).rejects.toMatchObject({ status: 403 });
      expect(await parent.getBalance(fresh.id)).toBe(before + 4);
      expect(await parent.listKudosForChild(fresh.id)).toHaveLength(3);
    } finally {
      await parent.updateHousehold(hh(), { direct_time_bonus_excluded: [] });
    }
  });

  it("blocks direct bonus time for excluded parents and allows it after re-enabling", async () => {
    const coParent = new PaydirtClient(url);
    await coParent.login("parent2@test.local", "password123");
    const excluded = coParent.currentUser!.id;
    await parent.updateHousehold(hh(), { direct_time_bonus_excluded: [excluded] });
    try {
      await expect(coParent.giveBonusMinutes(child(), 5, "Excluded parent", "excluded_parent_test")).rejects.toMatchObject({ status: 403 });
      const allowed = await parent.giveBonusMinutes(child(), 5, "Allowed parent", "allowed_parent_test");
      expect(allowed.given_by).toBe(parent.currentUser!.id);
    } finally {
      await parent.updateHousehold(hh(), { direct_time_bonus_excluded: [] });
    }
    const restored = await coParent.giveBonusMinutes(child(), 5, "Re-enabled parent", "enabled_parent_test");
    expect(restored.given_by).toBe(excluded);
  });

  it("does not treat standalone parent bonuses as chore-earning streak days", async () => {
    const fresh = await admin.collection("users").create({ email: "bonus-streak@test.local", password: "password123", passwordConfirm: "password123",
      verified: true, role: "child", display_name: "Bonus streak", household: hh() });
    await parent.giveBonusMinutes(fresh.id, 15, "Not a chore", "bonus_is_not_a_chore");
    expect((await fetch(`${url}/test/streak/${fresh.id}`, { method: "POST" })).ok).toBe(true);
    expect((await parent.pb.collection("users").getOne(fresh.id)).streak_count).toBe(0);
  });

  it("counts delayed Grit and time approvals on their household submission days", async () => {
    const household = admin.collection("households");
    const original = await household.getOne(hh());
    await household.update(hh(), { grant_timezone: "Pacific/Kiritimati" });
    const fresh = await admin.collection("users").create({ email: "late-streak@test.local", password: "password123", passwordConfirm: "password123",
      verified: true, role: "child", display_name: "Late approval streak", household: hh() });
    const submitter = new PaydirtClient(url);
    await submitter.login("late-streak@test.local", "password123");
    const db = new DatabaseSync(join(root, "data/data.db"));
    try {
      const today = new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
      const dayBefore = (days: number) => new Date(Date.parse(today) - days * 86400_000).toISOString().slice(0, 10);
      for (const [daysAgo, payMode] of [[2, "bucks"], [1, "time"]] as const) {
        const chore = await parent.createChore({ household: hh(), name: "Late approval chore", reward: payMode === "bucks" ? 10 : 0,
          type: "oneoff", created_by: parent.currentUser!.id, active: true, pay_mode: payMode, reward_minutes: payMode === "time" ? 15 : 0 });
        const assignment = await parent.assignChore(chore.id, fresh.id);
        const beforeSubmit = Date.now();
        const submitted = await submitter.pb.collection("assignments").update(assignment.id, {
          status: "completed", time_choice: "bank", completed_at: "2099-01-01T00:00:00.000Z",
        });
        const submittedAt = Date.parse(submitted.completed_at.replace(" ", "T"));
        expect(submittedAt).toBeGreaterThanOrEqual(beforeSubmit);
        expect(submittedAt).toBeLessThanOrEqual(Date.now());
        // 00:01 in Kiritimati is still the previous day in UTC.
        db.prepare("UPDATE assignments SET completed_at = ? WHERE id = ?").run(`${dayBefore(daysAgo + 1)} 10:01:00.000Z`, assignment.id);
        await parent.approveAssignment(assignment.id);
      }
      expect((await parent.pb.collection("users").getOne(fresh.id)).streak_count).toBe(2);
      expect(await parent.listStreakHistory(fresh.id)).toEqual([
        expect.objectContaining({ first_day: dayBefore(2), last_day: dayBefore(1), days: 2 }),
      ]);
    } finally {
      db.close();
      await household.update(hh(), { grant_timezone: original.grant_timezone });
    }
  });

  it("records a streak once and retains its milestone badge and history after a break", async () => {
    const fresh = await admin.collection("users").create({ email: "history-streak@test.local", password: "password123", passwordConfirm: "password123",
      verified: true, role: "child", display_name: "History streak", household: hh() });
    const ledger = admin.collection("currency_transactions");
    const db = new DatabaseSync(join(root, "data/data.db"));
    try {
      const update = db.prepare("UPDATE currency_transactions SET created = ?, type = 'earn' WHERE id = ?");
      const ids = [];
      for (const daysAgo of [2, 1, 0]) {
        const row = await ledger.create({ user: fresh.id, type: "manual_adjustment", amount: 1, reason: "Streak fixture" });
        ids.push(row.id);
        const day = new Date(Date.now() - daysAgo * 86400_000).toISOString();
        update.run(day.replace("T", " "), row.id);
      }
      expect((await fetch(`${url}/test/streak/${fresh.id}`, { method: "POST" })).ok).toBe(true);
      expect((await fetch(`${url}/test/streak/${fresh.id}`, { method: "POST" })).ok).toBe(true);
      const history = await parent.listStreakHistory(fresh.id);
      expect(history).toHaveLength(1);
      expect(history[0]).toMatchObject({ days: 3, milestones: { 3: { amount: 5, currency: expect.any(String) } } });
      expect((await parent.listEarnedBadges(fresh.id)).find((row) => row.badge === "streak_3")?.reward).toBe(5);
      expect(await kid.listStreakHistory(fresh.id)).toEqual([]);
      for (const id of ids) update.run("2000-01-01 12:00:00.000Z", id);
      expect((await fetch(`${url}/test/streak/${fresh.id}`, { method: "POST" })).ok).toBe(true);
      expect((await parent.pb.collection("users").getOne(fresh.id)).streak_count).toBe(0);
      expect(await parent.listStreakHistory(fresh.id)).toEqual(history);
      expect(await parent.listEarnedBadges(fresh.id)).toEqual(expect.arrayContaining([expect.objectContaining({ badge: "streak_3" })]));
    } finally {
      db.close();
    }
  });

  it("never releases manual-review reservations while a parent confirms delivery", async () => {
    await parent.pb.collection("users").update(child(), { fl_child_id: "", fl_device_id: "" });
    const before = (await totals()).available;
    const request = await kid.redeemSavedTime(15, "cancel_vs_parent_confirm");
    const grant = (await kid.getTimeBank(child())).grants.find((g) => g.redemption === request.id)!;
    const outcomes = await Promise.allSettled([kid.cancelSavedTime(request.id), parent.confirmBonusGrant(grant.id)]);
    expect(outcomes.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const result = await parent.pb.collection("time_grants").getOne(grant.id);
    const history = (await kid.getTimeBank(child())).ledger.filter((r) => r.redemption === request.id && r.kind !== "reserve");
    expect(history).toHaveLength(1);
    expect(history[0]!.kind).toBe(result.grant_status === "cancelled" ? "release" : "redeem");
    expect((await totals()).available).toBe(result.grant_status === "cancelled" ? before : before - 15);
  });

  it("serializes first publication against cancellation before a window opens", async () => {
    await parent.pb.collection("users").update(child(), { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "none", grant_weekend_window: "none" });
    const before = (await totals()).available;
    const request = await kid.redeemSavedTime(15, "publication_vs_cancel", true);
    const grant = (await kid.getTimeBank(child())).grants.find((g) => g.redemption === request.id)!;
    expect(grant.grant_dispatch_started).toBe(false);
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "all", grant_weekend_window: "all" });
    await Promise.allSettled([tick(), kid.cancelSavedTime(request.id)]);
    const result = await parent.pb.collection("time_grants").getOne(grant.id);
    if (result.grant_status === "cancelled") {
      expect(readdirSync(join(queue, "pending"))).not.toContain(`${grant.id}.json`);
      expect((await totals()).available).toBe(before);
    } else {
      expect(result.grant_dispatch_started).toBe(true);
      expect((await totals()).available).toBe(before - 15);
      await expect(kid.cancelSavedTime(request.id)).rejects.toThrow();
    }
  });

  it.each([75, 120])("retries an original pre-cap %s-minute redemption without reserving or delivering again", async (minutes) => {
    await earn(120);
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "none", grant_weekend_window: "none" });
    const before = (await totals()).available;
    const key = `legacy_${minutes}_redemption_key`;
    const request = await kid.redeemSavedTime(60, key, true);
    // Reconstruct a pre-cap record only inside this disposable database.
    const db = new DatabaseSync(join(root, "data/data.db"));
    try {
      db.exec("BEGIN");
      db.prepare("UPDATE time_redemptions SET minutes = ? WHERE id = ?").run(minutes, request.id);
      db.prepare("UPDATE time_grants SET minutes = ? WHERE redemption = ?").run(minutes, request.id);
      db.prepare("UPDATE time_ledger SET minutes = ? WHERE redemption = ? AND kind = 'reserve'").run(minutes, request.id);
      db.exec("COMMIT");
    } finally { db.close(); }
    const original = (await kid.getTimeBank(child())).grants.find((g) => g.redemption === request.id)!;
    expect(await kid.redeemSavedTime(minutes, key, true)).toEqual(request);
    expect(await kid.redeemSavedTime(minutes, key, true)).toEqual(request);
    await expect(kid.redeemSavedTime(minutes, `new_${minutes}_request_key`, true)).rejects.toThrow();
    await expect(kid.redeemSavedTime(60, key, true)).rejects.toThrow();
    const after = await kid.getTimeBank(child());
    expect(timeBankTotals(after.ledger, after.grants, after.purchases).available).toBe(before - minutes);
    expect(after.grants.filter((g) => g.redemption === request.id).map((g) => g.id)).toEqual([original.id]);
    expect(after.ledger.filter((r) => r.redemption === request.id && r.kind === "reserve")).toHaveLength(1);
    expect(after.ledger.filter((r) => r.redemption === request.id && r.kind === "redeem")).toHaveLength(0);
    expect((existsSync(join(queue, "pending")) ? readdirSync(join(queue, "pending")) : []).filter((file) => file.startsWith(original.id))).toHaveLength(0);
  });

  it("limits each new redemption to one hour without losing excess earnings", async () => {
    await earn(120);
    const before = (await totals()).available;
    await expect(kid.redeemSavedTime(75, "over_one_hour_limit", true)).rejects.toThrow();
    expect((await totals()).available).toBe(before);
    await kid.redeemSavedTime(60, "one_hour_redemption", true);
    expect((await totals()).available).toBe(before - 60);
    const assignment = await earn(120, "use");
    const bank = await kid.getTimeBank(child());
    expect(bank.grants.find((g) => g.assignment === assignment.id)?.minutes).toBe(60);
    expect((await totals()).available).toBe(before);
  });

  it("links a redemption and returned minutes to the original approval occurrence", async () => {
    await parent.pb.collection("users").update(child(), { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    await parent.pb.collection("households").update(hh(), { grant_weekday_window: "none", grant_weekend_window: "none" });
    const before = await parent.getTimeBank(child());
    const assignment = await earn(30);
    const { id } = await kid.redeemSavedTime(15, `trace-${Date.now()}`, true);
    const [basic, bank] = await Promise.all([parent.getTimeBank(child()), parent.getTimeBank(child(), true)]);
    expect(basic.ledger.map((row) => row.id)).toEqual(bank.ledger.map((row) => row.id));
    const trace = grantTraces(bank.ledger, bank.grants).find((entry) => entry.grant.redemption === id)!;
    const approval = bank.ledger.find((row) => row.assignment === assignment.id)!;
    expect(approval.expand?.assignment?.expand?.chore?.name).toBe("Bank test chore");
    expect(trace.events.map((row) => row.kind)).toEqual(["reserve"]);
    expect(trace.sources.reduce((total, part) => total + part.minutes, 0)).toBe(15);
    expect(grantTraceLines(trace).join(" ")).toContain("Occurrence");
    await kid.cancelSavedTime(id);
    const after = await parent.getTimeBank(child(), true);
    const returned = grantTraces(after.ledger, after.grants).find((entry) => entry.grant.redemption === id)!;
    expect(returned.events.map((row) => row.kind)).toEqual(["reserve", "release"]);
    expect(returned.sources).toEqual(trace.sources);
    expect(timeBankTotals(after.ledger, after.grants).available).toBe(timeBankTotals(before.ledger, before.grants).available + 30);
  });

  it("caps chore earnings and holds space for cancelable redemptions", async () => {
    const snapshot = await kid.getTimeBank(child());
    const occupied = timeBankOccupiedMinutes(snapshot.ledger);
    const limit = Math.max(15, occupied + 20);
    expect(snapshot.limit).toBe(1440);
    await expect(parent.updateHousehold(hh(), { time_bank_cap_minutes: 14 })).rejects.toThrow();
    await parent.updateHousehold(hh(), { time_bank_cap_minutes: limit, grant_weekday_window: "none", grant_weekend_window: "none" });
    await parent.pb.collection("users").update(child(), { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    const clipped = await earn(45);
    expect((await kid.getTimeBank(child())).ledger.find((row) => row.assignment === clipped.id)).toMatchObject({ kind: "earn", minutes: 20, capped_minutes: 25 });
    const request = await kid.redeemSavedTime(15, "bank_cap_cancelable", true);
    const atCap = await earn(30);
    await kid.cancelSavedTime(request.id);
    const bank = await kid.getTimeBank(child());
    expect(bank.ledger.find((row) => row.assignment === atCap.id)).toMatchObject({ kind: "earn", minutes: 0, capped_minutes: 30 });
    expect((await totals()).available).toBe(timeBankTotals(snapshot.ledger, snapshot.grants, snapshot.purchases).available + 20);
    expect(bank.limit).toBe(limit);

    await parent.pb.collection("users").update(child(), { fl_child_id: "", fl_device_id: "" });
    const delivery = await kid.redeemSavedTime(15, "bank_cap_delivery", true);
    const grant = (await kid.getTimeBank(child())).grants.find((row) => row.redemption === delivery.id)!;
    expect(grant.grant_status).toBe("manual");
    await parent.confirmBonusGrant(grant.id);
    const reopened = await earn(30);
    const after = await kid.getTimeBank(child());
    expect(after.ledger.find((row) => row.assignment === reopened.id)).toMatchObject({ minutes: 15, capped_minutes: 15 });
  });

  it("refuses rollback when it would destroy a populated saved-minute ledger", async () => {
    const exit = new Promise<void>((done) => server!.once("exit", () => done()));
    server!.kill(); await exit;
    const binary = join(repo, "pocketbase/pocketbase");
    const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
    expect(() => execFileSync(binary, ["migrate", "down", rollbackCount(repo, 1717000066), ...args], { input: "y\n", stdio: "pipe" })).toThrow(/Preserve qualified savings goals/);
    const goalBadgeDb = new DatabaseSync(join(root, "data/data.db"));
    try { goalBadgeDb.exec("DELETE FROM goal_badge_completions"); } finally { goalBadgeDb.close(); }
    expect(() => execFileSync(binary, ["migrate", "down", rollbackCount(repo, 1717000062), ...args], { input: "y\n", stdio: "pipe" })).toThrow(/Preserve badge rewards/);
    const badgesDb = new DatabaseSync(join(root, "data/data.db"));
    try { removeBadgePayoutFixtures(badgesDb); } finally { badgesDb.close(); }
    expect(() => execFileSync(binary, ["migrate", "down", rollbackCount(repo, 1717000061), ...args], { input: "y\n", stdio: "pipe" })).toThrow(/Preserve recorded awards and time deductions/);
    const fixture = new DatabaseSync(join(root, "data/data.db"));
    try {
      // Remove fixtures protected by newer migrations so the older safeguard can be tested.
      fixture.prepare("DELETE FROM time_ledger WHERE kind = 'deduct'").run();
      fixture.prepare("DELETE FROM time_grants WHERE related_kudos != ''").run();
      fixture.prepare("DELETE FROM kudos WHERE bucks < 1 OR minutes > 0").run();
      fixture.prepare("DELETE FROM chore_messages").run();
      // Remove the cap-specific fixture so this test reaches the older ledger migration.
      fixture.prepare("DELETE FROM time_ledger WHERE capped_minutes > 0").run();
      fixture.prepare("UPDATE currency_transactions SET capped_amount = 0 WHERE capped_amount > 0").run();
    } finally { fixture.close(); }
    execFileSync(binary, ["migrate", "down", rollbackCount(repo, 1717000045), "--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")], { input: "y\n", stdio: ["pipe", "ignore", "ignore"] });
    expect(() => execFileSync(binary, ["migrate", "down", "1", "--dir", join(root, "data"),
      "--migrationsDir", join(repo, "pocketbase/pb_migrations")], { input: "y\n", stdio: ["pipe", "ignore", "ignore"] })).toThrow();
  });

});
