import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PaydirtClient } from "./client";
import { Collections } from "./collections";
import { goalProgressTarget, previewGoalTarget } from "./goalTarget";
import { cleanupChores } from "./integration.cleanup";
import { completionFormWithPhoto } from "./integration.fixtures";
import type { User } from "./types";
import { DatabaseSync } from "node:sqlite";
import { localDateKey, localDateInstant } from "./dates";

// Live tests for the Phase 1 / 1.5 features: rejected-chore resubmission,
// races, savings goals, streaks, proposals, swaps, and the cron trigger
// endpoints. Same prerequisites as the other *.integration.test.ts files.

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PW = "password123";
const ADMIN_EMAIL = process.env.PB_ADMIN_EMAIL ?? "admin@paydirt.local";
const ADMIN_PASSWORD = process.env.PB_ADMIN_PASSWORD ?? "password123";

describe("Phase 1 features (live)", () => {
  let parent: PaydirtClient;
  let kid1: PaydirtClient; // child1
  let kid2: PaydirtClient; // child2
  let kid1User: User;
  let kid2User: User;
  let householdId: string;
  const createdChores: string[] = [];

  beforeAll(async () => {
    parent = new PaydirtClient(PB_URL);
    kid1 = new PaydirtClient(PB_URL);
    kid2 = new PaydirtClient(PB_URL);
    await parent.login("parent1@test.local", PW);
    kid1User = await kid1.login("child1@test.local", PW);
    kid2User = await kid2.login("child2@test.local", PW);
    householdId = parent.currentUser!.household;
  });

  afterAll(async () => {
    await cleanupChores(createdChores);
  });

  async function newChore(name: string, extra: object = {}) {
    const chore = await parent.createChore({
      household: householdId,
      name,
      reward: 5,
      type: "oneoff",
      created_by: parent.currentUser!.id,
      active: true,
      ...extra,
    });
    createdChores.push(chore.id);
    return chore;
  }

  function yesterdayEvening(): Date {
    const day = new Date(`${localDateKey(new Date())}T12:00:00Z`);
    day.setUTCDate(day.getUTCDate() - 1);
    return new Date(localDateInstant(`${day.toISOString().slice(0, 10)}T23:30`));
  }

  it("rejected chores: kid can reply; resubmission demands a fresh photo", async () => {
    const chore = await newChore("Resubmit test chore");
    const assignment = await parent.assignChore(chore.id, kid2User.id);
    await kid2.markComplete(assignment.id);
    await parent.rejectAssignment(assignment.id, "The corners are still dusty");

    // Kid replies without changing status — parents get notified by the hook
    const replied = await kid2.respondToRejection(assignment.id, "I'll get the corners!");
    expect(replied.kid_response).toBe("I'll get the corners!");
    expect(replied.status).toBe("rejected");

    // Resubmitting without a NEW photo is blocked, even though this chore
    // doesn't normally require one
    await expect(kid2.markComplete(assignment.id)).rejects.toThrow();

    // With a fresh photo it goes back to the approval queue
    const resubmitted = await kid2.pb
      .collection(Collections.Assignments)
      .update(assignment.id, completionFormWithPhoto());
    expect(resubmitted.status).toBe("completed");
    expect(resubmitted.photo).toBeTruthy();
  });

  it("race: first approval wins, remaining assignments close and lock", async () => {
    const chore = await newChore("Race test chore", { race: true });
    const racers = await parent.startRace(chore.id, [kid1User.id, kid2User.id]);
    expect(racers).toHaveLength(2);
    const [a1, a2] = racers as [typeof racers[0], typeof racers[0]];

    await kid1.markComplete(a1.id);
    await kid2.markComplete(a2.id);

    const startBalance2 = await parent.getBalance(kid2User.id);
    await parent.approveAssignment(a1.id);

    // Loser's assignment was closed by the race hook, and they earned nothing
    const closed = await parent.pb.collection(Collections.Assignments).getOne(a2.id);
    expect(closed.status).toBe("closed");
    expect(await parent.getBalance(kid2User.id)).toBe(startBalance2);

    // ...and they can't reopen it
    await expect(kid2.markComplete(a2.id)).rejects.toThrow();

    // Restore kid1's balance (records removed in afterAll)
    await parent.undoApproval(a1.id);
  });

  it("needs_help: flagging an assignment notifies parents (inbox copy)", async () => {
    const chore = await newChore(`Needs help test ${Date.now()}`);
    const assignment = await parent.assignChore(chore.id, kid2User.id);
    await kid2.pb.collection(Collections.Assignments).update(assignment.id, { needs_help: true });

    const items = await parent.listInbox(parent.currentUser!.id);
    expect(items.some((i) => i.title.includes("needs help") && i.body === chore.name)).toBe(true);
  });

  it("broadcast: notifies the other parents, not the sender twice", async () => {
    const parent2 = new PaydirtClient(PB_URL);
    await parent2.login("parent2@test.local", PW);
    const msg = `broadcast parents ${Date.now()}`;
    await parent.sendBroadcast(householdId, parent.currentUser!.id, msg);

    const other = await parent2.listInbox(parent2.currentUser!.id);
    expect(other.some((i) => i.body === msg && i.type === "broadcast")).toBe(true);
    const own = (await parent.listInbox(parent.currentUser!.id)).filter((i) => i.body === msg);
    expect(own.map((i) => i.type)).toEqual(["broadcast_sent"]);
  });

  it("notify-test: logs an inbox item for the caller; requires auth", async () => {
    const res = await kid2.sendTestNotification();
    expect(typeof res.sent).toBe("boolean");
    const items = await kid2.listInbox(kid2User.id);
    expect(items.some((i) => i.type === "test")).toBe(true);
    await expect(new PaydirtClient(PB_URL).sendTestNotification()).rejects.toThrow();
  });

  it("savings goals: achieved when the balance crosses the target; kid-owned", async () => {
    const balance = await parent.getBalance(kid2User.id);
    const goal = await kid2.createGoal(kid2User.id, "Test goal", balance + 3);
    expect(goal.achieved).toBe(false);

    // Kids can't create goals for siblings
    await expect(kid2.createGoal(kid1User.id, "Nope", 10)).rejects.toThrow();

    // Crossing the target flips it to achieved (hook on the ledger entry)
    await parent.adjustBalance(kid2User.id, 3, "goal test bonus");
    const achieved = await kid2.pb
      .collection(Collections.SavingsGoals)
      .getOne(goal.id);
    expect(achieved.achieved).toBe(true);

    // Cleanup: kid deletes their own goal; restore balance
    await kid2.deleteGoal(goal.id);
    await parent.adjustBalance(kid2User.id, -3, "goal test cleanup");
  });

  it("locks goal dollars across rate changes and uses the current Grit requirement for achievement", async () => {
    const users = parent.pb.collection(Collections.Users);
    const goals = kid2.pb.collection(Collections.SavingsGoals);
    const original = await users.getOne<User>(kid2User.id);
    const balance = await parent.getBalance(kid2User.id);
    const dollars = Math.max(10, Math.ceil(balance / 10) + 1);
    let goalId: string | undefined;
    let credited = 0;
    try {
      await users.update(kid2User.id, { goods_rate: 10 });
      const preview = previewGoalTarget(dollars, "dollars", 10)!;
      const goal = await kid2.createGoal(kid2User.id, "Locked goal", preview);
      goalId = goal.id;
      expect(goal).toMatchObject({ target: dollars * 10, target_dollars: dollars.toFixed(2), achieved: false });

      await users.update(kid2User.id, { goods_rate: 12 });
      const renamed = await kid2.updateGoal(goal.id, "Renamed goal", "");
      expect(renamed).toMatchObject({ target: dollars * 10, target_dollars: dollars.toFixed(2), achieved: false });
      expect(goalProgressTarget(renamed, 12)).toBe(dollars * 12);
      await expect(kid2.updateGoal(goal.id, "Stale preview", "", preview)).rejects.toThrow();

      credited = dollars * 10 - balance;
      await parent.adjustBalance(kid2User.id, credited, "Reach the old goal target");
      expect(await goals.getOne(goal.id)).toMatchObject({ achieved: false });
      await parent.adjustBalance(kid2User.id, dollars * 2, "Reach the current goal target");
      credited += dollars * 2;
      expect(await goals.getOne(goal.id)).toMatchObject({ target_dollars: dollars.toFixed(2), achieved: true });

      const retarget = previewGoalTarget(dollars * 12 + 12, "grit", 12)!;
      const updated = await kid2.updateGoal(goal.id, "Bigger goal", "New target", retarget);
      expect(updated).toMatchObject({ target: dollars * 12 + 12, target_dollars: (dollars + 1).toFixed(2), achieved: false });
    } finally {
      if (goalId) await kid2.deleteGoal(goalId);
      if (credited) await parent.adjustBalance(kid2User.id, -credited, "Locked goal test cleanup");
      await users.update(kid2User.id, { goods_rate: original.goods_rate ?? 0 });
    }
  });

  it("keeps the Grit target of an older goal when renamed", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    const goal = await admin.pb.collection(Collections.SavingsGoals).create({ child: kid2User.id, name: "Legacy goal", target: 80 });
    try {
      const renamed = await kid2.updateGoal(goal.id, "Renamed legacy goal", "");
      expect(renamed).toMatchObject({ target: 80, target_dollars: "" });
      expect(goalProgressTarget(renamed, 12)).toBe(80);
    } finally {
      await kid2.deleteGoal(goal.id);
    }
  });

  it("streaks: an approved chore today registers a streak", async () => {
    const chore = await newChore("Streak test chore");
    const assignment = await parent.assignChore(chore.id, kid2User.id);
    await kid2.markComplete(assignment.id);
    await parent.approveAssignment(assignment.id);

    const me = await kid2.pb.collection(Collections.Users).getOne<User>(kid2User.id);
    expect(me.streak_count ?? 0).toBeGreaterThanOrEqual(1);

    await parent.undoApproval(assignment.id);
  });

  it("proposals: kid pitches, parent approves at a chosen reward", async () => {
    const proposal = await kid2.proposeChore(householdId, kid2User.id, "Wash the car", 50);
    expect(proposal.status).toBe("pending");

    // Kids can't resolve proposals
    await expect(kid2.declineProposal(proposal.id, kid2User.id)).rejects.toThrow();

    // Parent approves at a negotiated reward → chore created + assigned to kid
    const chore = await parent.approveProposal(proposal, parent.currentUser!.id, 30);
    createdChores.push(chore.id);
    expect(chore.reward).toBe(30);
    const mine = await kid2.listActiveAssignmentsForChild(kid2User.id);
    expect(mine.some((a) => a.chore === chore.id)).toBe(true);

    // Proposal records are parent-deletable; tidy up
    await parent.pb.collection(Collections.ChoreProposals).delete(proposal.id);
  });

  it("swaps: target sibling can accept (take over) or be the only decliner", async () => {
    const chore = await newChore("Swap test chore");
    const assignment = await parent.assignChore(chore.id, kid2User.id);

    // Swap target must be a sibling — not a parent
    await expect(kid2.offerSwap(assignment.id, parent.currentUser!.id)).rejects.toThrow();

    await kid2.offerSwap(assignment.id, kid1User.id);

    // The offer shows up for kid1
    const incoming = await kid1.listIncomingSwaps(kid1User.id);
    const offer = incoming.find((a) => a.id === assignment.id);
    expect(offer).toBeDefined();

    // kid1 takes it over
    const accepted = await kid1.respondToSwap(offer!, kid1User.id, true);
    expect(accepted.child).toBe(kid1User.id);
    expect(accepted.swap_to).toBe("");
  });

  it("cron jobs run via the superuser trigger endpoints", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    for (const job of ["tick", "daily", "digest"]) {
      const res = await admin.pb.send(`/api/paydirt/cron/${job}`, { method: "POST" });
      expect(res.ran).toBe(job);
    }
    // ...and they're locked down for everyone else
    await expect(
      parent.pb.send("/api/paydirt/cron/tick", { method: "POST" }),
    ).rejects.toThrow();
  });

  it.skipIf(!process.env.PB_TEST_DB)("recurring chore auto-assignment: daily cron re-creates after approval", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);

    // Create a recurring chore and give kid1 the first assignment
    const chore = await newChore("Take out trash", { type: "recurring", cadence: "daily" });
    const first = await parent.assignChore(chore.id, kid1User.id);
    expect((await kid1.listInbox(kid1User.id, 200)).some((i) => i.source === `assignments:${first.id}` && i.title === "New chore! ⭐")).toBe(true);

    // Backdate yesterday's occurrence and completion; approval may happen late.
    const yesterday = yesterdayEvening();
    // Autodate fields are API-owned. Only the isolated test-all DB is writable here.
    const db = new DatabaseSync(process.env.PB_TEST_DB!);
    try { db.prepare("UPDATE assignments SET created = ? WHERE id = ?").run(yesterday.toISOString().replace("T", " "), first.id); }
    finally { db.close(); }
    const dated = await admin.pb.collection("assignments").getOne(first.id);
    expect(new Date(dated.created).getTime()).toBe(yesterday.getTime());
    // The work was completed yesterday; approving it today must allow today's work.
    await kid1.markComplete(first.id);
    const completedDb = new DatabaseSync(process.env.PB_TEST_DB!);
    try { completedDb.prepare("UPDATE assignments SET completed_at = ? WHERE id = ?").run(yesterday.toISOString().replace("T", " "), first.id); }
    finally { completedDb.close(); }
    await parent.approveAssignment(first.id);

    // Completion clears the original actionable alert; compare after that cleanup.
    const pushes = async () =>
      (await kid1.listInbox(kid1User.id, 200)).filter((i) => i.title === "New chore! ⭐" && i.body === chore.name).length;
    const afterApproval = await pushes();

    // Running daily cron should re-assign since there's no open assignment
    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });

    const active = await kid1.listActiveAssignmentsForChild(kid1User.id);
    const newAssignment = active.find((a) => a.chore === chore.id);
    expect(newAssignment).toBeDefined();
    expect(newAssignment!.status).toBe("assigned");

    // The 3 AM batch must not push per chore (the daily summary covers it).
    expect(await pushes()).toBe(afterApproval);

    // Running daily cron again should NOT create a duplicate (open one exists)
    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });
    const activeAgain = await kid1.listActiveAssignmentsForChild(kid1User.id);
    const duplicates = activeAgain.filter((a) => a.chore === chore.id);
    expect(duplicates).toHaveLength(1);
  });

  it.skipIf(!process.env.PB_TEST_DB)("a late timed completion awaiting approval does not block the next day's occurrence", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    const chore = await newChore(`Timed midnight reset ${Date.now()}`, { type: "recurring", cadence: "daily", max_per_period: 1, timer_minutes: 5 });
    const first = await parent.assignChore(chore.id, kid1User.id);
    const yesterday = yesterdayEvening();
    const stamp = yesterday.toISOString().replace("T", " ");
    const db = new DatabaseSync(process.env.PB_TEST_DB!);
    try { db.prepare("UPDATE assignments SET created = ?, timer_started_at = ? WHERE id = ?").run(stamp, stamp, first.id); }
    finally { db.close(); }
    await kid1.markComplete(first.id);
    const completedDb = new DatabaseSync(process.env.PB_TEST_DB!);
    try { completedDb.prepare("UPDATE assignments SET completed_at = ? WHERE id = ?").run(stamp, first.id); }
    finally { completedDb.close(); }
    await admin.pb.send("/api/paydirt/cron/tick", { method: "POST" });
    const rows = await kid1.pb.collection("assignments").getFullList({ filter: `chore = "${chore.id}" && child = "${kid1User.id}"` });
    expect(rows.filter((a) => a.status === "completed")).toHaveLength(1);
    const today = rows.filter((a) => a.status === "assigned");
    expect(today).toHaveLength(1);
    expect(today[0]!.timer_started_at).toBe("");
    expect(today[0]!.timer_minutes).toBe(5);
    await parent.approveAssignment(first.id);
    await admin.pb.send("/api/paydirt/cron/tick", { method: "POST" });
    const again = await kid1.pb.collection("assignments").getFullList({ filter: `chore = "${chore.id}" && child = "${kid1User.id}" && status = "assigned"` });
    expect(again.map((a) => a.id)).toEqual([today[0]!.id]);
  });

  it.skipIf(!process.env.PB_TEST_DB)("daily recurrence follows a changed household timezone rather than the host", async () => {
    const original = await parent.getHousehold(householdId);
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    try {
      await parent.updateHousehold(householdId, { grant_timezone: "Pacific/Kiritimati" });
      const chore = await newChore(`Household midnight ${Date.now()}`, { type: "recurring", cadence: "daily", max_per_period: 1 });
      const first = await parent.assignChore(chore.id, kid1User.id);
      const db = new DatabaseSync(process.env.PB_TEST_DB!);
      try { db.prepare("UPDATE assignments SET created = ? WHERE id = ?").run(yesterdayEvening().toISOString().replace("T", " "), first.id); }
      finally { db.close(); }
      await kid1.markComplete(first.id);
      const completedDb = new DatabaseSync(process.env.PB_TEST_DB!);
      try { completedDb.prepare("UPDATE assignments SET completed_at = ? WHERE id = ?").run(yesterdayEvening().toISOString().replace("T", " "), first.id); }
      finally { completedDb.close(); }
      expect(await parent.assignLimitWarnings(chore.id, [kid1User.id])).toHaveLength(0);
      await admin.pb.send("/api/paydirt/cron/tick", { method: "POST" });
      const rows = await kid1.pb.collection("assignments").getFullList({ filter: `chore = "${chore.id}" && status = "assigned"` });
      expect(rows).toHaveLength(1);
    } finally {
      await parent.updateHousehold(householdId, { grant_timezone: original.grant_timezone ?? "" });
    }
  });

  it.skipIf(!process.env.PB_TEST_DB)("recurring daily chore: a rejection from a previous day no longer blocks today's occurrence", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    const chore = await newChore(`Stale reject ${Date.now()}`, { type: "recurring", cadence: "daily" });
    const stamp = yesterdayEvening().toISOString().replace("T", " ");
    const backdate = (id: string, fields: string[]) => {
      const db = new DatabaseSync(process.env.PB_TEST_DB!);
      try { for (const f of fields) db.prepare(`UPDATE assignments SET ${f} = ? WHERE id = ?`).run(stamp, id); }
      finally { db.close(); }
    };
    // Rejected yesterday and untouched since: abandoned, must not freeze the chore.
    const stale = await parent.assignChore(chore.id, kid1User.id);
    await kid1.markComplete(stale.id);
    await parent.rejectAssignment(stale.id, "use the timer");
    backdate(stale.id, ["created", "completed_at", "updated"]);
    // Rejected today (assignment created yesterday): same-occurrence resubmission stays valid.
    const live = await parent.assignChore(chore.id, kid2User.id);
    await kid2.markComplete(live.id);
    await parent.rejectAssignment(live.id, "again");
    backdate(live.id, ["created", "completed_at"]);

    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });

    const rows = (child: string) => admin.pb.collection("assignments").getFullList({ filter: `chore = "${chore.id}" && child = "${child}"`, sort: "created" });
    const kid1Rows = await rows(kid1User.id);
    expect(kid1Rows.map((r) => r.status).sort()).toEqual(["assigned", "closed"]);
    expect(kid1Rows.find((r) => r.status === "closed")!.id).toBe(stale.id);
    const kid2Rows = await rows(kid2User.id);
    expect(kid2Rows.map((r) => r.status)).toEqual(["rejected"]);
  });

  it("kid chore summary: fires once per day at the kid's configured time, then stays quiet", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    const chore = await newChore(`Digest test ${Date.now()}`);
    await parent.assignChore(chore.id, kid2User.id);

    const count = async () =>
      (await kid2.listInbox(kid2User.id, 200)).filter((i) => i.title === "Chores today 🧹").length;
    const before = await count();

    // Blank times = off.
    await parent.pb.collection("users").update(kid2User.id, { digest_weekday: "", digest_weekend: "", digest_sent: "" });
    await admin.pb.send("/api/paydirt/cron/tick", { method: "POST" });
    expect(await count()).toBe(before);

    // 00:00 has always passed, so the next tick sends exactly one summary...
    await parent.pb.collection("users").update(kid2User.id, { digest_weekday: "00:00", digest_weekend: "00:00" });
    await admin.pb.send("/api/paydirt/cron/tick", { method: "POST" });
    expect(await count()).toBe(before + 1);
    const latest = (await kid2.listInbox(kid2User.id, 200)).find((i) => i.title === "Chores today 🧹");
    expect(latest!.body).toMatch(/^\d+ chores? today: /);

    // ...and later ticks the same day send none.
    await admin.pb.send("/api/paydirt/cron/tick", { method: "POST" });
    expect(await count()).toBe(before + 1);
  });

  it("expiry: a spent old earn is not charged to a fresh earn; a still-held earn lapses once", async () => {
    // The API ignores a backdated `created`, so shrink the window to 2s and wait it out instead.
    const WINDOW_S = 2;
    const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
    const hh = await admin.pb.collection("households").getOne(householdId);
    const add = (type: string, amount: number, reason: string) =>
      admin.pb.collection("currency_transactions").create({ user: kid2User.id, type, amount, reason });
    const balance = async () => (await admin.pb.collection("users").getOne(kid2User.id)).balance as number;
    const lapses = async () =>
      (await admin.pb.collection("currency_transactions").getFullList({ filter: `user = "${kid2User.id}" && reason ~ "Expired rewards"` })).length;
    const daily = () => admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });
    try {
      await admin.pb.collection("households").update(householdId, { expiry_days: WINDOW_S / 86400, paused: false });
      // Settle anything the seed left past the tiny window, then measure from there.
      await sleep((WINDOW_S + 0.5) * 1000);
      await daily();
      const start = await balance();
      const lapsesBefore = await lapses();

      // earn 100, spend it, wait past the window, earn 50: nothing old is left to lapse.
      await add("earn", 100, "expiry test earn");
      await add("spend", -100, "expiry test spend");
      await sleep((WINDOW_S + 0.5) * 1000);
      await add("earn", 50, "expiry test fresh");
      await daily();
      expect(await balance()).toBe(start + 50); // the old math lapsed the fresh 50 here
      expect(await lapses()).toBe(lapsesBefore);

      // Once the fresh 50 is past the window and still held, it lapses, and only once.
      await sleep((WINDOW_S + 0.5) * 1000);
      await daily();
      expect(await balance()).toBe(start);
      expect(await lapses()).toBe(lapsesBefore + 1);
      await daily();
      expect(await balance()).toBe(start);
      expect(await lapses()).toBe(lapsesBefore + 1);
    } finally {
      await admin.pb.collection("households").update(householdId, { expiry_days: hh.expiry_days, paused: hh.paused });
    }
  }, 30_000);

  it.each(["weekly", "monthly"] as const)(
    "recurring chore auto-assignment: %s cadence waits instead of re-creating same-day",
    async (cadence) => {
      const admin = new PaydirtClient(PB_URL);
      await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);

      const chore = await newChore(`Cadence test (${cadence})`, { type: "recurring", cadence });
      const first = await parent.assignChore(chore.id, kid1User.id);
      await kid1.markComplete(first.id);
      await parent.approveAssignment(first.id);

      // Same-day cron run should NOT re-assign yet (cadence period hasn't elapsed)
      await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });
      const active = await kid1.listActiveAssignmentsForChild(kid1User.id);
      const reassigned = active.filter((a) => a.chore === chore.id);
      expect(reassigned).toHaveLength(0);
    },
  );

  it("recurring auto-assignment honors a limit added after the first assignment", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);

    const chore = await newChore(`Daily limit ${Date.now()}`, { type: "recurring", cadence: "daily" });
    const first = await parent.assignChore(chore.id, kid1User.id);
    await kid1.markComplete(first.id);
    await parent.approveAssignment(first.id);

    // A chore edit applies to existing assignment history as well as new ones.
    await parent.updateChore(chore.id, { max_per_period: 1 });
    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });

    const active = await kid1.listActiveAssignmentsForChild(kid1User.id);
    expect(active.filter((a) => a.chore === chore.id)).toHaveLength(0);
  });

  it("daily limits count pending, approved, and rejected submissions within the window", async () => {
    const admin = new PaydirtClient(PB_URL);
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);

    const chore = await newChore(`Limit states ${Date.now()}`, { type: "recurring", cadence: "daily", max_per_period: 1 });
    const first = await parent.assignChore(chore.id, kid1User.id);
    await kid1.markComplete(first.id); // pending approval still holds the slot
    expect(await parent.assignLimitWarnings(chore.id, [kid1User.id])).toHaveLength(1);
    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });
    let active = await kid1.listActiveAssignmentsForChild(kid1User.id);
    expect(active.filter((a) => a.chore === chore.id)).toHaveLength(1);
    await parent.approveAssignment(first.id); // approved still holds the slot
    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });
    active = await kid1.listActiveAssignmentsForChild(kid1User.id);
    expect(active.filter((a) => a.chore === chore.id)).toHaveLength(0);

    const second = await parent.assignChore(chore.id, kid1User.id); // advisory override still allowed
    await kid1.markComplete(second.id);
    await parent.rejectAssignment(second.id, "Try again tomorrow");
    await admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });
    active = await kid1.listActiveAssignmentsForChild(kid1User.id);
    expect(active.filter((a) => a.chore === chore.id)).toHaveLength(1);
    expect(active.filter((a) => a.chore === chore.id).map((a) => a.id)).toEqual([second.id]);
  });
});
