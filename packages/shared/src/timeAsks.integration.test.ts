import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PaydirtClient } from "./client";
import { adminPb, cleanupChores, cleanupUsers } from "./integration.cleanup";
import type { Chore, Household } from "./types";

const PASSWORD = "password123";
let admin: Awaited<ReturnType<typeof adminPb>>;
const fixtureHouseholds: string[] = [];

beforeAll(async () => { admin = await adminPb(); });

afterAll(async () => {
  for (const id of fixtureHouseholds) {
    const filter = admin.filter("household = {:id}", { id });
    for (const ask of await admin.collection("time_asks").getFullList({ filter })) {
      await admin.collection("time_asks").delete(ask.id);
    }
    const chores = await admin.collection("chores").getFullList({ filter });
    await cleanupChores(chores.map((chore) => chore.id));
    const users = await admin.collection("users").getFullList({ filter });
    await cleanupUsers(users.map((user) => user.id));
    await admin.collection("households").delete(id);
  }
});

async function family(settings: Partial<Household> = {}) {
  const household = await admin.collection("households").create<Household>({
    name: "Time ask fixture", goods_rate: 10, screen_rate: 2, kids_see_stats: true,
    grant_weekday_window: "none", grant_weekend_window: "none", ...settings,
  });
  fixtureHouseholds.push(household.id);
  async function member(role: "parent" | "child", displayName: string) {
    const email = `${randomUUID()}@test.local`;
    await admin.collection("users").create({
      household: household.id, role, display_name: displayName, email,
      password: PASSWORD, passwordConfirm: PASSWORD,
    });
    const client = new PaydirtClient(admin.baseURL);
    const user = await client.login(email, PASSWORD);
    return { client, id: user.id };
  }
  const parent = await member("parent", "Parent");
  const second = await member("parent", "Second parent");
  const kid = await member("child", "Kid");
  const sibling = await member("child", "Sibling");
  return { household, parent, second, kid, sibling };
}

function chore(client: PaydirtClient, name: string, fields: Partial<Chore> = {}) {
  return client.createChore({ household: client.currentUser!.household, name, type: "oneoff", active: true, reward: 20, ...fields });
}

function assignmentRows(choreId: string) {
  return admin.collection("assignments").getFullList({ filter: admin.filter("chore = {:choreId}", { choreId }) });
}

const askInbox = async (member: { client: PaydirtClient; id: string }, type: string) =>
  (await member.client.listInbox(member.id)).filter((item) => item.type === type);

it("keeps the request and offer private and resolves concurrent parent replies exactly once", async () => {
  const { household, parent, second, kid, sibling } = await family();
  const task = await chore(parent.client, "Sweep stairs");
  const ordinary = await chore(parent.client, "Ordinary chore");
  const ordinaryAssignment = await parent.client.assignChore(ordinary.id, kid.id);
  expect((await sibling.client.pb.collection("assignments").getOne(ordinaryAssignment.id)).id).toBe(ordinaryAssignment.id);

  const ask = await kid.client.askForTime("  A little longer, please  ");
  expect(ask.note).toBe("A little longer, please");
  await expect(kid.client.askForTime()).rejects.toMatchObject({ status: 409 });
  await expect(parent.client.askForTime()).rejects.toMatchObject({ status: 403 });
  expect(await sibling.client.listTimeAsks(kid.id)).toEqual([]);
  await expect(sibling.client.pb.collection("time_asks").getOne(ask.id)).rejects.toMatchObject({ status: 404 });
  for (const recipient of [parent, second]) {
    expect((await recipient.client.listPendingTimeAsks(household.id)).map(({ id }) => id)).toEqual([ask.id]);
    expect(await askInbox(recipient, "time_ask")).toHaveLength(1);
  }
  expect(await askInbox(sibling, "time_ask")).toEqual([]);
  expect(await kid.client.getBalance(kid.id)).toBe(0);
  expect((await kid.client.getTimeBank(kid.id)).ledger).toEqual([]);

  const responses = await Promise.allSettled([
    parent.client.offerTimeChore(ask.id, task.id, 15), second.client.offerTimeChore(ask.id, task.id, 20),
  ]);
  const accepted = responses.filter((result) => result.status === "fulfilled");
  const rejected = responses.filter((result) => result.status === "rejected");
  expect(accepted).toHaveLength(1);
  expect(rejected).toHaveLength(1);
  expect(rejected[0]!.reason).toMatchObject({ status: 409 });
  const offer = accepted[0]!.value;
  assert(offer.assignment);
  expect(offer).toMatchObject({ status: "offered", child: kid.id });
  expect((await assignmentRows(task.id)).map(({ id }) => id)).toEqual([offer.assignment]);
  expect((await kid.client.listTimeAsks(kid.id)).map(({ id }) => id)).toEqual([ask.id]);
  expect(await askInbox(kid, "time_offer")).toHaveLength(1);
  expect(await askInbox(sibling, "time_offer")).toEqual([]);
  expect(await askInbox(parent, "time_ask")).toEqual([]);
  expect(await askInbox(second, "time_ask")).toEqual([]);
  await expect(kid.client.askForTime()).rejects.toMatchObject({ status: 429 });
  await expect(sibling.client.pb.collection("assignments").getOne(offer.assignment)).rejects.toMatchObject({ status: 404 });
  expect(await sibling.client.pb.collection("assignments").getFullList({ filter: `chore = '${task.id}'` })).toEqual([]);
  await expect(parent.client.pb.collection("assignments").update(offer.assignment, { time_offer_bonus_minutes: 120 }))
    .rejects.toMatchObject({ status: 403 });
});

