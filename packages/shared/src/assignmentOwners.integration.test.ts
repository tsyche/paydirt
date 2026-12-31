import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it } from "vitest";
import { PaydirtClient } from "./client";
import { adminPb, cleanupChores, cleanupUsers } from "./integration.cleanup";
import type { Chore } from "./types";

// Who shows as ticked in a chore's "Assign to kids" control when nothing is open.
const PASSWORD = "password123";
const suffix = randomUUID();
const parent = new PaydirtClient(process.env.PB_URL ?? "http://127.0.0.1:3111");
const chores: string[] = [];
const users: string[] = [];
let household = "";
let kid = "";

beforeAll(async () => {
  const admin = await adminPb();
  household = (await admin.collection("households").create({
    name: `Owners ${suffix}`, goods_rate: 10, screen_rate: 1,
    time_offer_daily_cap_minutes: 15, time_offer_nudges_enabled: true,
  })).id;
  for (const role of ["parent", "child"]) {
    users.push((await admin.collection("users").create({
      email: `owners-${role}-${suffix}@test.local`, role, display_name: `Owners ${role}`, household,
      password: PASSWORD, passwordConfirm: PASSWORD, verified: true,
    })).id);
  }
  kid = users[1]!;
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
  const recurring = { type: "recurring", cadence: "daily" } as const;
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
