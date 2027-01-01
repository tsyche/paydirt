import { DatabaseSync } from "node:sqlite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import PocketBase from "pocketbase";
import { activityRange, getHouseholdTimeZone, PaydirtClient, setHouseholdTimeZone, type User } from "@paydirt/shared";
import { timeBankOccupiedMinutes, timeBankTotals } from "@paydirt/shared";


import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestInstance, type ReactTestRenderer } from "react-test-renderer";

const appStateListeners = vi.hoisted(() => new Set<(state: string) => void>());
const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => storage.get(key) || null,
  setItem: async (key: string, value: string) => { storage.set(key, value); },
  removeItem: async (key: string) => { storage.delete(key); },
} }));
vi.mock("react-native-sse", async () => ({ default: (await import("eventsource")).EventSource }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: ReactNode }) => createElement("main", null, children) }));
vi.mock("@expo/vector-icons", () => ({ MaterialCommunityIcons: () => null }));
vi.mock("expo-device", () => ({ deviceType: 1, DeviceType: { TABLET: 2 } }));
vi.mock("expo-notifications", () => ({}));
vi.mock("expo-image-picker", () => ({}));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("@react-native-community/datetimepicker", () => ({ DateTimePickerAndroid: { open() {} } }));
const chooseAlert = vi.hoisted(() => ({ index: -1, message: "" }));
vi.mock("react-native", () => ({
  ScrollView: ({ children, ...props }: { children: ReactNode }) => createElement("div", props, children),
  Pressable: ({ children, ...props }: { children: ReactNode | ((state: { pressed: boolean }) => ReactNode) }) =>
    createElement("button", props, typeof children === "function" ? children({ pressed: false }) : children),
  TouchableOpacity: (props: object) => createElement("button", props),
  Image: () => null,
  Platform: { OS: "android" },
  useWindowDimensions: () => ({ width: 400 }),
  useColorScheme: () => "light",
  RefreshControl: () => null,
  Text: ({ children }: { children: ReactNode }) => createElement("span", null, children),
  Animated: {
    Value: class { setValue() {} },
    View: ({ children, ...props }: { children: ReactNode }) => createElement("div", props, children),
  },
  PanResponder: { create: () => ({ panHandlers: {} }) },
  AccessibilityInfo: { isReduceMotionEnabled: async () => false },
  BackHandler: { addEventListener: () => ({ remove() {} }) },
  Alert: {
  alert: (_title: string, message: string, buttons: { onPress?: () => void }[]) => {
    chooseAlert.message = message;
    buttons.at(chooseAlert.index)?.onPress?.();
  },
}, AppState: {
  currentState: "active",
  addEventListener: (_event: string, listener: (state: string) => void) => {
    appStateListeners.add(listener);
    return { remove: () => appStateListeners.delete(listener) };
  },
}, View: ({ children, ...props }: { children: ReactNode }) => createElement("div", props, children), StyleSheet: { create: (s: unknown) => s } }));
vi.mock("react-native-paper", () => {
  const Container = ({ children }: { children: ReactNode }) => createElement("section", null, children);
  return {
    Appbar: {
      Header: Container,
      Action: (props: object) => createElement("button", props),
      BackAction: (props: object) => createElement("button", props),
      Content: ({ title }: { title: string }) => createElement("h1", null, title),
    },
    Banner: Container,
    Badge: Container,
    Snackbar: Container,
    Chip: Container,
    List: {
      Accordion: ({ title, expanded, onPress, children }: {
        title: string; expanded: boolean; onPress: () => void; children: ReactNode;
      }) => createElement("section", null, createElement("button", { onPress }, title), expanded ? children : null),
      Item: Container,
      Icon: Container,
    },
    SegmentedButtons: (props: object) => createElement("select", props),
    BottomNavigation: { Bar: (props: object) => createElement("nav", props) },
    Menu: Object.assign(({ visible, anchor, children }: { visible: boolean; anchor: ReactNode; children: ReactNode }) => createElement("section", null, anchor, visible ? children : null), { Item: (props: object) => createElement("button", props) }),
    Surface: Container,
    Portal: Container,
    Dialog: Object.assign(({ visible, children, ...props }: { visible: boolean; children: ReactNode }) => visible ? createElement("section", props, children) : null, {
      Title: Container, ScrollArea: Container, Actions: Container,
      Content: ({ children, ...props }: { children: ReactNode }) => createElement("section", props, children),
    }),
    Card: Object.assign(Container, { Content: Container }),
    Text: ({ children, style, numberOfLines }: {
      children: ReactNode; style: unknown; numberOfLines?: number;
    }) => createElement("span", { style, numberOfLines } as object, children),
    HelperText: Container,
    TextInput: (props: object) => createElement("input", props),
    Button: (props: object) => createElement("button", props),
    Switch: (props: object) => createElement("input", props),
    Icon: () => null, IconButton: (props: object) => createElement("button", props), ProgressBar: () => null,
    useTheme: () => ({ colors: { secondaryContainer: "#c3efd2", onSecondaryContainer: "#102f20" } }),
  };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Native adapters are the boundary; components, hooks, client, SQLite and
// server business logic are real. Never contacts Google or a desktop browser.
describe("Native earned-time controls (real PocketBase)", () => {
  const repo = resolve(import.meta.dirname, "../../..");
  const root = mkdtempSync(join(tmpdir(), "paydirt-fl-test-"));
  const queue = join(root, "familylink");
  let server: ChildProcess | undefined;
  let admin: PocketBase;
  let parent: PaydirtClient;
  let kid: PaydirtClient;
  let url: string;
  let stopReachability: () => void;
  let EarnedTimeBank: typeof import("./EarnedTimeBank").EarnedTimeBank;
  let MyBank: typeof import("./MyBank").MyBank;

  beforeAll(async () => {
    const reservation = createServer();
    await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
    const port = (reservation.address() as { port: number }).port;
    await new Promise<void>((done) => reservation.close(() => done()));
    url = `http://127.0.0.1:${port}`;
    const hooks = join(root, "hooks");
    cpSync(join(repo, "pocketbase/pb_hooks"), hooks, { recursive: true });
    writeFileSync(join(hooks, "test-delivery.pb.js"), `
      routerAdd("POST", "/test/delivery/{id}", (e) => {
        const row = e.app.findRecordById("time_grants", e.request.pathValue("id"));
        const body = e.requestInfo().body;
        row.set("grant_status", body.status);
        if (body.seconds !== undefined) row.set("grant_delivered_seconds", body.seconds);
        e.app.save(row);
        return e.json(200, {});
      }, $apis.requireSuperuserAuth());
    `);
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
    admin = new PocketBase(url);
    await admin.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
    parent = new PaydirtClient(url);
    vi.stubEnv("EXPO_PUBLIC_POCKETBASE_URL", url);
    const mobile = await import("../lib/client");
    stopReachability = mobile.reachability.stop;
    kid = mobile.client;
    EarnedTimeBank = (await import("./EarnedTimeBank")).EarnedTimeBank;
    MyBank = (await import("./MyBank")).MyBank;
    await parent.login("parent1@test.local", "password123");
    await kid.login("child1@test.local", "password123");
    await parent.pb.collection("users").update(kid.currentUser!.id, { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    await parent.pb.collection("households").update(parent.currentUser!.household, { grant_weekday_window: "none", grant_weekend_window: "none" });
  }, 20_000);

  afterAll(async () => {
    stopReachability?.();
    await kid?.pb.realtime.unsubscribe();
    vi.unstubAllEnvs();
    if (server && server.exitCode === null) {
      const exited = new Promise<void>((done) => server!.once("exit", () => done()));
      server.kill();
      await exited;
    }
    rmSync(root, { recursive: true, force: true });
  });



  const text = (view: ReactTestRenderer) => {
    const flatten = (node: unknown): string => {
      if (typeof node === "string" || typeof node === "number") return String(node);
      if (Array.isArray(node)) return node.map(flatten).join(" ");
      return node && typeof node === "object" ? flatten((node as { children?: unknown }).children) : "";
    };
    return flatten(view.toJSON()).replace(/\s+/g, " ");
  };
  async function settle(view: ReactTestRenderer, expected: string) {
    for (let i = 0; i < 100; i++) {
      await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      if (text(view).includes(expected) && view.root.findAllByType("button").every((b) => !b.props.loading)) return;
    }
    expect(text(view)).toContain(expected);
  }
  it("renders the kid preview under the parent session without kid actions", async () => {
    const { KidPreview } = await import("../screens/KidPreview");
    const previewKid = await parent.pb.collection("users").getOne<NonNullable<typeof kid.currentUser>>(kid.currentUser!.id);
    const streak = await admin.collection("streak_history").create({
      child: previewKid.id, first_day: "2026-01-01", last_day: "2026-01-03", days: 3,
      milestones: { 3: { amount: 5, currency: "Grit" } },
    });
    const alert = await admin.collection("inbox").create({ user: previewKid.id, title: "Visible in kid preview" });
    const close = vi.fn();
    let view!: ReactTestRenderer;
    await kid.login("parent1@test.local", "password123");
    try {
      await act(async () => {
        view = create(<KidPreview kid={{ ...previewKid, simplified_mode: false }} onClose={close} />);
      });
      expect(text(view)).toContain(`Viewing as ${previewKid.display_name}`);
      expect(text(view)).toContain("Read-only preview");
      expect(view.root.findAllByType("div").find((node) => node.props.testID === "kid-preview-banner")?.props.style).toContainEqual({ backgroundColor: "#c3efd2" });
      expect(text(view)).not.toContain(`Hi, ${previewKid.display_name}`);
      await settle(view, "Saving for");
      expect(view.root.findAllByType("button").find((b) => b.props.accessibilityLabel === "Ask to spend")?.props.disabled).toBe(true);
      const mainScroll = () => view.root.findAllByType("div").find((node) => node.props.refreshControl);
      const homeScroll = mainScroll();
      expect(homeScroll).toBeDefined();
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "chores" } }));
      await settle(view, "Take out trash");
      expect(mainScroll()).toBeDefined();
      expect(mainScroll()).not.toBe(homeScroll);
      const choreHeading = view.root.findAllByType("div").find((node) =>
        node.children.some((child) => typeof child !== "string" && child.props.children === "My chores"),
      );
      expect(choreHeading?.props.style).toMatchObject({ flexWrap: "wrap" });
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "home" } }));
      expect(text(view).indexOf("Streak history")).toBeLessThan(text(view).indexOf("Badges"));
      const badge = view.root.findAllByType("button").find((item) => item.props.accessibilityLabel === "Show all badges");
      const badgeSize = Object.assign({}, ...(badge?.props.style ?? []));
      expect(badgeSize.width).toBeGreaterThan(0);
      expect(badgeSize.height).toBe(badgeSize.width);
      expect(badgeSize.borderRadius).toBeGreaterThan(0);
      const badgeShelf = view.root.findAllByType("div").find((node) => node.props.horizontal && node.findAllByType("button").includes(badge!));
      expect(badgeShelf?.props.contentContainerStyle).toMatchObject({ alignItems: "center" });
      await act(async () => badge!.props.onPress());
      const firstChore = view.root.findAllByType("button").find((node) => node.props.accessibilityLabel === "First chore");
      await act(async () => firstChore!.props.onPress());
      expect(text(view)).toContain("Get 1 chore approved.");
      expect(text(view)).toContain("First-unlock bonus: 5 Grit, subject to bank capacity.");
      expect(text(view)).toContain("Progress: 0/1");
      await act(async () => button(view, "Back to all badges").props.onPress());
      await act(async () => button(view, "Close").props.onPress());
      await act(async () => button(view, "Streak history").props.onPress());
      await settle(view, "Day 3 reward");
      expect(text(view)).toContain("3 days");
      expect(text(view)).toContain("+5 Grit");
      expect(text(view)).not.toContain("2026-01-01");
      await act(async () => button(view, "Close").props.onPress());
      const alerts = view.root.findAllByType("button").find((b) => b.props.accessibilityLabel === "Alerts")!;
      await act(async () => alerts.props.onPress());
      await settle(view, "Visible in kid preview");
      expect(button(view, "Send test").props.disabled).toBe(true);
      await act(async () => button(view, "Done").props.onPress());
      expect(kid.currentUser?.role).toBe("parent");
      await act(async () => view.root.findByProps({ accessibilityLabel: "Exit kid view" }).props.onPress());
      expect(close).toHaveBeenCalledOnce();
    } finally {
      await act(async () => view?.unmount());
      await admin.collection("streak_history").delete(streak.id);
      await admin.collection("inbox").delete(alert.id);
      await kid.login("child1@test.local", "password123");
    }
  });

  it("uses the simplified kid layout with its bank and disabled screen-time requests", async () => {
    const simpleKid = (await parent.listChildren(parent.currentUser!.household)).find((child) => child.simplified_mode)!;
    const goal = await parent.createGoal(simpleKid.id, "Preview savings goal", 50);
    const { KidPreview } = await import("../screens/KidPreview");
    let view!: ReactTestRenderer;
    await kid.login("parent1@test.local", "password123");
    try {
      await act(async () => { view = create(<KidPreview kid={simpleKid} onClose={() => {}} />); });
      await settle(view, "Preview savings goal");
      expect(text(view)).toContain(`Viewing as ${simpleKid.display_name}`);
      expect(view.root.findAllByType("div").find((node) => node.props.testID === "kid-preview-banner")?.props.style).toContainEqual({ backgroundColor: "#c3efd2" });
      expect(text(view)).toContain("We’re out of something");
      expect(text(view)).toContain("Saving for");
      expect(button(view, "15 min").props.disabled).toBe(true);
      expect(view.root.findAllByType("nav")).toHaveLength(0);
    } finally {
      if (view) await act(async () => view.unmount());
      await parent.deleteGoal(goal.id);
      await kid.login("child1@test.local", "password123");
    }
  });

  it("scopes kid preview reads to the child and keeps alerts and archives read-only", async () => {
    const childId = kid.currentUser!.id;
    const sibling = new PaydirtClient(url);
    await sibling.login("child2@test.local", "password123");
    const siblingId = sibling.currentUser!.id;
    const childAlert = await admin.collection("inbox").create({ user: childId, title: "Child-only preview alert" });
    const siblingAlert = await admin.collection("inbox").create({ user: siblingId, title: "Sibling-only preview alert" });
    const archived = await kid.archiveItem("inbox", childAlert.id);
    const item = await kid.requestShoppingItem("Preview Macaroni");
    const siblingItem = await sibling.requestShoppingItem("Preview Soup");
    const outside = await admin.collection("households").create({ name: "Other preview household" });
    const outsideParent = await admin.collection("users").create({
      email: "preview-outsider@test.local", password: "password123", passwordConfirm: "password123",
      role: "parent", household: outside.id, display_name: "Outside parent",
    });
    const outsider = new PaydirtClient(url);
    await outsider.login("preview-outsider@test.local", "password123");
    try {
      expect(await parent.listInbox(childId)).not.toEqual(expect.arrayContaining([expect.objectContaining({ id: childAlert.id })]));
      const page = await parent.listArchivesPage(undefined, 5, "inbox", childId);
      expect(page.items).toEqual([expect.objectContaining({ id: archived.id, expand: { inbox: expect.objectContaining({ id: childAlert.id }) } })]);
      expect(await outsider.listArchivesPage(undefined, 5, "inbox", childId)).toMatchObject({ items: [] });
      expect(await outsider.listInbox(siblingId)).toEqual([]);
      expect(await sibling.listArchivedIds("inbox", childId)).toEqual([]);
      await expect(parent.restoreArchivedItem(archived.id)).rejects.toThrow();
      await expect(parent.deleteInboxItem(siblingAlert.id)).rejects.toThrow();
      expect((await parent.listShoppingItems(childId)).map((row) => row.id)).toEqual([item.id]);
      await expect(outsider.listShoppingItems(childId)).rejects.toThrow();
      await expect(sibling.listShoppingItems(childId)).rejects.toThrow();
    } finally {
      await kid.restoreArchivedItem(archived.id);
      await admin.collection("inbox").delete(childAlert.id);
      await admin.collection("inbox").delete(siblingAlert.id);
      await admin.collection("shopping_items").delete(item.id);
      await admin.collection("shopping_items").delete(siblingItem.id);
      await admin.collection("users").delete(outsideParent.id);
      await admin.collection("households").delete(outside.id);
    }
  });

  it("lets a kid request a staple and a parent mark it bought from the mobile list", async () => {
    const { ShoppingListButton } = await import("./ShoppingList");
    for (let i = 0; i < 3; i++) {
      const { id } = await kid.requestShoppingItem("Pasta");
      await parent.resolveShoppingItem(id, "dismissed");
    }
    let view!: ReactTestRenderer;
    try {
      await act(async () => { view = create(<ShoppingListButton simple />); });
      await act(async () => button(view, "We’re out of something").props.onPress());
      await settle(view, "No items to buy.");
      expect(gapBetween(view.root.findByType("input"), button(view, "Add item"))).toBeGreaterThanOrEqual(8);
      await act(async () => button(view, "Pasta").props.onPress());
      await settle(view, "My requests Pasta");
      expect(text(view)).not.toContain("Bought");
      await act(async () => view.unmount());

      await kid.login("parent1@test.local", "password123");
      await act(async () => { view = create(<ShoppingListButton parent />); });
      await act(async () => button(view, "Shopping list").props.onPress());
      await settle(view, "Pasta Kid 1");
      await act(async () => button(view, "Bought").props.onPress());
      await settle(view, "No items to buy.");
      await act(async () => button(view, "Show history").props.onPress());
      expect(text(view)).toContain("Pasta Bought");
    } finally {
      await act(async () => view?.unmount());
      await kid.login("child1@test.local", "password123");
    }
  });

  async function earn(minutes = 30) {
    const chore = await parent.createChore({ household: parent.currentUser!.household, name: "Native bank chore", reward: 0,
      type: "oneoff", created_by: parent.currentUser!.id, active: true, pay_mode: "time", reward_minutes: minutes });
    const a = await parent.assignChore(chore.id, kid.currentUser!.id);
    await kid.markComplete(a.id); await parent.approveAssignment(a.id);
  }
  async function mount(simple: boolean) {
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(createElement(MyBank, { balance: 0, currency: "Grit", goodsRate: 1, screenRate: 1,
        assignments: [], goals: [], requests: [], simple,
        earnedTime: createElement(EarnedTimeBank, { childId: kid.currentUser!.id, kidControl: true }),
      }));
    });
    return view;
  }
  const button = (view: ReactTestRenderer, label: string) => view.root.findAllByType("button").find((b) => [b.props.children].flat().join("") === label)!;

  function gapBetween(field: ReactTestInstance, action: ReactTestInstance) {
    for (let node = field.parent; node; node = node.parent) {
      if (typeof node.type === "string" && node.findAllByType("button").includes(action)) {
        return node.props.style?.gap ?? 0;
      }
    }
    return 0;
  }

  it.each(["grit", "dollars"])("sends native payments entered in %s and shows incoming history", async (unit) => {
    const { GritTransfers } = await import("./GritTransfers");
    const sender = kid.currentUser!;
    const receiver = (await kid.listChildren(sender.household)).find((child) => child.id !== sender.id)!;
    const startingBalance = await kid.getBalance(sender.id);
    let refreshed = false;
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(createElement(GritTransfers, {
        user: sender, available: startingBalance, currency: "Grit", goodsRate: 10,
        onSent: async () => { refreshed = true; },
      }));
    });
    try {
      await act(async () => { button(view, "Send Grit").props.onPress(); });
      await settle(view, receiver.display_name);
      await act(async () => { button(view, receiver.display_name).props.onPress(); });
      if (unit === "dollars") await act(async () => button(view, "Use dollars ($)").props.onPress());
      await act(async () => { view.root.findByType("input").props.onChangeText(unit === "dollars" ? "0.25" : "2.50"); });
      await act(async () => { button(view, `Send 2.5 to ${receiver.display_name}`).props.onPress(); });
      await settle(view, `Sent 2.5 Grit to ${receiver.display_name}.`);
      expect(text(view)).toContain(`Sent to ${receiver.display_name}`);
      expect(await kid.getBalance(sender.id)).toBe(startingBalance - 2.5);
      expect(refreshed).toBe(true);
      expect(storage.has(`paydirt-grit-transfer:${sender.id}`)).toBe(false);

      const sibling = new PaydirtClient(url);
      await sibling.login("child2@test.local", "password123");
      await act(async () => { await sibling.sendGrit(sender.id, 0.5, `native-payment-reply-${unit}`); });
      await settle(view, `Received from ${receiver.display_name}`);
      expect(await kid.getBalance(sender.id)).toBe(startingBalance - 2);
    } finally {
      await act(async () => view.unmount());
    }
  });

  it("explains an unscheduled queue and preserves the bank when the kid declines", async () => {
    await earn(15);
    const current = await kid.getTimeBank(kid.currentUser!.id);
    const before = timeBankTotals(current.ledger, current.grants, current.purchases);
    const view = await mount(false);
    try {
      await settle(view, `${before.available} min saved`);
      chooseAlert.index = 0;
      chooseAlert.message = "";
      await act(async () => button(view, "Use 15 minutes").props.onPress());
      await vi.waitFor(() => expect(chooseAlert.message).toContain("No delivery window is scheduled"));
      const after = await kid.getTimeBank(kid.currentUser!.id);
      expect(timeBankTotals(after.ledger, after.grants, after.purchases)).toEqual(before);
    } finally {
      chooseAlert.index = -1;
      await act(async () => view.unmount());
    }
  });

  it.each([false, true])("redeems in 15-minute steps and restores provably unstarted time (simple=%s)", async (simple) => {
    await earn();
    const bank = await kid.getTimeBank(kid.currentUser!.id);
    const available = timeBankTotals(bank.ledger, bank.grants, bank.purchases).available;
    const view = await mount(simple);
    await settle(view, `${available} min saved`);
    const totalRows = view.root.findAllByType("span").filter((node) => /\d+ min (saved|reserved for review|requested|queued)/.test([node.props.children].flat().join("")));
    expect(totalRows).toHaveLength(1);
    await act(async () => { view.root.findAllByType("button").find((b) => b.props.accessibilityLabel === "Use 15 more minutes")!.props.onPress(); });
    await act(async () => { button(view, "Use 30 minutes").props.onPress(); });
    await settle(view, `${available - 30} min saved`);
    const after = await kid.getTimeBank(kid.currentUser!.id);
    const grant = after.grants.find((g) => g.redemption && g.minutes === 30)!;
    expect(grant.grant_status).toBe("queued");
    await act(async () => { button(view, "Return 30 undelivered minutes to savings").props.onPress(); });
    await settle(view, `${available} min saved`);
    await settle(view, "30 minutes requested · Returned to savings");
    await act(async () => view.unmount());
  });

  it.each([false, true])("caps the kid's 15-minute selector at one hour (simple=%s)", async (simple) => {
    await earn(120);
    const view = await mount(simple);
    await settle(view, "min saved");
    const more = () => view.root.findAllByType("button").find((b) => b.props.accessibilityLabel === "Use 15 more minutes")!;
    for (let i = 0; i < 3; i++) await act(async () => { more().props.onPress(); });
    expect(text(view)).toContain("60 min");
    expect(more().props.disabled).toBe(true);
    const before = await kid.getTimeBank(kid.currentUser!.id);
    const available = timeBankTotals(before.ledger, before.grants, before.purchases).available;
    await act(async () => { button(view, "Use 60 minutes").props.onPress(); });
    await settle(view, "60 minutes: Queued.");
    const after = await kid.getTimeBank(kid.currentUser!.id);
    expect(timeBankTotals(after.ledger, after.grants, after.purchases).available).toBe(available - 60);
    expect(after.grants.filter((g) => !before.grants.some((previous) => previous.id === g.id)).map((g) => g.minutes)).toEqual([60]);
    await act(async () => view.unmount());
  });

  it.each([false, true])("shows queued, partial, needs-help and confirmed delivery across remount (simple=%s)", async (simple) => {
    await earn(60);
    const before = await kid.getTimeBank(kid.currentUser!.id);
    const available = timeBankTotals(before.ledger, before.grants, before.purchases).available;
    const view = await mount(simple);
    await settle(view, `${available} min saved`);
    await act(async () => { button(view, "Use 15 minutes").props.onPress(); });
    await settle(view, "15 minutes requested · Queued");
    expect(text(view)).toContain("delivery is not yet complete");
    const after = await kid.getTimeBank(kid.currentUser!.id);
    const grant = after.grants.find((g) => !before.grants.some((old) => old.id === g.id))!;
    // The external worker is the network boundary. Persist its result on the real DB.
    await admin.send(`/test/delivery/${grant.id}`, { method: "POST", body: { status: "queued", seconds: 300 } });
    await settle(view, "5 of 15 minutes delivered");
    await admin.send(`/test/delivery/${grant.id}`, { method: "POST", body: { status: "manual" } });
    await settle(view, "15 minutes requested · Needs parent help");
    expect(text(view)).toContain("Do not request it again");
    await parent.confirmBonusGrant(grant.id);
    await settle(view, "15 minutes requested · Delivered");
    expect(text(view)).toContain(`${available - 15} min saved`);
    await act(async () => view.unmount());
    const restored = await mount(simple);
    await settle(restored, "15 minutes requested · Delivered");
    expect(text(restored)).toContain(`${available - 15} min saved`);
    await act(async () => restored.unmount());
    const final = await kid.getTimeBank(kid.currentUser!.id);
    expect(final.ledger.filter((r) => r.redemption === grant.redemption && r.kind === "reserve")).toHaveLength(1);
    expect(final.ledger.filter((r) => r.redemption === grant.redemption && r.kind === "redeem").reduce((sum, r) => sum + r.minutes, 0)).toBe(15);
  }, 15_000); // Takes about 4 s on a quiet machine, too close to the 5 s default.

  it("retries an uncertain pre-cap 120-minute request after a restart without another debit", async () => {
    await earn(120);
    const key = "native_legacy_120_request";
    const request = await kid.redeemSavedTime(60, key, true);
    const db = new DatabaseSync(join(root, "data/data.db"));
    try {
      db.exec("BEGIN");
      db.prepare("UPDATE time_redemptions SET minutes = 120 WHERE id = ?").run(request.id);
      db.prepare("UPDATE time_grants SET minutes = 120 WHERE redemption = ?").run(request.id);
      db.prepare("UPDATE time_ledger SET minutes = 120 WHERE redemption = ? AND kind = 'reserve'").run(request.id);
      db.exec("COMMIT");
    } finally { db.close(); }
    storage.set(`paydirt-time-redemption:${kid.currentUser!.id}`, JSON.stringify({ minutes: 120, key, allowQueue: true }));
    const before = await kid.getTimeBank(kid.currentUser!.id);
    const available = timeBankTotals(before.ledger, before.grants, before.purchases).available;
    const view = await mount(true);
    await settle(view, "Retry Use 120 minutes");
    await act(async () => { button(view, "Retry Use 120 minutes").props.onPress(); });
    await settle(view, "120 minutes: Queued.");
    const after = await kid.getTimeBank(kid.currentUser!.id);
    expect(timeBankTotals(after.ledger, after.grants, after.purchases).available).toBe(available);
    expect(after.ledger.filter((r) => r.redemption === request.id && r.kind === "reserve")).toHaveLength(1);
    expect(after.grants.filter((g) => g.redemption === request.id)).toHaveLength(1);
    expect(storage.has(`paydirt-time-redemption:${kid.currentUser!.id}`)).toBe(false);
    await act(async () => view.unmount());
  });

  it("persists a lost-response request across remount and retries the same reservation", async () => {
    const view = await mount(false);
    await settle(view, "min saved");
    const realFetch = globalThis.fetch;
    let loseResponse = true;
    const network = vi.spyOn(globalThis, "fetch").mockImplementation(async (...args) => {
      const response = await realFetch(...args);
      if (String(args[0]).includes("time-bank/redeem") && loseResponse) {
        loseResponse = false;
        throw new TypeError("Connection lost after server committed");
      }
      return response;
    });
    try {
      await act(async () => { button(view, "Use 15 minutes").props.onPress(); });
      await settle(view, "Retry Use 15 minutes");
      const pending = JSON.parse(storage.get(`paydirt-time-redemption:${kid.currentUser!.id}`)!);
      const before = await kid.getTimeBank(kid.currentUser!.id);
      const reserved = before.ledger.filter((r) => r.kind === "reserve").length;
      await act(async () => view.unmount());
      const restored = await mount(true);
      await settle(restored, "Retry Use 15 minutes");
      await act(async () => { button(restored, "Retry Use 15 minutes").props.onPress(); });
      await settle(restored, "Use 15 minutes");
      const after = await kid.getTimeBank(kid.currentUser!.id);
      expect(after.ledger.filter((r) => r.kind === "reserve")).toHaveLength(reserved);
      expect(await kid.pb.collection("time_redemptions").getFullList({ filter: kid.pb.filter("request_key = {:key}", { key: pending.key }) })).toHaveLength(1);
      expect(storage.has(`paydirt-time-redemption:${kid.currentUser!.id}`)).toBe(false);
      await act(async () => restored.unmount());
    } finally { network.mockRestore(); }
  });

  it("catches up saved totals on foreground after missing realtime events", async () => {
    const before = await kid.getTimeBank(kid.currentUser!.id);
    const total = timeBankTotals(before.ledger, before.grants, before.purchases).available;
    const view = await mount(false);
    await settle(view, `${total} min saved`);
    await kid.pb.realtime.unsubscribe();
    await earn(15);
    expect(text(view)).toContain(`${total} min saved`);
    await act(async () => {
      appStateListeners.forEach((listener) => listener("background"));
      appStateListeners.forEach((listener) => listener("active"));
    });
    await settle(view, `${total + 15} min saved`);
    await act(async () => view.unmount());
  });

  it("shows parent totals and history without kid spending controls", async () => {
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(EarnedTimeBank, { childId: kid.currentUser!.id })); });
    await settle(view, "Banked time:");
    expect(text(view)).not.toContain("reserved for review");
    await act(async () => { view.root.findAllByType("button").find((b) => b.props.accessibilityLabel === "Show bank details")!.props.onPress(); });
    expect(text(view)).toContain("Earned-time history");
    await settle(view, "No delivery today · ");
    expect(text(view)).toContain("15 minutes requested · Delivered");
    expect(button(view, "Use 15 minutes")).toBeUndefined();
    await act(async () => view.unmount());
  });
  it("shows parent batch results, retries failures and opens the approval trace", async () => {
    await parent.pb.collection("households").update(parent.currentUser!.household, { grant_weekday_window: "none", grant_weekend_window: "none" });
    await kid.login("child2@test.local", "password123");
    const childId = kid.currentUser!.id;
    await parent.pb.collection("users").update(childId, { fl_child_id: "123456789012", fl_device_id: "b".repeat(30) });
    await earn(30);
    const bankRequest = await kid.redeemSavedTime(15, `native-trace-${Date.now()}`, true);
    const linked = (await kid.getTimeBank(childId)).grants.find((grant) => grant.redemption === bankRequest.id)!;
    const other = await parent.giveBonusMinutes(childId, 25, "Native batch retry", `native-batch-${Date.now()}`);
    await kid.login("parent1@test.local", "password123");
    let view!: ReactTestRenderer;
    const calls: string[] = [];
    const realFetch = globalThis.fetch;
    const network = vi.spyOn(globalThis, "fetch").mockImplementation(async (...args) => {
      const match = String(args[0]).match(/time_grants\/([^/]+)\/deliver-now/);
      if (match) {
        calls.push(match[1]!);
        if (match[1] === other.id && calls.filter((id) => id === other.id).length === 1) throw new TypeError("Offline");
      }
      return realFetch(...args);
    });
    try {
      await act(async () => { view = create(createElement(EarnedTimeBank, { childId })); });
      await settle(view, "Banked time:");
      await act(async () => { view.root.findAllByType("button").find((node) => node.props.accessibilityLabel === "Show bank details")!.props.onPress(); });
      await settle(view, "Deliver all queued now");
      await act(async () => {
        view.root.findAllByType("button").find((node) => node.props.children === "Delivery trace" &&
          node.parent?.parent?.findAllByType("span").some((span) => [span.props.children].flat().join("").includes("15 minutes requested")))!.props.onPress();
      });
      await settle(view, "Occurrence");
      await act(async () => { button(view, "Deliver all queued now").props.onPress(); });
      await settle(view, "Retry failed grants (");
      expect(text(view)).toContain("Override accepted");
      expect((await parent.pb.collection("time_grants").getOne(linked.id)).grant_window_override).toBe(true);
      const retry = () => view.root.findAllByType("button").find((node) => [node.props.children].flat().join("").startsWith("Retry failed grants"));
      for (let attempt = 0; attempt < 50 && retry()?.props.disabled; attempt++) {
        await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      }
      expect(retry()?.props.disabled).toBe(false);
      await act(async () => { retry()!.props.onPress(); });
      for (let attempt = 0; attempt < 50 && text(view).includes("Retry failed grants"); attempt++) {
        await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      }
      expect(text(view)).not.toContain("Retry failed grants");
      expect((await parent.pb.collection("time_grants").getOne(other.id)).grant_window_override).toBe(true);
      expect(calls.filter((id) => id === linked.id)).toHaveLength(1);
      expect(calls.filter((id) => id === other.id)).toHaveLength(2);
    } finally {
      network.mockRestore();
      if (view) await act(async () => view.unmount());
      await kid.login("child1@test.local", "password123");
    }
  });

  it("shows only the held bank total on parent Kids cards", async () => {
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(EarnedTimeBank, { childId: kid.currentUser!.id, detail: false })); });
    await settle(view, "Banked time:");
    expect(text(view)).not.toContain("reserved for review");
    expect(text(view)).not.toContain("min requested");
    expect(text(view)).not.toContain("min queued");
    expect(text(view)).not.toContain("Earned-time history");
    await act(async () => view.unmount());
  });


  it("separates the kid goal fields from the add action and saves the goal", async () => {
    const { KidHome } = await import("../screens/KidHome");
    const user = kid.currentUser!;
    const name = "Spaced goal form";
    let view!: ReactTestRenderer;
    await act(async () => { view = create(<KidHome user={user} onLogout={() => {}} />); });
    try {
      await settle(view, "Money value");
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "goals" } }));
      const goalName = view.root.findAllByType("input").find((node) => node.props.placeholder === "New goal (e.g. LEGO set)")!;
      const target = view.root.findAllByType("input").find((node) => node.props.accessibilityLabel === "Target (Grit)")!;
      const add = button(view, "Add");
      expect(gapBetween(goalName, add)).toBeGreaterThanOrEqual(8);
      expect(gapBetween(target, add)).toBeGreaterThanOrEqual(8);

      await act(async () => {
        goalName.props.onChangeText(name);
        target.props.onChangeText("100");
      });
      await act(async () => add.props.onPress());
      await settle(view, name);
      expect(await kid.listGoals(user.id)).toContainEqual(expect.objectContaining({ name, target: 100 }));
    } finally {
      await act(async () => view.unmount());
      const goal = (await kid.listGoals(user.id)).find((item) => item.name === name);
      if (goal) await kid.deleteGoal(goal.id);
    }
  });

  it("lets a kid enter dollar purchase requests and chore suggestions", async () => {
    const { KidHome } = await import("../screens/KidHome");
    const user = kid.currentUser!;
    const household = await parent.getHousehold(user.household);
    const rate = user.goods_rate || household.goods_rate!;
    let view!: ReactTestRenderer;
    await act(async () => { view = create(<KidHome user={user} onLogout={() => {}} />); });
    try {
      await settle(view, "Money value");
      await act(async () => view.root.findAllByType("button").find((node) => node.props.accessibilityLabel === "Ask to spend")!.props.onPress());
      await act(async () => view.root.findAllByType("select").find((node) => node.props.buttons?.some((item: { value: string }) => item.value === "other"))!.props.onValueChange("other"));
      const typeInto = async (label: string, value: string) => await act(async () => {
        view.root.findAllByType("input").find((node) => node.props.label === label)!.props.onChangeText(value);
      });
      await typeInto("What do you want?", "Dollar purchase test");
      await act(async () => button(view, "Use dollars ($)").props.onPress());
      await typeInto("Grit in dollars ($)", "0.75");
      await act(async () => button(view, "Send").props.onPress());
      await settle(view, "Spend request sent");
      const request = (await kid.listSpendRequestsForChild(user.id)).find((row) => row.description === "Dollar purchase test")!;
      expect(request.amount).toBeCloseTo(0.75 * rate, 8);

      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "chores" } }));
      await act(async () => button(view, "Suggest one").props.onPress());
      await typeInto("What will you do?", "Dollar chore suggestion test");
      await act(async () => button(view, "Use dollars ($)").props.onPress());
      await typeInto("Asking Grit in dollars ($)", "1.25");
      await act(async () => button(view, "Send").props.onPress());
      await settle(view, "Idea sent");
      const proposal = (await parent.listPendingProposals(user.household)).find((row) => row.name === "Dollar chore suggestion test")!;
      expect(proposal.reward_requested).toBeCloseTo(1.25 * rate, 8);
    } finally {
      await act(async () => view.unmount());
    }
  });

  it("requires all reached bank warnings to be acknowledged and remembers them on remount", async () => {
    const childId = kid.currentUser!.id;
    const initial = await kid.getTimeBank(childId);
    const limit = timeBankOccupiedMinutes(initial.ledger) + 120;
    await parent.updateHousehold(parent.currentUser!.household, { time_bank_cap_minutes: limit });
    await admin.collection("time_ledger").create({ child: childId, kind: "earn", minutes: 120, event_key: "cap_warning_fixture" });
    let view = await mount(false);
    try {
      for (const message of ["Time bank at least 75% full", "Time bank at least 95% full", "You can’t bank any more time until you use some."]) {
        await settle(view, message);
        const dialog = view.root.findAllByType("section").find((section) => section.props.dismissable === false);
        expect(dialog?.props.dismissableBackButton).toBe(false);
        await act(async () => button(view, "I understand").props.onPress());
      }
      expect(button(view, "I understand")).toBeUndefined();
      expect(text(view)).toContain("Time bank full");
      await act(async () => view.unmount());
      view = await mount(true);
      await settle(view, "Time bank full");
      expect(button(view, "I understand")).toBeUndefined();
    } finally {
      await act(async () => view.unmount());
    }
  });


  it("caps dollar-equivalent earnings, protects transfers, and requires bank acknowledgments", async () => {
    const user = kid.currentUser!;
    await parent.pb.collection("users").update(user.id, { goods_rate: 10 });
    const balance = await kid.getBalance(user.id);
    const badges = await parent.listEarnedBadges(user.id);
    for (const badge of ["first_chore", "ten_chores", "fifty_chores"]) {
      if (!badges.some((row) => row.badge === badge)) {
        await admin.collection("earned_badges").create({ child: user.id, badge });
      }
    }
    if (balance !== 995) await parent.adjustBalance(user.id, 995 - balance, "Set up bank cap");
    async function earnGrit() {
      const chore = await parent.createChore({ household: user.household, name: "Dollar cap chore", reward: 10,
        type: "oneoff", created_by: parent.currentUser!.id, active: true });
      const assignment = await parent.assignChore(chore.id, user.id);
      await kid.markComplete(assignment.id);
      await parent.approveAssignment(assignment.id);
      return (await parent.listTransactions(user.id)).find((row) => row.related_assignment === assignment.id);
    }
    expect(await earnGrit()).toMatchObject({ amount: 5, capped_amount: 5 });
    expect(await earnGrit()).toMatchObject({ amount: 0, capped_amount: 10 });
    expect(await kid.getBalance(user.id)).toBe(1000);
    await expect(parent.giveKudos(user.id, 5, "Cap test award")).rejects.toThrow(/100 bank limit/);
    expect((await parent.listKudosForChild(user.id)).some((award) => award.reason === "Cap test award")).toBe(false);
    await expect(parent.adjustBalance(user.id, 1, "Over the cap")).rejects.toThrow(/100 bank limit/);
    const sibling = new PaydirtClient(url);
    const sender = await sibling.login("child2@test.local", "password123");
    const senderBalance = await sibling.getBalance(sender.id);
    await expect(sibling.sendGrit(user.id, 1, "dollar-cap-payment")).rejects.toThrow(/100 bank limit/);
    expect(await sibling.getBalance(sender.id)).toBe(senderBalance);

    const bank = (goodsRate: number) => <MyBank childId={user.id} balance={1000} currency="Grit"
      goodsRate={goodsRate} screenRate={1} assignments={[]} goals={[]} requests={[]} />;
    let view!: ReactTestRenderer;
    await act(async () => { view = create(bank(10)); });
    try {
      for (const message of ["Money bank at least 75% full", "Money bank at least 95% full", "You can’t bank more until you spend some"]) {
        await settle(view, message);
        expect(view.root.findAllByType("section").find((node) => node.props.dismissable === false)?.props.dismissableBackButton).toBe(false);
        await act(async () => button(view, "I understand").props.onPress());
      }
      expect(button(view, "I understand")).toBeUndefined();
      await act(async () => view.unmount());
      await act(async () => { view = create(bank(0)); });
      await act(async () => view.update(bank(10)));
      await settle(view, "Money bank full");
      expect(button(view, "I understand")).toBeUndefined();
    } finally { await act(async () => view.unmount()); }

    await parent.adjustBalance(user.id, -20, "Cash out to savings");
    expect(await earnGrit()).toMatchObject({ amount: 10, capped_amount: 0 });
    expect(await kid.getBalance(user.id)).toBe(990);
  });

  it("allows a long history name and its combined reward to wrap in kid view and preview", async () => {
    const { KidHome } = await import("../screens/KidHome");
    const { KidPreview } = await import("../screens/KidPreview");
    const name = "Put the clean dishes away and sort all the utensils into the kitchen drawers";
    const user = await kid.login("child2@test.local", "password123");
    const chore = await parent.createChore({
      household: user.household, name, reward: 20, reward_minutes: 30,
      pay_mode: "both", type: "oneoff", created_by: parent.currentUser!.id, active: true,
    });
    const assignment = await parent.assignChore(chore.id, user.id);
    await kid.markComplete(assignment.id);
    await parent.approveAssignment(assignment.id, 50);

    try {
      for (const preview of [false, true]) {
        if (preview) await kid.login("parent1@test.local", "password123");
        let view!: ReactTestRenderer;
        try {
          await act(async () => {
            view = create(preview
              ? <KidPreview kid={{ ...user, simplified_mode: false }} onClose={() => {}} />
              : <KidHome user={user} onLogout={() => {}} />);
          });
          await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "family" } }));
          await settle(view, "My history (");
          expect(text(view)).not.toContain(name);
          const history = view.root.findAllByType("button").find((node) =>
            typeof node.props.children === "string" && node.props.children.startsWith("My history ("),
          );
          await act(async () => history!.props.onPress());
          const title = view.root.findAllByType("span").find((node) => [node.props.children].flat().includes(name));
          const row = title?.parent?.parent;
          expect(row?.props.style).toMatchObject({ flexWrap: "wrap" });
          const [nameText, rewardText] = row!.findAllByType("span");
          expect([rewardText.props.children].flat().join("")).toBe("+10 Grit + 15 min (50% credit)");
          for (const text of [nameText, rewardText]) {
            expect(Object.assign({}, ...[text.props.style].flat())).toMatchObject({ maxWidth: "100%" });
            expect(text.props.numberOfLines).toBeUndefined();
          }
        } finally {
          await act(async () => view?.unmount());
        }
      }
    } finally {
      await kid.login("child1@test.local", "password123");
    }
  });

  it.each([false, true])("lets a kid ask for more time without paying (simple=%s)", async (simple) => {
    const { KidHome } = await import("../screens/KidHome");
    const { SimpleKidHome } = await import("../screens/SimpleKidHome");
    const Screen = simple ? SimpleKidHome : KidHome;
    const email = simple ? "time-ask-simple@test.local" : "time-ask-standard@test.local";
    const note = "Could I do another chore for time?";
    await admin.collection("users").create({
      household: parent.currentUser!.household, role: "child",
      display_name: simple ? "Simple ask kid" : "Standard ask kid",
      email, verified: true, password: "password123", passwordConfirm: "password123",
    });
    const user = await kid.login(email, "password123");
    let view!: ReactTestRenderer;
    try {
      const before = await kid.getTimeBank(user.id);
      if (simple) await parent.updateHousehold(user.household, { time_offer_nudges_enabled: true });
      await act(async () => { view = create(<Screen user={user} onLogout={() => {}} />); });
      await settle(view, "My Bank");
      const ask = view.root.findAllByType("button").find((node) =>
        node.props.accessibilityLabel === "Ask for more time" || node.props.children === "Ask for more time");
      expect(ask, "Ask for more time").toBeDefined();
      await act(async () => ask!.props.onPress());
      const noteInput = view.root.findAllByType("input").find((node) => node.props.label === "Optional note");
      expect(noteInput, "Optional note").toBeDefined();
      await act(async () => noteInput!.props.onChangeText(note));
      await act(async () => button(view, "Send request").props.onPress());
      await settle(view, "Waiting for a parent");
      expect(button(view, "Ask for more time").props.disabled).toBe(true);

      const requests = await admin.collection("time_asks").getFullList({
        filter: admin.filter("child = {:child}", { child: user.id }),
      });
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ child: user.id, household: user.household, note, status: "pending" });
      expect(await kid.getBalance(user.id)).toBe(0);
      const after = await kid.getTimeBank(user.id);
      expect(after.ledger).toEqual(before.ledger);
      expect(after.grants).toEqual(before.grants);

      const chore = await parent.createChore({
        household: user.household, name: "Wipe the table", active: true, type: "oneoff", reward: 5,
      });
      if (simple) {
        await act(async () => {
          await parent.denyTimeAsk(requests[0]!.id, "Not today");
          appStateListeners.forEach((listener) => listener("active"));
        });
        await settle(view, "Not today");
        await act(async () => { await parent.nudgeTimeChore(user.id, chore.id, 15); });
      } else {
        await act(async () => { await parent.offerTimeChore(requests[0]!.id, chore.id, 15); });
      }
      await settle(view, "Bonus chore offered · +15 min");
      if (!simple) {
        await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "chores" } }));
      }
      await settle(view, chore.name);
      expect(text(view)).toContain("15 bonus min");
    } finally {
      if (view) await act(async () => view.unmount());
      await kid.login("child1@test.local", "password123");
    }
  });

  it("shows own activity in all kid layouts and gates sibling activity on the parent setting", async () => {
    const { ActivityReport } = await import("./ActivityReport");
    const { KidHome } = await import("../screens/KidHome");
    const { SimpleKidHome } = await import("../screens/SimpleKidHome");
    const timeZone = "Pacific/Honolulu";
    const household = await admin.collection("households").create({
      name: "Activity calendar fixture", grant_timezone: timeZone, kids_see_stats: true,
    });
    const password = "password123";
    const member = async (email: string, role: User["role"], displayName: string) => ({
      ...await admin.collection("users").create<User>({
        household: household.id, role, email, display_name: displayName, password, passwordConfirm: password, verified: true,
      }),
      email,
    });
    const calendarParent = await member("calendar-parent@test.local", "parent", "Calendar parent");
    const calendarKid = await member("calendar-kid@test.local", "child", "Calendar kid");
    const calendarSibling = await member("calendar-sibling@test.local", "child", "Calendar sibling");
    const parentSession = new PaydirtClient(url);
    await parentSession.login(calendarParent.email, password);
    const oldZone = getHouseholdTimeZone();
    setHouseholdTimeZone(timeZone);
    const range = activityRange(true);
    const dateLabel = new Date(`${range.start}T00:00:00Z`).toLocaleDateString(undefined, {
      weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
    });
    // The same approval falls on the next date in UTC.
    const approvedAt = new Date(Date.parse(`${range.start}T02:00:00Z`) + 86_400_000).toISOString().replace("T", " ");
    const ownLabel = `${dateLabel} · 1 chore · 8.25 Grit`;
    const combinedLabel = `${dateLabel} · 2 chores · 45 Grit`;
    const db = new DatabaseSync(join(root, "data", "data.db"));
    let view: ReactTestRenderer | undefined;
    const cells = (rendered: ReactTestRenderer) => rendered.root.findAllByType("button")
      .filter((node) => / · \d+ chores? · /.test(node.props.accessibilityLabel ?? ""));
    const tapCell = async (rendered: ReactTestRenderer, label: string, length: number) => {
      for (let attempt = 0; attempt < 100 && cells(rendered).length !== length; attempt++) {
        await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      }
      expect(cells(rendered)).toHaveLength(length);
      const cell = cells(rendered).find((node) => node.props.accessibilityLabel === label);
      expect(cell, label).toBeDefined();
      await act(async () => cell!.props.onPress());
      expect(cell?.props.accessibilityState.selected).toBe(true);
      expect(text(rendered)).toContain(label);
    };
    try {
      for (const [person, reward, percent] of [[calendarKid, 16.5, 50], [calendarSibling, 36.75, 100]] as const) {
        const childSession = new PaydirtClient(url);
        await childSession.login(person.email, password);
        const task = await parentSession.createChore({
          household: household.id, name: `${person.display_name}'s chore`, type: "oneoff", active: true, reward,
        });
        const assignment = await parentSession.assignChore(task.id, person.id);
        await childSession.markComplete(assignment.id);
        await parentSession.approveAssignment(assignment.id, percent);
        db.prepare("UPDATE assignments SET approved_at = ? WHERE id = ?")
          .run(approvedAt, assignment.id);
      }
      await parentSession.adjustBalance(calendarKid.id, 100, "Unrelated Grit adjustment");
      await kid.login(calendarParent.email, password);
      await act(async () => { view = create(<ActivityReport kids={[calendarKid, calendarSibling]} currencyName="Grit" />); });
      const details = () => button(view!, "Monthly activity details");
      expect(details().props.accessibilityState.expanded).toBe(false);
      await settle(view!, "Chore activity · Last 52 weeks");
      await tapCell(view!, combinedLabel, 364);
      await act(async () => details().props.onPress());
      expect(details().props.accessibilityState.expanded).toBe(true);
      await act(async () => details().props.onPress());
      expect(details().props.accessibilityState.expanded).toBe(false);
      expect(cells(view!).find((cell) => cell.props.accessibilityLabel === combinedLabel)?.props.accessibilityState.selected).toBe(true);
      await act(async () => view!.unmount());
      view = undefined;

      const user = await kid.login(calendarKid.email, password);
      const sibling = await kid.listApprovedHistory(calendarSibling.id);
      expect(sibling.some((assignment) => assignment.status === "approved")).toBe(true);
      await expect(kid.getSiblingActivityDays(calendarSibling.id, range)).rejects.toMatchObject({ status: 403 });
      await expect(kid.updateHousehold(household.id, { kids_see_heatmaps: true })).rejects.toMatchObject({ status: 404 });
      const requestedSibling = await kid.getActivityDays([calendarSibling.id], range);
      expect(requestedSibling.filter(({ chores }) => chores > 0)).toMatchObject([{ date: range.start, chores: 1, grit: 8.25 }]);

      for (const layout of ["standard", "calm", "simple"]) {
        const current = layout === "calm" ? { ...user, calm_mode: true } : user;
        await admin.collection("users").update(user.id, { calm_mode: layout === "calm" });
        const Screen = layout === "simple" ? SimpleKidHome : KidHome;
        await act(async () => { view = create(<Screen user={current} onLogout={() => {}} />); });
        await settle(view!, layout === "standard" ? "My chore activity · Last 52 weeks" : "My chore activity · This month");
        await tapCell(view!, ownLabel, layout === "standard" ? 364 : requestedSibling.length);
        expect(text(view!)).not.toContain("Sibling chore activity");
        await act(async () => view!.unmount());
        view = undefined;
      }
      await parentSession.updateHousehold(household.id, { kids_see_heatmaps: true, kids_see_stats: false });
      // The endpoint exposes daily totals even when sibling stats are off.
      const days = await kid.getSiblingActivityDays(calendarSibling.id, range);
      expect(days.filter(({ chores }) => chores > 0)).toEqual([{ date: range.start, chores: 1, grit: 36.75, intensity: 1 }]);
      const outsider = await admin.collection("users").getFirstListItem<User>('email = "child1@test.local"');
      await expect(kid.getSiblingActivityDays(outsider.id, range)).rejects.toMatchObject({ status: 404 });
      await expect(kid.getSiblingActivityDays(calendarSibling.id, { ...range, start: "2026-02-30" })).rejects.toMatchObject({ status: 400 });
      await act(async () => { view = create(<SimpleKidHome user={user} onLogout={() => {}} />); });
      await settle(view!, "Sibling chore activity");
      await act(async () => button(view!, calendarSibling.display_name).props.onPress());
      await tapCell(view!, `${dateLabel} · 1 chore · 36.75 Grit`, days.length * 2);
      await parentSession.updateHousehold(household.id, { kids_see_heatmaps: false });
      await expect(kid.getSiblingActivityDays(calendarSibling.id, range)).rejects.toMatchObject({ status: 403 });
      const scroll = view!.root.findAllByType("div").find((node) => node.props.refreshControl);
      await act(async () => { await scroll!.props.refreshControl.props.onRefresh(); });
      expect(text(view!)).not.toContain("Sibling chore activity");
      expect(text(view!)).toContain("My chore activity · This month");
      expect((await kid.getActivityDays([calendarKid.id], range)).filter(({ chores }) => chores > 0))
        .toMatchObject([{ date: range.start, chores: 1, grit: 8.25 }]);
    } finally {
      if (view) await act(async () => view!.unmount());
      db.close();
      setHouseholdTimeZone(oldZone);
      await kid.login("child1@test.local", password);
    }
  }, 20_000);

});