it("excludes assigned chores, recurring enrollments and races, and does not start recurrence for a one-off offer", async () => {
  const { parent, kid, sibling } = await family();
  const race = await chore(parent.client, "Race chore", { race: true });
  const assigned = await chore(parent.client, "Already assigned");
  const recurring = await chore(parent.client, "Daily offer", { type: "recurring", cadence: "daily", due_time: "23:59" });
  const enrolled = await chore(parent.client, "Existing recurring chore", { type: "recurring", cadence: "weekly" });
  const older = await chore(parent.client, "Earlier alphabetically");
  const earlier = await parent.client.assignChore(older.id, sibling.id);
  await sibling.client.markComplete(earlier.id);
  await parent.client.approveAssignment(earlier.id);
  await parent.client.assignChore(assigned.id, kid.id);
  const enrollment = await parent.client.assignChore(enrolled.id, kid.id);
  await kid.client.markComplete(enrollment.id);
  await parent.client.approveAssignment(enrollment.id);

  const ask = await kid.client.askForTime();
  const suggestions = await parent.client.getTimeOfferSuggestions(kid.id);
  expect(suggestions.map(({ id, minutes }) => ({ id, minutes }))).toEqual([
    { id: recurring.id, minutes: 10 }, { id: older.id, minutes: 10 },
  ]);
  await expect(parent.client.offerTimeChore(ask.id, race.id, 15)).rejects.toMatchObject({ status: 400 });
  await expect(parent.client.offerTimeChore(ask.id, assigned.id, 15)).rejects.toMatchObject({ status: 400 });
  await expect(parent.client.offerTimeChore(ask.id, enrolled.id, 15)).rejects.toMatchObject({ status: 400 });
  const offer = await parent.client.offerTimeChore(ask.id, recurring.id, 15);
  assert(offer.assignment);
  expect(await kid.client.getConversationAssignment(offer.assignment)).toMatchObject({ due_at: "", time_choice: "bank" });
  await kid.client.markComplete(offer.assignment);
  await parent.client.approveAssignment(offer.assignment);
  await admin.send("/api/paydirt/cron/daily", { method: "POST" });
  expect((await assignmentRows(recurring.id)).map(({ id, status }) => ({ id, status }))).toEqual([
    { id: offer.assignment, status: "approved" },
  ]);
});

it("uses the same response for foreign and missing requests and chores", async () => {
  const { parent, kid } = await family();
  const other = await family();
  const ownChore = await chore(parent.client, "Available chore");
  const foreignChore = await chore(other.parent.client, "Another household's chore");
  const ask = await kid.client.askForTime();
  const foreignAsk = await other.kid.client.askForTime();
  const missing = "000000000000000";
  const errorResponse = async (request: Promise<unknown>) => {
    try {
      await request;
    } catch (error) {
      return (error as { response: unknown }).response;
    }
    throw new Error("Expected the offer to be rejected");
  };
  const foreignAskResponse = await errorResponse(parent.client.offerTimeChore(foreignAsk.id, ownChore.id, 15));
  expect(foreignAskResponse).toMatchObject({ status: 404 });
  expect(await errorResponse(parent.client.offerTimeChore(missing, ownChore.id, 15))).toEqual(foreignAskResponse);
  const foreignChoreResponse = await errorResponse(parent.client.offerTimeChore(ask.id, foreignChore.id, 15));
  expect(foreignChoreResponse).toMatchObject({ status: 400 });
  expect(await errorResponse(parent.client.offerTimeChore(ask.id, missing, 15))).toEqual(foreignChoreResponse);
});

