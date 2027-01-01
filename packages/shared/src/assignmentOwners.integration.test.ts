import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PaydirtClient } from "./client";
import { adminPb, cleanupChores, cleanupUsers } from "./integration.cleanup";
import type { Chore } from "./types";

// Who shows as ticked in a chore's "Assign to kids" control when nothing is open.
const PASSWORD = "password123";
const suffix = randomUUID();
const parent = new PaydirtClient(process.env.PB_URL ?? "http://127.0.0.1:3111");
const recurring = { type: "recurring", cadence: "daily" } as const;
const chores: string[] = [];
const users: string[] = [];
let household = "";
let kid = "";
let sibling = "";

beforeAll(async () => {
  const admin = await adminPb();
  household = (await admin.collection("households").create({
    name: `Owners ${suffix}`, goods_rate: 10, screen_rate: 1,
    time_offer_daily_cap_minutes: 15, time_offer_nudges_enabled: true, time_offer_nudge_daily_limit: 5,
  })).id;
  for (const [name, role] of [["parent", "parent"], ["child", "child"], ["sibling", "child"]] as const) {
    users.push((await admin.collection("users").create({
      email: `owners-${name}-${suffix}@test.local`, role, display_name: `Owners ${role}`, household,
      password: PASSWORD, passwordConfirm: PASSWORD, verified: true,
    })).id);
  }
  kid = users[1]!;
  sibling = users[2]!;
  await parent.login(`owners-parent-${suffix}@test.local`, PASSWORD);
});

afterAll(async () => {
  const admin = await adminPb();
  for (const row of await admin.collection("time_asks").getFullList({ filter: admin.filter("household = {:household}", { household }) })) {
    await admin.collection("time_asks").delete(row.id);
  }
  await cleanupChores(chores);
  await cleanupUsers(users);
  await admin.collection("households").delete(household);
});

async function chore(name: string, extra: Partial<Chore>) {
  const row = await parent.createChore({ household, name, reward: 1, active: true, ...extra });
  chores.push(row.id);
  return row;
}

it("lists only kids who hold an active recurring chore", async () => {
  const kept = await chore("Finished recurring", recurring);
  const oneoff = await chore("Finished one-off", { type: "oneoff" });
  const archived = await chore("Archived recurring", recurring);
  const bonus = await chore("Bonus occurrence only", recurring);

  for (const { id } of [kept, oneoff, archived]) {
    const row = await parent.assignChore(id, kid);
    await parent.pb.collection("assignments").update(row.id, { status: "approved" });
  }
  await parent.deactivateChore(archived.id);
  await parent.nudgeTimeChore(kid, bonus.id, 10);

  expect(await parent.listAssignmentOwnersForHousehold(household)).toEqual([{ chore: kept.id, child: kid }]);
});

const runScheduler = async () => (await adminPb()).send("/api/paydirt/cron/daily", { method: "POST" });
const statuses = async (choreId: string, child: string) =>
  (await parent.pb.collection("assignments").getFullList({
    filter: parent.pb.filter("chore = {:c} && child = {:k}", { c: choreId, k: child }), sort: "created,id",
  })).map((row) => row.status);
const owners = async (choreId: string) =>
  (await parent.listAssignmentOwnersForHousehold(household)).filter((row) => row.chore === choreId).map((row) => row.child);

it("takes one kid off a recurring chore until a parent assigns it again", async () => {
  const { id } = await chore("Take off", recurring);
  await parent.assignChore(id, kid);
  await parent.assignChore(id, sibling);

  await parent.unassignChore(id, kid);
  await parent.unassignChore(id, kid); // a double tap changes nothing
  await runScheduler();
  expect(await statuses(id, kid)).toEqual(["closed"]);
  expect(await statuses(id, sibling)).toEqual(["assigned"]);
  expect(await owners(id)).toEqual([sibling]);

  // Off the chore means a bonus offer for it is allowed again, and an offer does not put them back on.
  expect((await parent.getTimeOfferSuggestions(kid)).map((row) => row.id)).toContain(id);
  await parent.nudgeTimeChore(kid, id, 10);
  expect(await owners(id)).toEqual([sibling]);

  const again = await parent.assignChore(id, kid);
  expect(new Set(await owners(id))).toEqual(new Set([kid, sibling]));
  await parent.pb.collection("assignments").update(again.id, { status: "closed" });
  await runScheduler();
  expect((await statuses(id, kid)).filter((status) => status === "assigned")).toHaveLength(2); // the bonus offer and today's new one
});

it("keeps submitted work waiting for approval after the kid is taken off", async () => {
  const { id } = await chore("Take off after submitting", recurring);
  const row = await parent.assignChore(id, kid);
  const child = new PaydirtClient(parent.pb.baseURL);
  await child.login(`owners-child-${suffix}@test.local`, PASSWORD);
  await child.markComplete(row.id);

  await parent.unassignChore(id, kid);
  expect(await statuses(id, kid)).toEqual(["completed"]);
  await parent.approveAssignment(row.id);
  await runScheduler();
  expect(await statuses(id, kid)).toEqual(["approved"]);
});

it("lets only a parent in the household take a kid off, and only a recurring chore", async () => {
  const { id } = await chore("Take off guards", recurring);
  const oneoff = await chore("Take off one-off", { type: "oneoff" });
  await parent.assignChore(id, kid);
  const child = new PaydirtClient(parent.pb.baseURL);
  await child.login(`owners-child-${suffix}@test.local`, PASSWORD);
  const outsider = new PaydirtClient(parent.pb.baseURL);
  await outsider.login("parent1@test.local", PASSWORD);

  await expect(child.unassignChore(id, kid)).rejects.toMatchObject({ status: 403 });
  await expect(outsider.unassignChore(id, kid)).rejects.toMatchObject({ status: 404 });
  await expect(parent.unassignChore(id, outsider.currentUser!.id)).rejects.toMatchObject({ status: 404 });
  await expect(parent.unassignChore(oneoff.id, kid)).rejects.toMatchObject({ status: 404 });
  expect(await statuses(id, kid)).toEqual(["assigned"]);
});
