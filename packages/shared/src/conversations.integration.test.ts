import { DatabaseSync } from "node:sqlite";
import { completionFormWithPhoto, removeBadgePayoutFixtures, rollbackCount } from "./integration.fixtures";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import PocketBase from "pocketbase";
import { timerEvidence } from "./choreTimer";
import { PaydirtClient } from "./client";
import { EventSource } from "eventsource";

(globalThis as { EventSource?: unknown }).EventSource = EventSource;

// Real PocketBase, migrations, hooks and disk; no Google session or network.
describe("Chore conversations (isolated PocketBase)", () => {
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
    const binary = join(repo, "pocketbase/pocketbase");
    const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
    execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
    execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", "password123", ...args], { stdio: "ignore" });
    server = spawn(binary, ["serve", ...args, "--hooksDir", hooks, "--http", `127.0.0.1:${port}`], {
      stdio: "ignore",
      env: { ...process.env, NTFY_DISABLED: "1", FL_AUTOMATION_ENABLED: "1", FL_QUEUE_DIR: queue },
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



  async function assignment(extra: object = {}) {
    const chore = await parent.createChore({ household: parent.currentUser!.household, name: "Conversation fixture", reward: 10,
      type: "oneoff", created_by: parent.currentUser!.id, active: true, ...extra });
    return parent.assignChore(chore.id, kid.currentUser!.id);
  }
  it("requires consent for missing proof and caps a mixed payout at half credit", async () => {
    const strict = await assignment({ photo_required: true });
    await expect(kid.markComplete(strict.id, undefined, "bank", "", true)).rejects.toThrow();
    const a = await assignment({ photo_required: true, photo_half_credit: true, pay_mode: "both", reward_minutes: 15 });
    await expect(kid.markComplete(a.id)).rejects.toThrow();
    const grit = await kid.getBalance(kid.currentUser!.id);
    const submitted = await kid.markComplete(a.id, undefined, "bank", "I skipped the photo", true);
    expect(submitted.photo_half_credit).toBe(true);
    await expect(kid.pb.collection("assignments").update(a.id, { photo_half_credit: false })).rejects.toThrow();
    await expect(kid.pb.collection("assignments").update(a.id, { chore: strict.chore })).rejects.toThrow();
    const approved = await parent.approveAssignment(a.id);
    expect(approved.credit_percent).toBe(50);
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(grit + 10); // Half chore pay plus the first-chore badge.
    const bank = await kid.getTimeBank(kid.currentUser!.id);
    expect(bank.ledger.find((row) => row.assignment === a.id && row.kind === "earn")?.minutes).toBe(5);
  });

  it("keeps the half-credit cap on a reopened approval after its chore setting changes", async () => {
    const a = await assignment({ photo_required: true, photo_half_credit: true });
    await kid.markComplete(a.id, undefined, "bank", "", true);
    await parent.approveAssignment(a.id);
    await parent.updateChore(a.chore, { photo_half_credit: false });
    await expect(parent.undoApproval(a.id)).resolves.toMatchObject({ status: "completed", photo_half_credit: true });
    await expect(parent.approveAssignment(a.id)).resolves.toMatchObject({ credit_percent: 50 });
  });

  it("restores full credit after a parent sends it back and the kid adds fresh proof", async () => {
    const a = await assignment({ photo_required: true, photo_half_credit: true });
    await kid.markComplete(a.id, undefined, "bank", "", true);
    await parent.rejectAssignment(a.id, "Add a photo for full credit");
    await expect(kid.markComplete(a.id, undefined, "bank", "", true)).rejects.toThrow();
    await kid.pb.collection("assignments").update(a.id, completionFormWithPhoto());
    const approved = await parent.approveAssignment(a.id);
    expect(approved.photo_half_credit).toBe(false);
    expect(approved.credit_percent).toBe(100);
  });

  it("atomically rejects with photos and protects the files from siblings", async () => {
    const a = await assignment();
    await kid.markComplete(a.id);
    const invalid = new FormData();
    invalid.append("photos", new Blob(["not a photo"], { type: "text/plain" }), "invalid.txt");
    await expect(parent.rejectAssignment(a.id, "Please redo this", invalid)).rejects.toThrow();
    expect((await parent.getConversationAssignment(a.id)).status).toBe("completed");
    expect((await kid.listChoreMessages(a.id)).some((message) => message.kind === "rejected")).toBe(false);

    function photos() {
      const form = new FormData();
      const photo = completionFormWithPhoto().get("photo") as File;
      form.append("photos", photo, "reference.jpg");
      form.append("photos", photo, "second.jpg");
      return form;
    }
    await expect(kid.rejectAssignment(a.id, "Not allowed", photos())).rejects.toThrow();
    await parent.rejectAssignment(a.id, "Please redo this", photos());
    const rejected = (await kid.listChoreMessages(a.id)).find((message) => message.kind === "rejected")!;
    expect(rejected.body).toBe("Please redo this");
    expect(rejected.denial_photos).toHaveLength(2);
    const photoUrl = (await kid.denialPhotoUrls(rejected))[0]!;
    expect((await fetch(photoUrl)).ok).toBe(true);
    expect((await fetch((await parent.denialPhotoUrls(rejected))[0]!)).ok).toBe(true);
    const sibling = new PaydirtClient(url);
    await sibling.login("child2@test.local", "password123");
    expect(await sibling.listChoreMessages(a.id)).toEqual([]);
    const deniedUrl = new URL(photoUrl);
    deniedUrl.searchParams.set("token", await sibling.pb.files.getToken());
    expect((await fetch(deniedUrl)).ok).toBe(false);
    deniedUrl.search = "";
    expect((await fetch(deniedUrl)).ok).toBe(false);
  });

  it("awards partial credit and stores the parent's reference photo on the approval", async () => {
    const a = await assignment();
    await kid.markComplete(a.id);
    const balance = await kid.getBalance(kid.currentUser!.id);
    const invalid = new FormData();
    invalid.append("photos", new Blob(["invalid"], { type: "text/plain" }), "invalid.txt");
    await expect(parent.approveAssignment(a.id, 50, "See photo", invalid)).rejects.toThrow();
    expect((await parent.getConversationAssignment(a.id)).status).toBe("completed");
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(balance);
    const photos = new FormData();
    photos.append("photos", completionFormWithPhoto().get("photo") as File, "reference.jpg");
    const approved = await parent.approveAssignment(a.id, 50, "See photo", photos);
    expect(approved).toMatchObject({ status: "approved", credit_percent: 50 });
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(balance + 5);
    const feedback = (await kid.listChoreMessages(a.id)).find((message) => message.kind === "approved")!;
    expect(feedback.body).toBe("See photo");
    expect(feedback.denial_photos).toHaveLength(1);
    expect((await fetch((await kid.denialPhotoUrls(feedback))[0]!)).ok).toBe(true);
  });

  it.each([false, true])("accepts explained timed work without completed timer proof (started=%s)", async (started) => {
    const a = await assignment({ timer_minutes: 30, photo_required: started });
    if (started) await kid.startChoreTimer(a.id);
    const balance = await kid.getBalance(kid.currentUser!.id);
    const badgeGrit = async () => (await kid.listEarnedBadges(kid.currentUser!.id)).reduce((sum, row) => sum + (row.reward || 0), 0);
    const badgesBefore = await badgeGrit();
    await expect(kid.markComplete(a.id)).rejects.toThrow();
    const form = started ? completionFormWithPhoto() : new FormData();
    form.set("status", "completed");
    form.set("submission_note", "I practiced soccer outside and forgot the timer.");
    form.set("completed_at", "2099-01-01T00:00:00Z");
    await kid.pb.collection("assignments").update(a.id, form);
    const submitted = await parent.getConversationAssignment(a.id);
    expect(submitted.status).toBe("completed");
    expect(timerEvidence(submitted)).toBe(started ? "Timer incomplete" : "Timer not used");
    expect(new Date(submitted.completed_at!.replace(" ", "T")).getTime()).toBeLessThanOrEqual(Date.now());
    expect(submitted.submission_note).toContain("practiced soccer");
    expect(!!submitted.photo).toBe(started);
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(balance);
    await expect(kid.pb.collection("assignments").update(a.id, { completed_at: "2099-01-01T00:00:00Z" })).rejects.toThrow();
    await expect(kid.pb.collection("assignments").update(a.id, { timer_minutes: 1 })).rejects.toThrow();
    await parent.rejectAssignment(a.id, "Please add one more detail.");
    const retry = completionFormWithPhoto();
    retry.set("submission_note", "I practiced soccer again and included a photo.");
    await kid.pb.collection("assignments").update(a.id, retry);
    expect(timerEvidence(await parent.getConversationAssignment(a.id))).toBe(started ? "Timer incomplete" : "Timer not used");
    await parent.approveAssignment(a.id);
    // A returned-then-approved chore can cross a Comeback Kid tier; its Grit bonus is not chore pay.
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(balance + 10 + (await badgeGrit() - badgesBefore));
    expect((await parent.listChoreMessages(a.id))[0]?.body).toContain("practiced soccer");
  });

  it("keeps the normal completed timer path free of extra explanation", async () => {
    const a = await assignment({ timer_minutes: 1 });
    await kid.startChoreTimer(a.id);
    const db = new DatabaseSync(join(root, "data/data.db"));
    try { db.prepare("UPDATE assignments SET timer_started_at = ? WHERE id = ?").run(new Date(Date.now() - 120000).toISOString().replace("T", " "), a.id); }
    finally { db.close(); }
    await kid.markComplete(a.id);
    expect(timerEvidence(await parent.getConversationAssignment(a.id))).toBe("Timer completed");
  });

  it("limits new messages per participant/thread, permits retries and decisions, and recovers after the window", async () => {
    const a = await assignment();
    const first = await kid.sendChoreMessage(a.id, "Message 0", "rate_limit_child_000");
    for (let i = 1; i < 20; i++) await kid.sendChoreMessage(a.id, `Message ${i}`, `rate_limit_child_${String(i).padStart(3, "0")}`);
    await expect(kid.sendChoreMessage(a.id, "Message 20", "rate_limit_child_020")).rejects.toMatchObject({ status: 429 });
    expect(await kid.sendChoreMessage(a.id, "Message 0", "rate_limit_child_000")).toEqual(first);
    await parent.sendChoreMessage(a.id, "A parent can still reply", "rate_limit_parent_reply");
    const other = await assignment();
    await kid.sendChoreMessage(other.id, "Another thread is independent", "rate_limit_other_thread");
    const sibling = new PaydirtClient(url);
    await sibling.login("child2@test.local", "password123");
    const siblingTask = await parent.assignChore(other.chore, sibling.currentUser!.id);
    await sibling.sendChoreMessage(siblingTask.id, "My thread is independent", "rate_limit_sibling_thread");
    await kid.markComplete(a.id);
    await parent.rejectAssignment(a.id, "Please check the corner.");
    await kid.pb.collection("assignments").update(a.id, completionFormWithPhoto());
    await parent.approveAssignment(a.id);
    expect((await kid.getConversationAssignment(a.id)).status).toBe("approved");
    const db = new DatabaseSync(join(root, "data/data.db"));
    try { db.prepare("UPDATE chore_messages SET created = ? WHERE assignment = ? AND author = ? AND kind = 'message'").run(new Date(Date.now() - 11 * 60000).toISOString().replace("T", " "), a.id, kid.currentUser!.id); }
    finally { db.close(); }
    await kid.sendChoreMessage(a.id, "The window has passed", "rate_limit_after_window");
    expect((await kid.listChoreMessages(a.id)).filter((m) => m.body === "Message 0")).toHaveLength(1);
  });

  it("separates questions and replies from approval, preserves decision history, and permits later replies", async () => {
    const a = await assignment();
    await kid.markComplete(a.id, undefined, "bank", "I cleaned the corners too.");
    const before = await kid.getConversationAssignment(a.id);
    const grit = await kid.getBalance(kid.currentUser!.id);
    await parent.sendChoreMessage(a.id, "Did you wipe under the tray?", "parent_question_key");
    await parent.sendChoreMessage(a.id, "Did you wipe under the tray?", "parent_question_key");
    await kid.sendChoreMessage(a.id, "Yes, underneath too.", "child_answer_key");
    const unchanged = await kid.getConversationAssignment(a.id);
    expect(unchanged.status).toBe(before.status);
    expect(unchanged.updated).toBe(before.updated);
    expect(unchanged.timer_started_at).toBe(before.timer_started_at);
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(grit);
    const rows = await kid.listChoreMessages(a.id);
    expect(rows.map((r) => r.kind)).toEqual(["submitted", "message", "message"]);
    expect(rows[0]?.body).toBe("I cleaned the corners too.");
    expect(rows[1]?.author).toBe(parent.currentUser!.id);
    await parent.approveAssignment(a.id, 100, "Looks great.");
    await kid.sendChoreMessage(a.id, "Thank you!", "after_approval_reply");
    expect((await kid.getConversationAssignment(a.id)).status).toBe("approved");
    expect(await kid.getBalance(kid.currentUser!.id)).toBe(grit + 10);
    expect((await kid.listChoreMessages(a.id)).map((r) => r.kind)).toEqual(["submitted", "message", "message", "approved", "message"]);
    expect((await kid.listChoreMessages(a.id))[3]?.body).toBe("Looks great.");
  });
  it("enforces private immutable messages and server-owned author, time, and ordering", async () => {
    const a = await assignment();
    const sent = await kid.sendChoreMessage(a.id, "Private question", "private_question_key");
    const sibling = new PaydirtClient(url); await sibling.login("child2@test.local", "password123");
    expect(await sibling.listChoreMessages(a.id)).toHaveLength(0);
    await expect(sibling.pb.collection("chore_messages").getOne(sent.id)).rejects.toThrow();
    await expect(sibling.sendChoreMessage(a.id, "Forged", "sibling_forgery_key")).rejects.toThrow();
    await expect(kid.pb.collection("chore_messages").create({ assignment: a.id, child: kid.currentUser!.id, author: parent.currentUser!.id, body: "Forged" })).rejects.toThrow();
    await expect(kid.pb.collection("chore_messages").update(sent.id, { body: "Changed" })).rejects.toThrow();
    await expect(parent.pb.collection("chore_messages").delete(sent.id)).rejects.toThrow();
    await expect(parent.pb.collection("assignments").delete(a.id)).rejects.toThrow();
    await expect(parent.sendChoreMessage(a.id, " ", "empty_message_key")).rejects.toThrow();
    await expect(parent.sendChoreMessage(a.id, "x".repeat(1001), "oversized_message_key")).rejects.toThrow();
    await expect(parent.sendChoreMessage(a.id, "Valid", "short")).rejects.toThrow();
    await expect(kid.sendChoreMessage(a.id, "Different", "private_question_key")).rejects.toThrow();
    const row = (await kid.listChoreMessages(a.id))[0]!;
    expect(row.author).toBe(kid.currentUser!.id); expect(row.author_role).toBe("child"); expect(row.sequence).toBe(1);
  });
  it("keeps legacy feedback fields private in assignment responses", async () => {
    const a = await assignment(); await kid.markComplete(a.id);
    await parent.rejectAssignment(a.id, "Private parent feedback");
    await kid.respondToRejection(a.id, "Private kid reply");
    const sibling = new PaydirtClient(url); await sibling.login("child2@test.local", "password123");
    // Siblings only see the row at all when the household shares stats.
    await parent.updateHousehold(parent.currentUser!.household, { kids_see_stats: true });
    const visible = await sibling.pb.collection("assignments").getOne(a.id);
    await parent.updateHousehold(parent.currentUser!.household, { kids_see_stats: false });
    expect(visible).not.toHaveProperty("rejection_message");
    expect(visible).not.toHaveProperty("kid_response");
    expect((await kid.getConversationAssignment(a.id)).rejection_message).toBe("Private parent feedback");
  });

  it("denies a parent outside the household access to the conversation", async () => {
    const a = await assignment(); const message = await kid.sendChoreMessage(a.id, "Private household message", "private_household_key");
    const household = await admin.collection("households").create({ name: "Other household" });
    await admin.collection("users").create({ email: "outside-parent@test.local", password: "password123", passwordConfirm: "password123", verified: true,
      role: "parent", household: household.id, display_name: "Outside parent" });
    const outside = new PaydirtClient(url); await outside.login("outside-parent@test.local", "password123");
    expect(await outside.listChoreMessages(a.id)).toHaveLength(0);
    await expect(outside.pb.collection("chore_messages").getOne(message.id)).rejects.toThrow();
    await expect(outside.sendChoreMessage(a.id, "No access", "outside_parent_key")).rejects.toThrow();
  });

  it("serializes concurrent sends and dedupes uncertain retries without gaps or double notifications", async () => {
    const a = await assignment();
    await Promise.all([
      parent.sendChoreMessage(a.id, "Question", "concurrent_parent_msg"),
      kid.sendChoreMessage(a.id, "Reply", "concurrent_child_msg"),
      kid.sendChoreMessage(a.id, "Reply", "concurrent_child_msg"),
    ]);
    expect((await parent.listChoreMessages(a.id)).map((r) => r.sequence)).toEqual([1, 2]);
    const source = "assignments:" + a.id + ":conversation";
    const inbox = (await parent.listInbox(parent.currentUser!.id, 200)).filter((r) => r.source === source);
    expect(inbox).toHaveLength(1);
    const coParent = new PaydirtClient(url); await coParent.login("parent2@test.local", "password123");
    expect((await coParent.listInbox(coParent.currentUser!.id, 200)).filter((r) => r.source === source)).toHaveLength(2);
  });
  it("preserves returned/reopened events and prevents duplicate approval decisions", async () => {
    const a = await assignment();
    await kid.markComplete(a.id);
    await parent.rejectAssignment(a.id, "Please wipe the edge.");
    await kid.sendChoreMessage(a.id, "Which edge?", "returned_chore_question");
    const form = completionFormWithPhoto();
    form.set("submission_note", "The back edge is clean.");
    await kid.pb.collection("assignments").update(a.id, form);
    await Promise.allSettled([parent.approveAssignment(a.id), parent.approveAssignment(a.id)]);
    const approved = (await parent.listChoreMessages(a.id)).filter((r) => r.kind === "approved");
    expect(approved).toHaveLength(1);
    await parent.undoApproval(a.id);
    expect((await kid.listChoreMessages(a.id)).map((r) => r.kind)).toEqual(["submitted", "rejected", "message", "submitted", "approved", "reopened"]);
  });
  it("keeps personal archives independent of participants and retains complete thread recovery", async () => {
    const a = await assignment(); await kid.markComplete(a.id); await parent.approveAssignment(a.id);
    await kid.sendChoreMessage(a.id, "Keep this in history", "archived_thread_reply");
    const archive = await parent.archiveItem("assignment", a.id);
    expect((await kid.listChoreMessages(a.id)).some((r) => r.body === "Keep this in history")).toBe(true);
    await parent.sendChoreMessage(a.id, "Still here", "parent_archived_reply");
    expect((await parent.listArchivesPage()).items.some((r) => r.assignment === a.id)).toBe(true);
    await parent.restoreArchivedItem(archive.id);
    expect(await parent.listChoreMessages(a.id)).toHaveLength(4);
  });
  it("does not expose a previous kid's messages after reassignment", async () => {
    const a = await assignment(); await kid.sendChoreMessage(a.id, "Original kid's private note", "before_reassignment_msg");
    await kid.markComplete(a.id, undefined, "bank", "Original submission note");
    await parent.rejectAssignment(a.id, "Parent feedback for the original kid");
    await kid.respondToRejection(a.id, "Original kid's earlier reply");
    const sibling = new PaydirtClient(url); await sibling.login("child2@test.local", "password123");
    await parent.pb.collection("assignments").update(a.id, { child: sibling.currentUser!.id });
    expect(await sibling.listChoreMessages(a.id)).toHaveLength(0);
    const reassigned = await sibling.getConversationAssignment(a.id);
    expect(reassigned.rejection_message || "").toBe("");
    expect(reassigned.kid_response || "").toBe("");
    expect(reassigned.submission_note || "").toBe("");
    await sibling.sendChoreMessage(a.id, "New kid's message", "after_reassignment_msg");
    expect((await kid.listChoreMessages(a.id)).map((r) => r.body)).toEqual(["Original kid's private note", "Original submission note", "Parent feedback for the original kid", "Original kid's earlier reply"]);
    expect((await parent.listChoreMessages(a.id)).length).toBe(5);
    await expect(kid.sendChoreMessage(a.id, "Cannot send now", "old_owner_new_message")).rejects.toThrow();
  });
  it("migrates legacy feedback without rewriting it, then refuses to roll populated threads back", async () => {
    const a = await assignment(); await kid.markComplete(a.id);
    await parent.rejectAssignment(a.id, "Earlier parent request");
    await kid.respondToRejection(a.id, "Earlier kid reply");
    await kid.pb.collection("assignments").update(a.id, completionFormWithPhoto());
    await parent.approveAssignment(a.id, 100, "Earlier approval praise");
    const exit = new Promise<void>((done) => server!.once("exit", () => done())); server!.kill(); await exit;
    const dbPath = join(root, "data/data.db");
    const fixture = new DatabaseSync(dbPath);
    try {
      fixture.prepare("DELETE FROM chore_messages").run();
      removeBadgePayoutFixtures(fixture);
    } finally { fixture.close(); }
    const binary = join(repo, "pocketbase/pocketbase");
    const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
    // Roll back through conversation storage (45).
    execFileSync(binary, ["migrate", "down", rollbackCount(repo, 1717000045), ...args], { input: "y\n", stdio: ["pipe", "ignore", "ignore"] });
    execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
    const db = new DatabaseSync(dbPath);
    try {
      const rows = db.prepare("SELECT kind, body, created FROM chore_messages WHERE assignment = ? ORDER BY sequence").all(a.id);
      expect(rows.map((r) => r.body)).toEqual(["", "Earlier parent request", "Earlier kid reply", "Earlier approval praise"]);
      const legacyDates = db.prepare("SELECT completed_at, approved_at FROM assignments WHERE id = ?").get(a.id)!;
      expect(rows[0]?.created).toBe(legacyDates.completed_at);
      expect(rows[3]?.created).toBe(legacyDates.approved_at);
      expect(db.prepare("SELECT approval_comment, kid_response FROM assignments WHERE id = ?").get(a.id)).toMatchObject({ approval_comment: "Earlier approval praise", kid_response: "Earlier kid reply" });
    } finally { db.close(); }
    expect(() => execFileSync(binary, ["migrate", "down", rollbackCount(repo, 1717000045), ...args], { input: "y\n", stdio: ["pipe", "ignore", "ignore"] })).toThrow();
  });

});