it("ignores an open bonus offer's source deadline when awarding All Clear", async () => {
  const { parent, kid } = await family();
  const dueAt = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const source = await chore(parent.client, "One-off bonus source with a deadline", { due_at: dueAt });
  const ordinary = await chore(parent.client, "Ordinary due work", { due_at: dueAt });
  const ask = await kid.client.askForTime();
  const offer = await parent.client.offerTimeChore(ask.id, source.id, 15);
  assert(offer.assignment);
  const actual = await parent.client.assignChore(ordinary.id, kid.id);
  await kid.client.markComplete(actual.id);
  const approval = await parent.client.approveAssignment(actual.id);
  expect(approval).toMatchObject({ badge_all_clear: true });
  expect(await kid.client.listEarnedBadges(kid.id)).toContainEqual(expect.objectContaining({ badge: "all_clear" }));
  expect(await kid.client.getConversationAssignment(offer.assignment)).toMatchObject({ status: "assigned", due_at: "" });
});

it("keeps a bonus offer separate when its source is later converted to a race", async () => {
  const { parent, kid, sibling } = await family();
  const task = await chore(parent.client, "Bonus chore later converted to a race");
  const ask = await kid.client.askForTime();
  const offer = await parent.client.offerTimeChore(ask.id, task.id, 15);
  assert(offer.assignment);
  await parent.client.updateChore(task.id, { race: true });
  const siblingRace = await parent.client.assignChore(task.id, sibling.id);
  await sibling.client.markComplete(siblingRace.id);
  expect(await parent.client.approveAssignment(siblingRace.id)).toMatchObject({ badge_race_win: true });
  expect(await kid.client.getConversationAssignment(offer.assignment)).toMatchObject({ status: "assigned" });
  await kid.client.markComplete(offer.assignment);
  expect(await parent.client.approveAssignment(offer.assignment)).toMatchObject({ badge_race_win: false });
  const bank = await kid.client.getTimeBank(kid.id);
  expect(bank.ledger.filter(({ assignment }) => assignment === offer.assignment)).toMatchObject([
    { kind: "earn", minutes: 15 },
  ]);
});

it("credits regular minutes before bonus minutes at the bank cap, alerts on actual minutes, and supports explicit redemption", async () => {
  const { household, parent, second, kid, sibling } = await family({
    time_offer_daily_cap_minutes: 15, time_bank_cap_minutes: 25, weekly_screen_alert_minutes: 20,
  });
  const task = await chore(parent.client, "Wash the dishes", { pay_mode: "both", reward_minutes: 15 });
  const ask = await kid.client.askForTime();
  const offer = await parent.client.offerTimeChore(ask.id, task.id, 15);
  assert(offer.assignment);
  await parent.client.updateChore(task.id, { reward: 90, reward_minutes: 45 });
  await parent.client.updateHousehold(household.id, { time_offer_daily_cap_minutes: 10 });
  expect((await kid.client.getTimeBank(kid.id)).ledger).toEqual([]);
  expect(await kid.client.markComplete(offer.assignment, undefined, "use")).toMatchObject({ time_choice: "bank" });
  await parent.client.approveAssignment(offer.assignment);

  expect(await kid.client.getConversationAssignment(offer.assignment)).toMatchObject({ time_offer_awarded_minutes: 10 });
  const bank = await kid.client.getTimeBank(kid.id);
  expect(bank.ledger.filter(({ assignment }) => assignment === offer.assignment)).toMatchObject([
    { kind: "earn", minutes: 25, capped_minutes: 5 },
  ]);
  expect(bank.grants).toEqual([]);
  const earnings = await admin.collection("currency_transactions").getFullList({
    filter: admin.filter("related_assignment = {:assignment} && type = 'earn'", { assignment: offer.assignment }),
  });
  expect(earnings).toMatchObject([{ amount: 20 }]);
  const alerts = await admin.collection("inbox").getFullList({ filter: admin.filter("source ~ {:source}", {
    source: `economy_alerts:${kid.id}:screen:`,
  }) });
  expect(alerts.map(({ user }) => user).sort()).toEqual([parent.id, second.id].sort());
  expect(alerts.every(({ body }) => body.includes("25"))).toBe(true);
  expect((await sibling.client.getTimeBank(kid.id)).ledger).toEqual([]);
  expect(await askInbox(sibling, "time_offer")).toEqual([]);
  const balance = await kid.client.getBalance(kid.id);
  const requestKey = randomUUID();
  const redemption = await kid.client.redeemSavedTime(15, requestKey, true);
  expect(await kid.client.redeemSavedTime(15, requestKey, true)).toEqual(redemption);
  const reserved = await kid.client.getTimeBank(kid.id);
  expect(reserved.ledger.filter(({ kind }) => kind === "reserve")).toMatchObject([{ minutes: 15, redemption: redemption.id }]);
  expect(reserved.grants).toMatchObject([{ minutes: 15, redemption: redemption.id }]);
  expect(reserved.purchases).toEqual([]);
  expect(await kid.client.getBalance(kid.id)).toBe(balance);
  expect((await parent.client.listPendingTimeAsks(household.id))).toEqual([]);
});

