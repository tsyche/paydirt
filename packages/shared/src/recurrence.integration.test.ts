import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { PaydirtClient } from "./client";
import { Collections } from "./collections";
import { cleanupChores } from "./integration.cleanup";
import type { User } from "./types";
import { DatabaseSync } from "node:sqlite";

// Live tests for the recurrence gates in pb_hooks/lib/scheduler.js:
// race chores must not reopen the day the race is decided, weekly cadence
// must anchor on the kid's last *used* occurrence (creation, completion,
// or approval — not just creation), and rows that predate a later-added
// due_time must still fall back to the cadence gate. Same prerequisites
// as the other *.integration.test.ts files (running seeded PocketBase);
// tests that backdate timestamps additionally need the isolated
// PB_TEST_DB of `just test-all` — autodate fields are API-owned.

const PB_URL = process.env.PB_URL ?? "http://127.0.0.1:3111";
const PW = "password123";
const ADMIN_EMAIL = process.env.PB_ADMIN_EMAIL ?? "admin@paydirt.local";
const ADMIN_PASSWORD = process.env.PB_ADMIN_PASSWORD ?? "password123";

describe("Recurring assignment gates (live)", () => {
  let parent: PaydirtClient;
  let kid1: PaydirtClient;
  let kid2: PaydirtClient;
  let kid1User: User;
  let kid2User: User;
  let householdId: string;
  let admin: PaydirtClient;
  const createdChores: string[] = [];

  beforeAll(async () => {
    parent = new PaydirtClient(PB_URL);
    kid1 = new PaydirtClient(PB_URL);
    kid2 = new PaydirtClient(PB_URL);
    admin = new PaydirtClient(PB_URL);
    await parent.login("parent1@test.local", PW);
    kid1User = await kid1.login("child1@test.local", PW);
    kid2User = await kid2.login("child2@test.local", PW);
    householdId = parent.currentUser!.household;
    await admin.pb.collection("_superusers").authWithPassword(ADMIN_EMAIL, ADMIN_PASSWORD);
  });

  afterAll(async () => {
    await cleanupChores(createdChores);
  });

  async function newChore(name: string, extra: object = {}) {
    const chore = await parent.createChore({
      household: householdId,
      name,
      reward: 5,
      type: "recurring",
      cadence: "daily",
      created_by: parent.currentUser!.id,
      active: true,
      ...extra,
    });
    createdChores.push(chore.id);
    return chore;
  }

  const daysAgo = (n: number) => new Date(Date.now() - n * 86400e3);

  function backdate(id: string, fields: string[], stamp: Date) {
    const db = new DatabaseSync(process.env.PB_TEST_DB!);
    try {
      const iso = stamp.toISOString().replace("T", " ");
      for (const f of fields) db.prepare(`UPDATE assignments SET ${f} = ? WHERE id = ?`).run(iso, id);
    } finally {
      db.close();
    }
  }

  const runDaily = () => admin.pb.send("/api/paydirt/cron/daily", { method: "POST" });

  function rowsFor(choreId: string, childId?: string) {
    const filter = childId
      ? `chore = "${choreId}" && child = "${childId}"`
      : `chore = "${choreId}"`;
    return admin.pb.collection(Collections.Assignments).getFullList({ filter });
  }

  const assignedCount = async (choreId: string, childId: string) =>
    (await rowsFor(choreId, childId)).filter((a) => a.status === "assigned").length;

  it.skipIf(!process.env.PB_TEST_DB)(
    "race + daily: the approval ends the day for everyone; tomorrow's race reopens",
    async () => {
      const chore = await newChore(`Race daily ${Date.now()}`, { race: true });
      const racers = await parent.startRace(chore.id, [kid1User.id, kid2User.id]);
      expect(racers).toHaveLength(2);
      const [a1, a2] = racers as [typeof racers[0], typeof racers[0]];
      await kid1.markComplete(a1.id);
      await kid2.markComplete(a2.id);
      await parent.approveAssignment(a1.id);
      // The race hook closed the loser's row.
      const loser = await admin.pb.collection(Collections.Assignments).getOne(a2.id);
      expect(loser.status).toBe("closed");

      // Same day: nobody gets a fresh occurrence (the loser used to, within
      // a minute — races.pb.js closed their row but the daily gates skip
      // closed rows entirely).
      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(0);
      expect(await assignedCount(chore.id, kid2User.id)).toBe(0);

      // Roll the whole race back a day — the next day's race opens for both.
      const stamp = daysAgo(1);
      backdate(a1.id, ["created", "completed_at", "approved_at"], stamp);
      backdate(a2.id, ["created", "completed_at", "updated"], stamp);
      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(1);
      expect(await assignedCount(chore.id, kid2User.id)).toBe(1);
    },
  );

  it.skipIf(!process.env.PB_TEST_DB)(
    "race + daily: approving an older row still opens today's race",
    async () => {
      const chore = await newChore(`Race morning after ${Date.now()}`, { race: true });
      const racers = await parent.startRace(chore.id, [kid1User.id, kid2User.id]);
      expect(racers).toHaveLength(2);
      const [a1, a2] = racers as [typeof racers[0], typeof racers[0]];
      await kid1.markComplete(a1.id);
      await kid2.markComplete(a2.id);
      await parent.approveAssignment(a1.id);

      // The winner's row turns out to be yesterday's (approved this morning):
      // today's race must still open for both kids — only same-day
      // decisions lock the day.
      const stamp = daysAgo(1);
      backdate(a1.id, ["created", "completed_at"], stamp);
      backdate(a2.id, ["created", "completed_at", "updated"], stamp);
      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(1);
      expect(await assignedCount(chore.id, kid2User.id)).toBe(1);
    },
  );

  it.skipIf(!process.env.PB_TEST_DB)(
    "race + weekly: no same-day re-open; a fresh race after the week passes",
    async () => {
      const chore = await newChore(`Race weekly ${Date.now()}`, {
        race: true, cadence: "weekly", max_per_period: 1,
      });
      const racers = await parent.startRace(chore.id, [kid1User.id, kid2User.id]);
      expect(racers).toHaveLength(2);
      const [a1, a2] = racers as [typeof racers[0], typeof racers[0]];
      await kid1.markComplete(a1.id);
      await kid2.markComplete(a2.id);
      await parent.approveAssignment(a1.id);

      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(0);
      expect(await assignedCount(chore.id, kid2User.id)).toBe(0);

      // A full week later the race reopens for both kids.
      const stamp = daysAgo(8);
      backdate(a1.id, ["created", "completed_at", "approved_at"], stamp);
      backdate(a2.id, ["created", "completed_at", "updated"], stamp);
      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(1);
      expect(await assignedCount(chore.id, kid2User.id)).toBe(1);
    },
  );

  it.skipIf(!process.env.PB_TEST_DB)(
    "weekly: a late approval does not mint the next occurrence until the cadence passes",
    async () => {
      // The prod "Tidy your room" shape: weekly, max 1, no due_time. The
      // row sat for over a week before the parent approved it — the old
      // creation-anchored gate saw an expired window and re-assigned
      // within the same minute as the approval.
      const chore = await newChore(`Weekly late approval ${Date.now()}`, {
        cadence: "weekly", max_per_period: 1,
      });
      const first = await parent.assignChore(chore.id, kid1User.id);
      backdate(first.id, ["created"], daysAgo(8));
      await kid1.markComplete(first.id);
      await parent.approveAssignment(first.id);

      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(0);
      expect((await rowsFor(chore.id)).length).toBe(1);

      // Once the approval itself is a week old, the cadence resumes.
      const stamp = daysAgo(8);
      backdate(first.id, ["created", "completed_at", "approved_at"], stamp);
      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(1);
    },
  );

  it(
    "weekly: adding a due_time later still respects the cadence for existing rows",
    async () => {
      // Rows created before the chore had a deadline carry an empty due_at,
      // so the deadline gate can't run — the cadence gate must cover them
      // or the next approval instantly re-assigns.
      const chore = await newChore(`Weekly due_time added ${Date.now()}`, {
        cadence: "weekly", max_per_period: 3,
      });
      const first = await parent.assignChore(chore.id, kid1User.id);
      await parent.updateChore(chore.id, { due_time: "23:59", due_day: 6 });
      await kid1.markComplete(first.id);
      await parent.approveAssignment(first.id);

      await runDaily();
      expect(await assignedCount(chore.id, kid1User.id)).toBe(0);
      expect((await rowsFor(chore.id)).length).toBe(1);
    },
  );

  it("weekly: a completion awaiting approval holds the next occurrence", async () => {
    const chore = await newChore(`Weekly pending ${Date.now()}`, { cadence: "weekly" });
    const first = await parent.assignChore(chore.id, kid1User.id);
    await kid1.markComplete(first.id);

    await runDaily();
    expect(await assignedCount(chore.id, kid1User.id)).toBe(0);
    expect((await rowsFor(chore.id)).length).toBe(1);
  });

  it("daily: a configured max still allows only one automatic occurrence per day", async () => {
    const chore = await newChore(`Daily max three ${Date.now()}`, {
      cadence: "daily", max_per_period: 3,
    });
    const first = await parent.assignChore(chore.id, kid1User.id);
    await kid1.markComplete(first.id);
    await parent.approveAssignment(first.id);

    await runDaily();
    expect(await assignedCount(chore.id, kid1User.id)).toBe(0);
    expect((await rowsFor(chore.id)).length).toBe(1);
  });
});