it("requires nudges to be enabled, applies their daily limit, and delivers a preset denial", async () => {
  const { household, parent, kid, sibling } = await family();
  const task = await chore(parent.client, "Nudge chore");
  const other = await chore(parent.client, "Another nudge chore");
  await expect(parent.client.nudgeTimeChore(kid.id, task.id, 15)).rejects.toMatchObject({ status: 403 });
  await parent.client.updateHousehold(household.id, { time_offer_nudges_enabled: true, time_offer_nudge_daily_limit: 1 });
  expect(await parent.client.nudgeTimeChore(kid.id, task.id, 15)).toMatchObject({ origin: "nudge", status: "offered" });
  await expect(parent.client.nudgeTimeChore(kid.id, other.id, 15)).rejects.toMatchObject({ status: 429 });
  const ask = await kid.client.askForTime();
  expect(await parent.client.denyTimeAsk(ask.id, "Not today")).toMatchObject({ status: "denied", denial_reason: "Not today" });
  expect(await askInbox(kid, "time_ask_denied")).toMatchObject([{ body: "Not today" }]);
  expect(await askInbox(sibling, "time_ask_denied")).toEqual([]);
  await expect(parent.client.offerTimeChore(ask.id, other.id, 15)).rejects.toMatchObject({ status: 409 });
  expect(await assignmentRows(other.id)).toEqual([]);
});

it("serializes the daily cap across approvals and preserves paid bonus minutes against deletion", async () => {
  const { parent, second, kid } = await family({
    time_offer_daily_cap_minutes: 15, time_offer_nudges_enabled: true, time_offer_nudge_daily_limit: 2,
  });
  const first = await chore(parent.client, "First bonus chore");
  const other = await chore(parent.client, "Second bonus chore");
  const firstOffer = await parent.client.nudgeTimeChore(kid.id, first.id, 10);
  const secondOffer = await parent.client.nudgeTimeChore(kid.id, other.id, 10);
  assert(firstOffer.assignment);
  assert(secondOffer.assignment);
  await kid.client.markComplete(firstOffer.assignment);
  await kid.client.markComplete(secondOffer.assignment);
  const result = await Promise.allSettled([
    parent.client.approveAssignment(firstOffer.assignment), second.client.approveAssignment(secondOffer.assignment),
  ]);
  const approvals = result.filter((reply) => reply.status === "fulfilled");
  const failures = result.filter((reply) => reply.status === "rejected");
  expect(approvals).toHaveLength(1);
  expect(failures).toHaveLength(1);
  expect(failures[0]!.reason).toMatchObject({ status: 400 });
  const paid = approvals[0]!.value;
  const pending = paid.id === firstOffer.assignment ? secondOffer.assignment : firstOffer.assignment;
  await expect(parent.client.pb.collection("assignments").delete(paid.id)).rejects.toThrow();
  await expect(parent.client.pb.collection("chores").delete(paid.chore)).rejects.toThrow();
  await expect(parent.client.approveAssignment(pending)).rejects.toMatchObject({ status: 400 });
  expect(await kid.client.getConversationAssignment(pending)).toMatchObject({ status: "completed" });
  const bank = await kid.client.getTimeBank(kid.id);
  expect(bank.ledger.filter(({ assignment }) => assignment === paid.id)).toMatchObject([{ kind: "earn", minutes: 10 }]);
  expect(bank.ledger.filter(({ assignment }) => assignment === pending)).toEqual([]);
});

it.skipIf(!process.env.PB_TEST_DB)("resets the award and nudge caps on the household day boundary", async () => {
  const now = new Date();
  const kathmandu = now.getUTCHours() < 16 || now.getUTCHours() > 20;
  const timezone = kathmandu ? "Asia/Kathmandu" : "Pacific/Honolulu";
  const offsetMinutes = kathmandu ? 345 : -600;
  const offset = kathmandu ? "+05:45" : "-10:00";
  const today = new Date(now.getTime() + offsetMinutes * 60_000).toISOString().slice(0, 10);
  const yesterdayEnd = new Date(Date.parse(`${today}T00:00:00${offset}`) - 1).toISOString().replace("T", " ");
  const { parent, kid } = await family({
    grant_timezone: timezone, time_offer_daily_cap_minutes: 10,
    time_offer_nudges_enabled: true, time_offer_nudge_daily_limit: 1,
  });
  const first = await chore(parent.client, "Previous day bonus");
  const second = await chore(parent.client, "Current day bonus");
  const next = await chore(parent.client, "Current day extra");
  const older = await parent.client.nudgeTimeChore(kid.id, first.id, 10);
  assert(older.assignment);
  await kid.client.markComplete(older.assignment);
  await parent.client.approveAssignment(older.assignment);
  const db = new DatabaseSync(process.env.PB_TEST_DB!);
  try {
    db.prepare("UPDATE time_asks SET created = ? WHERE id = ?").run(yesterdayEnd, older.id);
    db.prepare("UPDATE assignments SET time_offer_awarded_at = ? WHERE id = ?").run(yesterdayEnd, older.assignment);
  } finally { db.close(); }
  const current = await parent.client.nudgeTimeChore(kid.id, second.id, 10);
  assert(current.assignment);
  await kid.client.markComplete(current.assignment);
  await expect(parent.client.approveAssignment(current.assignment)).resolves.toMatchObject({
    status: "approved", time_offer_awarded_minutes: 10,
  });
  await expect(parent.client.nudgeTimeChore(kid.id, next.id, 10)).rejects.toMatchObject({ status: 429 });
});

it.skipIf(!process.env.PB_TEST_DB)("rolls back a reply and both parents' alert changes if the kid inbox write fails", async () => {
  const { parent, second, kid } = await family();
  const task = await chore(parent.client, "Transactional offer");
  const ask = await kid.client.askForTime();
  const db = new DatabaseSync(process.env.PB_TEST_DB!);
  db.exec(`
    CREATE TRIGGER test_time_offer_inbox_failure BEFORE INSERT ON inbox
    WHEN NEW.type = 'time_offer' AND NEW.user = '${kid.id}'
    BEGIN SELECT RAISE(ABORT, 'test inbox write failure'); END;
  `);
  try {
    await expect(parent.client.offerTimeChore(ask.id, task.id, 15)).rejects.toThrow();
    expect(await assignmentRows(task.id)).toEqual([]);
    expect(await kid.client.listTimeAsks(kid.id)).toMatchObject([{ id: ask.id, status: "pending" }]);
    expect(await askInbox(parent, "time_ask")).toHaveLength(1);
    expect(await askInbox(second, "time_ask")).toHaveLength(1);
    expect(await askInbox(kid, "time_offer")).toEqual([]);
  } finally {
    db.exec("DROP TRIGGER test_time_offer_inbox_failure");
    db.close();
  }
  expect(await parent.client.offerTimeChore(ask.id, task.id, 15)).toMatchObject({ status: "offered" });
  expect(await askInbox(parent, "time_ask")).toEqual([]);
  expect(await askInbox(second, "time_ask")).toEqual([]);
  expect(await askInbox(kid, "time_offer")).toHaveLength(1);
});
