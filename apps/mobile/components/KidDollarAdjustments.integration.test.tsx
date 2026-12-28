import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { completionFormWithPhoto } from "../../../packages/shared/src/integration.fixtures";
import { processFamilyLinkQueue } from "../../../packages/shared/src/familylinkQueue";
import { PaydirtClient, currencyDisplayName, type User } from "@paydirt/shared";
import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";

const storage = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => storage.get(key) || null,
  setItem: async (key: string, value: string) => { storage.set(key, value); },
  removeItem: async (key: string) => { storage.delete(key); },
} }));
vi.mock("react-native-sse", async () => ({ default: (await import("eventsource")).EventSource }));
vi.mock("react-native", () => {
  const Container = ({ children, ...props }: { children?: ReactNode }) => createElement("div", props, children);
  return {
    AppState: { currentState: "active", addEventListener: () => ({ remove() {} }) },
    AccessibilityInfo: { isReduceMotionEnabled: async () => true },
    Animated: { Value: class { setValue() {} }, View: Container, spring: () => ({ start() {} }),
      timing: () => ({ start: (done: () => void) => done() }) },
    PanResponder: { create: () => ({ panHandlers: {} }) }, BackHandler: { addEventListener: () => ({ remove() {} }) }, useWindowDimensions: () => ({ width: 400 }), useColorScheme: () => "light", Platform: { OS: "android" }, Text: Container, Modal: ({ visible, children }: { visible: boolean; children?: ReactNode }) => visible ? createElement("section", null, children) : null, Easing: { out: () => undefined }, Alert: { alert: vi.fn() },
    Image: Container, View: Container, ScrollView: Container, RefreshControl: Container,
    Pressable: ({ children, ...props }: { children: ReactNode | ((state: { pressed: boolean }) => ReactNode) }) =>
      createElement("button", props, typeof children === "function" ? children({ pressed: false }) : children),
    TouchableOpacity: Container,
    StyleSheet: { create: (s: unknown) => s },
  };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: ReactNode }) => createElement("div", null, children) }));
vi.mock("@expo/vector-icons", () => ({ MaterialCommunityIcons: () => null }));
vi.mock("@react-native-community/datetimepicker", () => ({ DateTimePickerAndroid: { open() {} } }));
vi.mock("expo-notifications", () => ({ cancelScheduledNotificationAsync: vi.fn(async () => {}) }));
vi.mock("expo-device", () => ({ deviceType: 1, DeviceType: { TABLET: 2 } }));
vi.mock("expo-image-picker", () => ({}));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("react-native-paper", async () => {
  const { createContext, useContext } = await import("react");
  const Container = ({ children, ...props }: { children?: ReactNode }) => createElement("section", props, children);
  const Button = (props: object) => createElement("button", props);
  const RadioChange = createContext<(value: string) => void>(() => {});
  return {
    List: { Accordion: Container, Item: Container, Icon: Container, Section: Container }, Portal: Container, Appbar: { Header: Container, BackAction: Button, Content: Container, Action: Button }, BottomNavigation: { Bar: (props: object) => createElement("nav", props) }, Divider: Container, Icon: Container, Badge: Container, HelperText: Container, SegmentedButtons: (props: object) => createElement("select", props), Menu: Object.assign(({ visible, anchor, children }: { visible: boolean; anchor: ReactNode; children?: ReactNode }) => createElement("section", null, anchor, visible ? children : null), { Item: Button }),
    Dialog: Object.assign(({ visible, children }: { visible: boolean; children?: ReactNode }) => visible ? createElement("section", null, children) : null,
      { Title: Container, Content: Container, Actions: Container, ScrollArea: Container }),
    TextInput: Object.assign((props: object) => createElement("input", props), { Icon: () => null, Affix: () => null }),
    Card: Object.assign(Container, { Content: Container, Actions: Container }), Text: Container, Button, IconButton: Button,
    RadioButton: {
      Group: ({ children, onValueChange }: { children: ReactNode; onValueChange: (value: string) => void }) =>
        createElement(RadioChange.Provider, { value: onValueChange }, children),
      Item: ({ label, value, disabled }: { label: string; value: string; disabled?: boolean }) => {
        const change = useContext(RadioChange);
        return createElement("button", { disabled, onPress: () => change(value) } as object, label);
      },
    },
    Chip: Container, ProgressBar: () => null, Switch: (props: object) => createElement("input", props),
    Surface: Container, Snackbar: Container, Banner: () => null,
    useTheme: () => ({ colors: { primary: "#123456", error: "#aa0000", secondaryContainer: "#eeeeee" } }),
  };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Only native/platform adapters are faked. The real parent control, client,
// PocketBase hooks and ledger handle the actual parent actions.
describe("Native parent controls (isolated PocketBase)", () => {
  const repo = resolve(import.meta.dirname, "../../..");
  const root = mkdtempSync(join(tmpdir(), "paydirt-dollar-native-"));
  const queue = join(root, "familylink");
  let server: ChildProcess | undefined;
  let parent: PaydirtClient;
  let kid: PaydirtClient;
  let url: string;
  let target: string;
  let stopReachability: () => void;
  let DeliverNowButton: typeof import("./DeliverNowButton").DeliverNowButton;
  let HouseholdSettings: typeof import("./HouseholdSettings").HouseholdSettings;
  let ParentHome: typeof import("../screens/ParentHome").ParentHome;
  let KidAppearanceCard: typeof import("./KidAppearanceCard").KidAppearanceCard;
  let KidDetail: typeof import("./KidDetail").KidDetail;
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
    vi.stubEnv("EXPO_PUBLIC_POCKETBASE_URL", url);
    const mobile = await import("../lib/client");
    stopReachability = mobile.reachability.stop;
    kid = mobile.client;
    DeliverNowButton = (await import("./DeliverNowButton")).DeliverNowButton;
    KidDetail = (await import("./KidDetail")).KidDetail;
    HouseholdSettings = (await import("./HouseholdSettings")).HouseholdSettings;
    ParentHome = (await import("../screens/ParentHome")).ParentHome;
    KidAppearanceCard = (await import("./KidAppearanceCard")).KidAppearanceCard;
    await parent.login("parent1@test.local", "password123");
    await kid.login("parent1@test.local", "password123");
    target = (await parent.listChildren(parent.currentUser!.household))[0]!.id;
    await parent.pb.collection("users").update(target, { goods_rate: 44 });
    await parent.pb.collection("households").update(parent.currentUser!.household, { goods_rate: 88, grant_weekday_window: "none", grant_weekend_window: "none" });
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
  function text(view: ReactTestRenderer): string {
    function flatten(node: unknown): string {
      if (typeof node === "string" || typeof node === "number") return String(node);
      if (Array.isArray(node)) return node.map(flatten).join(" ");
      return node && typeof node === "object" ? flatten((node as { children?: unknown }).children) : "";
    }
    return flatten(view.toJSON()).replace(/\s+/g, " ");
  }
  async function settle(view: ReactTestRenderer, value: string) {
    for (let i = 0; i < 100 && !text(view).includes(value); i++) {
      await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
    }
    expect(text(view)).toContain(value);
  }
  const button = (view: ReactTestRenderer, label: string) => view.root.findAllByType("button").find((node) => node.props.children === label)!;

  it("preserves the deadline when editing a chore reward in dollars on mobile", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    const due = "2027-03-18T23:45:00.000Z";
    const chore = await parent.createChore({ household: parent.currentUser!.household, name: "Native deadline parity", active: true, reward: 5, type: "oneoff", due_at: due });
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(ParentHome, { user: kid.currentUser!, onLogout() {} })); });
    try {
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "chores" } }));
      await settle(view, chore.name);
      await act(async () => view.root.findAllByType("button").find((n) => n.props.accessibilityLabel === `Edit ${chore.name}`)!.props.onPress());
      await act(async () => button(view, "Use dollars ($)").props.onPress());
      const amount = view.root.findAllByType("input").find((node) => node.props.label === "Reward (Grit) in dollars ($)")!;
      await act(async () => amount.props.onChangeText("1.25"));
      await act(async () => button(view, "Save").props.onPress());
      await settle(view, "Chore updated");
      const updated = await parent.pb.collection("chores").getOne(chore.id);
      expect(new Date(updated.due_at).toISOString()).toBe(due);
      expect(updated.reward).toBeCloseTo(1.25 * household.goods_rate!, 8);
    } finally { await act(async () => view.unmount()); await parent.pb.collection("chores").delete(chore.id); }
  });

  it("does not carry a draft deadline into a native template", async () => {
    const template = await parent.createTemplate({ household: parent.currentUser!.household, name: "AAA native parity template", reward: 5, type: "oneoff" });
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(ParentHome, { user: kid.currentUser!, onLogout() {} })); });
    try {
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "chores" } }));
      await settle(view, "Add");
      await act(async () => button(view, "Add").props.onPress());
      await settle(view, "Templates");
      await act(async () => button(view, "Advanced (reminder, limit, due date)").props.onPress());
      await act(async () => view.root.findAllByType("input").find((n) => n.props.label === "Due date (optional)")!.props.onChangeText("2027-03-18"));
      await act(async () => view.root.findAllByType("button").find((n) => n.props.icon === "clipboard-list-outline")!.props.onPress());
      await act(async () => button(view, "Use").props.onPress());
      await act(async () => button(view, "Advanced (reminder, limit, due date)").props.onPress());
      expect(view.root.findAllByType("input").find((n) => n.props.label === "Due date (optional)")!.props.value).toBe("");
    } finally { await act(async () => view.unmount()); await parent.deleteTemplate(template.id); }
  });

  it("cancels native avatar/rate edits without saving the draft", async () => {
    const user = await parent.pb.collection("users").getOne<import("@paydirt/shared").User>(target);
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(KidAppearanceCard, { kid: user, onSaved() {} })); });
    try {
      const input = () => view.root.findAllByType("input").find((n) => n.props.label === "Goods rate (per $1)")!;
      await act(async () => button(view, "Edit avatar & rate").props.onPress());
      await act(async () => input().props.onChangeText("999"));
      await act(async () => button(view, "Cancel").props.onPress());
      const alert = (await import("react-native")).Alert.alert;
      await act(async () => vi.mocked(alert).mock.calls.at(-1)![2]![1]!.onPress!());
      await act(async () => button(view, "Edit avatar & rate").props.onPress());
      expect(input().props.value).toBe(String(user.goods_rate));
      expect((await parent.pb.collection("users").getOne(target)).goods_rate).toBe(user.goods_rate);
    } finally { await act(async () => view.unmount()); }
  });

  it("clears a cancelled native goal target before reopening", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(KidDetail, { kidId: target, household, onClose() {} })); });
    try {
      await settle(view, "GOALS");
      const header = view.root.findAllByType("section").find((n) => n.props.accessibilityRole === "button" && Array.isArray(n.props.children) && n.props.children.some((c: unknown) => typeof c === "string" && c.includes("GOALS")))!;
      await act(async () => header.props.onPress());
      await act(async () => button(view, "Set a goal").props.onPress());
      await act(async () => {
        view.root.findAllByType("input").find((n) => n.props.label === "What are they saving for?")!.props.onChangeText("Cancelled goal");
        view.root.findAllByType("input").find((n) => n.props.label === "Target (Grit)")!.props.onChangeText("100");
      });
      expect(button(view, "Add").props.disabled).toBe(false);
      await act(async () => button(view, "Cancel").props.onPress());
      await act(async () => button(view, "Set a goal").props.onPress());
      expect(button(view, "Add").props.disabled).toBe(true);
    } finally { await act(async () => view.unmount()); }
  });

  it("shows a locked dollar target and previews a Grit edit before saving", async () => {
    const goal = await parent.createGoal(target, "Native goal edit", 440);
    const household = await parent.getHousehold(parent.currentUser!.household);
    let view!: ReactTestRenderer;
    try {
      await parent.pb.collection("users").update(target, { goods_rate: 48 });
      await act(async () => { view = create(createElement(KidDetail, { kidId: target, household, onClose() {} })); });
      await settle(view, "GOALS");
      const header = view.root.findAllByType("section").find((n) => n.props.accessibilityRole === "button" && Array.isArray(n.props.children) && n.props.children.some((c: unknown) => typeof c === "string" && c.includes("GOALS")))!;
      await act(async () => header.props.onPress());
      await settle(view, "480 Grit · $10.00");
      const edit = view.root.findAllByType("button").find((n) => n.props.accessibilityLabel === `Edit goal ${goal.name}`)!;
      await act(async () => edit.props.onPress());
      await act(async () => button(view, "Change target").props.onPress());
      await act(async () => view.root.findAllByType("input").find((n) => n.props.label === "Target (Grit)")!.props.onChangeText("720"));
      expect(text(view)).toContain("720 Grit · $15.00");
      await act(async () => button(view, "Save").props.onPress());
      expect((await parent.listGoals(target)).find((g) => g.id === goal.id)).toMatchObject({ target: 720, target_dollars: "15.00" });
    } finally {
      if (view) await act(async () => view.unmount());
      await parent.deleteGoal(goal.id);
      await parent.pb.collection("users").update(target, { goods_rate: 44 });
    }
  });

  it("gives a dollar Kudos using the kid's override and preserves the converted Grit", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    const recipient = (await parent.listChildren(household.id)).find((child) => child.id !== target)!;
    const previous = await parent.pb.collection("users").getOne<import("@paydirt/shared").User>(recipient.id);
    await parent.pb.collection("users").update(recipient.id, { goods_rate: 44 });
    const before = await parent.getBalance(recipient.id);
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(KidDetail, { kidId: recipient.id, household, onClose() {} })); });
    try {
      await settle(view, previous.display_name);
      await act(async () => view.root.findAllByType("button").find((node) => node.props.accessibilityLabel === "Kudos")!.props.onPress());
      await act(async () => button(view, "Use dollars ($)").props.onPress());
      const input = () => view.root.findAllByType("input").find((node) => node.props.label?.endsWith("in dollars ($)"))!;
      await act(async () => input().props.onChangeText("1.255"));
      expect(button(view, "Give").props.disabled).toBe(true);
      await act(async () => input().props.onChangeText("1.26"));
      expect(text(view)).toContain("55.44 Grit");
      await act(async () => button(view, "Give").props.onPress());
      await settle(view, "Kudos sent");
      expect(await parent.getBalance(recipient.id)).toBeCloseTo(before + 55.44, 8);
    } finally {
      await act(async () => view.unmount());
      await parent.pb.collection("users").update(recipient.id, { goods_rate: previous.goods_rate });
    }
  });

  it("shows the native expiry preview before allowing an expiry change", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(HouseholdSettings, { household, visible: true, onDismiss() {}, onSaved() {} })); });
    try {
      await act(async () => view.root.findAllByType("input").find((n) => n.props.label === "Rewards expire after days (0 = off)")!.props.onChangeText("30"));
      expect(button(view, "Save").props.disabled).toBe(true);
      await settle(view, "would expire today");
      expect(button(view, "Save").props.disabled).toBe(false);
      expect((await parent.getHousehold(household.id)).expiry_days).toBe(household.expiry_days);
    } finally { await act(async () => view.unmount()); }
  });

  it("lets a parent change the household time bank limit in minutes", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    const saved = vi.fn();
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(HouseholdSettings, { household, visible: true, onDismiss() {}, onSaved: saved })); });
    try {
      const limit = () => view.root.findAllByType("input").find((node) => node.props.label === "Time bank limit per kid (minutes)")!;
      expect(limit().props.value).toBe("1440");
      await act(async () => limit().props.onChangeText("1200"));
      await act(async () => button(view, "Save").props.onPress());
      expect(saved).toHaveBeenCalledOnce();
      expect((await parent.getHousehold(household.id)).time_bank_cap_minutes).toBe(1200);
    } finally {
      await act(async () => view.unmount());
      await parent.updateHousehold(household.id, { time_bank_cap_minutes: household.time_bank_cap_minutes });
    }
  });

  it("saves and clears the native weekly economy limits together", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    const disabled = {
      weekly_potential_alert_dollars: 0,
      weekly_earned_alert_dollars: 0,
      weekly_screen_alert_minutes: 0,
    };
    const saved = vi.fn();
    const dismiss = vi.fn();
    let view!: ReactTestRenderer;
    const mount = async () => {
      const current = await parent.getHousehold(household.id);
      await act(async () => {
        view = create(createElement(HouseholdSettings, { household: current, visible: true, onDismiss: dismiss, onSaved: saved }));
      });
    };
    await mount();
    try {
      const openLimits = async () => {
        const group = button(view, "Weekly economy alerts");
        expect(group).toBeDefined();
        expect(group.props.accessibilityState.expanded).toBe(false);
        await act(async () => group.props.onPress());
        expect(group.props.accessibilityState.expanded).toBe(true);
      };
      const input = (label: string) => {
        const field = view.root.findAllByType("input").find((node) => node.props.label === label);
        expect(field, label).toBeDefined();
        return field!;
      };
      const potential = () => input("Weekly potential dollars");
      const earned = () => input("Weekly earned dollars");
      const screen = () => input("Weekly screen minutes");
      await openLimits();
      expect([potential(), earned(), screen()].map((field) => Number(field.props.value))).toEqual([0, 0, 0]);

      await act(async () => {
        potential().props.onChangeText("120.25");
        earned().props.onChangeText("200.50");
        screen().props.onChangeText("450");
      });
      await act(async () => button(view, "Cancel").props.onPress());
      expect(dismiss).toHaveBeenCalledOnce();
      expect(saved).not.toHaveBeenCalled();
      expect(await parent.getHousehold(household.id)).toMatchObject(disabled);

      await act(async () => view.unmount());
      await mount();
      await openLimits();
      expect(Number(potential().props.value)).toBe(0);
      await act(async () => {
        potential().props.onChangeText("120.25");
        earned().props.onChangeText("200.50");
        screen().props.onChangeText("450");
      });
      await act(async () => button(view, "Save").props.onPress());
      expect(saved).toHaveBeenCalledOnce();
      expect(await parent.getHousehold(household.id)).toMatchObject({
        weekly_potential_alert_dollars: 120.25,
        weekly_earned_alert_dollars: 200.5,
        weekly_screen_alert_minutes: 450,
      });

      await act(async () => view.unmount());
      await mount();
      await openLimits();
      await act(async () => {
        potential().props.onChangeText("");
        earned().props.onChangeText("");
        screen().props.onChangeText("");
      });
      await act(async () => button(view, "Save").props.onPress());
      expect(saved).toHaveBeenCalledTimes(2);
      expect(await parent.getHousehold(household.id)).toMatchObject(disabled);
    } finally {
      await act(async () => view.unmount());
      await parent.updateHousehold(household.id, disabled);
    }
  });

  it("opens the Approvals list from a notification while kid details are open", async () => {
    const user = kid.currentUser!;
    const child = await parent.pb.collection("users").getOne<User>(target);
    const { KidDetail: Detail } = await import("./KidDetail");
    const screen = (nonce?: number) => createElement(ParentHome, {
      user, onLogout() {}, notificationRoute: nonce ? { type: "chore_completed", nonce } : null,
    });
    let view!: ReactTestRenderer;
    await act(async () => { view = create(screen()); });
    const openKid = async () => {
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "kids" } }));
      await settle(view, child.display_name);
      const card = view.root.findAllByType("section").find((node) =>
        typeof node.props.onPress === "function" && JSON.stringify(node.props.style ?? {}).includes("borderLeftColor"),
      )!;
      await act(async () => card.props.onPress());
      expect(view.root.findAllByType(Detail)).toHaveLength(1);
    };
    try {
      for (const nonce of [1, 2]) {
        await openKid();
        await act(async () => view.update(screen(nonce)));
        expect(view.root.findAllByType(Detail)).toHaveLength(0);
        expect(view.root.findByType("nav").props.navigationState.routes[view.root.findByType("nav").props.navigationState.index].key).toBe("approvals");
      }
    } finally { await act(async () => view.unmount()); }
  });

  it("directly approves a resubmission from its legacy reply alert", async () => {
    const { ConversationProvider } = await import("./ChoreConversation");
    const child = new PaydirtClient(url);
    await child.login("child1@test.local", "password123");
    const user = kid.currentUser!;
    const name = "Native Check Mail review";
    const chore = await parent.createChore({ household: user.household, name, reward: 5, type: "oneoff", active: true });
    const assignment = await parent.assignChore(chore.id, child.currentUser!.id);
    await child.markComplete(assignment.id);
    await parent.rejectAssignment(assignment.id, "Check the mailbox again.");
    const submission = completionFormWithPhoto();
    submission.append("kid_response", "I checked again.");
    await child.pb.collection("assignments").update(assignment.id, submission);
    const inbox = (await parent.listInbox(user.id, 100)).find((item) =>
      item.type === "chore_reply" && item.source === "assignments:" + assignment.id)!;
    expect(inbox).toBeDefined();
    const notificationRoute = { type: "chore_reply", inboxId: inbox.id, nonce: 1 };
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(ConversationProvider, { userId: user.id, notificationRoute,
      children: createElement(ParentHome, { user, onLogout() {}, notificationRoute }) })); });
    try {
      await settle(view, name);
      expect(button(view, "Close conversation")).toBeUndefined();
      const title = view.root.findAllByType("section").find((node) => node.props.children === name)!;
      let row = title.parent;
      while (row && !row.findAllByType("button").some((node) => node.props.accessibilityLabel === "Approve")) row = row.parent;
      const approve = row!.findAllByType("button").find((node) => node.props.accessibilityLabel === "Approve")!;
      await act(async () => approve.props.onPress());
      await settle(view, "Approved! 🎉");
      expect((await parent.getConversationAssignment(assignment.id)).status).toBe("approved");
      expect(button(view, "Close conversation")).toBeUndefined();
    } finally {
      await act(async () => view.unmount());
    }
  });

  it("updates the native pending-grant UI from a receipt without waiting for cron", async () => {
    await parent.pb.collection("users").update(target, { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    const household = await parent.getHousehold(parent.currentUser!.household);
    await parent.updateHousehold(household.id, { grant_weekday_window: "", grant_weekend_window: "" });
    const grant = await parent.giveBonusMinutes(target, 15, "Native fresh receipt", "native_fresh_receipt");
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(ParentHome, { user: kid.currentUser!, onLogout() {} })); });
    try {
      await settle(view, "Native fresh receipt");
      await processFamilyLinkQueue(queue, async () => 0, true);
      for (let i = 0; i < 80; i++) {
        if ((await parent.pb.collection("time_grants").getOne(grant.id)).grant_status === "granted") break;
        await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
      }
      expect((await parent.pb.collection("time_grants").getOne(grant.id)).grant_status).toBe("granted");
      await act(async () => { await new Promise((done) => setTimeout(done, 100)); });
      expect(text(view)).not.toContain("Native fresh receipt");
    } finally {
      await act(async () => view.unmount());
      await parent.updateHousehold(household.id, { grant_weekday_window: household.grant_weekday_window, grant_weekend_window: household.grant_weekend_window });
    }
  }, 12_000);

  it("confirms and queues a parent override from the native button", async () => {
    await parent.pb.collection("users").update(target, { fl_child_id: "123456789012", fl_device_id: "a".repeat(30) });
    const grant = await parent.giveBonusMinutes(target, 15, "Holiday native override", "native_holiday_override");
    const balance = await parent.getBalance(target);
    let refreshed = 0;
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(DeliverNowButton, { id: grant.id, collection: "time_grants", onQueued: () => { refreshed++; } })); });
    try {
      await act(async () => button(view, "Deliver now").props.onPress());
      const alert = (await import("react-native")).Alert.alert;
      const buttons = vi.mocked(alert).mock.calls.at(-1)![2]!;
      expect(vi.mocked(alert).mock.calls.at(-1)![1]).toContain("regular schedule stays the same");
      await act(async () => { buttons.find((b) => b.text === "Deliver now")!.onPress!(); });
      await settle(view, "Delivery override enabled");
      const actual = await parent.pb.collection("time_grants").getOne(grant.id);
      expect(actual.grant_window_override).toBe(true);
      expect(actual.grant_status).toBe("queued");
      expect(refreshed).toBe(1);
      expect(await parent.getBalance(target)).toBe(balance);
    } finally { await act(async () => view.unmount()); }
  });

  it("saves dollar bonuses and deductions through the actual dialog and refreshes the kid's balance", async () => {
    const household = await parent.getHousehold(parent.currentUser!.household);
    const kidName = (await parent.pb.collection("users").getOne(target)).display_name;
    const before = await parent.getBalance(target);
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(KidDetail, { kidId: target, household, onClose() {} })); });
    try {
      await settle(view, kidName);
      for (const [action, amount, delta] of [["Bonus", "2.50", 110], ["Deduct", "2.49", -109.56]] as const) {
        const matching = view.root.findAllByType("button").find((node) => node.props.accessibilityLabel === "Adjust balances");
        expect(matching).toBeDefined();
        await act(async () => { matching!.props.onPress(); });
        if (action === "Deduct") {
          const direction = view.root.findAllByType("select").find((node) => node.props.buttons?.some((item: { label: string }) => item.label === "Remove"));
          await act(async () => direction!.props.onValueChange("-1"));
        }
        await act(async () => {
          view.root.findAllByType("input").find((node) => node.props.label === `Amount (${currencyDisplayName(household)})`)!.props.onChangeText("88");
        });
        expect(text(view)).toContain("about $2.00");
        await act(async () => { button(view, "Use dollars ($)").props.onPress(); });
        await act(async () => {
          view.root.findAllByType("input").find((node) => node.props.label === "Dollar amount ($)")!.props.onChangeText(amount);
          view.root.findAllByType("input").find((node) => node.props.label === (action === "Bonus" ? "Reason (optional)" : "Reason"))!.props.onChangeText(`Native dollar ${action}`);
        });
        await settle(view, `${Math.abs(delta)} ${currencyDisplayName(household)}`);
        const save = button(view, "Apply");
        expect(save.props.disabled).toBe(false);
        await act(async () => { save.props.onPress(); await new Promise((done) => setTimeout(done, 100)); });
        await settle(view, action === "Bonus" ? "Balance adjustment saved." : "Balance reduced.");
      }
      expect(await parent.getBalance(target)).toBeCloseTo(before + 0.44, 8);
      const rows = await parent.listTransactions(target);
      expect(rows.filter((row) => row.reason?.startsWith("Native dollar ")).map((row) => row.amount).sort((a, b) => a - b)).toEqual([-109.56, 110]);
    } finally { await act(async () => view.unmount()); }
  });

  it("explains the two actions and sends Kudos without changing the balance", async () => {
    const admin = new PaydirtClient(url);
    await admin.pb.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
    const household = await parent.getHousehold(parent.currentUser!.household);
    const child = await admin.pb.collection("users").create<User>({
      email: "kudos-no-reward@test.local", password: "password123", passwordConfirm: "password123",
      display_name: "Kudos with no reward", role: "child", household: household.id,
    });
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(KidDetail, { kidId: child.id, household, onClose() {} })); });
    try {
      await settle(view, child.display_name);
      const pressLabel = async (label: string) => {
        const node = view.root.findAllByType("button").find((item) => item.props.accessibilityLabel === label)!;
        await act(async () => node.props.onPress());
      };
      await pressLabel("About balance adjustments and Kudos");
      await settle(view, "A Grit or screen-time reward is optional.");
      await act(async () => button(view, "OK").props.onPress());
      await pressLabel("Kudos");
      await settle(view, "Adds 1 Kudos");
      await act(async () => {
        view.root.findAllByType("input").find((node) => node.props.label === "What did they do well?")!.props.onChangeText("Kind to a friend");
      });
      await act(async () => button(view, "Give").props.onPress());
      await settle(view, "Kudos sent");
      expect(await parent.listKudosForChild(child.id)).toMatchObject([{ reason: "Kind to a friend", bucks: 0, minutes: 0 }]);
      expect(await parent.getBalance(child.id)).toBe(0);
    } finally { await act(async () => view.unmount()); }
  });

  it.each([false, true])("refreshes Kudos when another kid-home request fails (simplified=%s)", async (simplified) => {
    const { KidPreview } = await import("../screens/KidPreview");
    const admin = new PaydirtClient(url);
    await admin.pb.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
    const child = await admin.pb.collection("users").create<User>({
      email: `kudos-refresh-${simplified}@test.local`, password: "password123", passwordConfirm: "password123",
      display_name: "Kudos refresh", role: "child", household: parent.currentUser!.household,
    });
    const originalBeforeSend = kid.pb.beforeSend;
    const rejectGoals = vi.fn();
    let failGoals = false;
    kid.pb.beforeSend = (requestUrl, options) => {
      if (failGoals && new URL(requestUrl).pathname === "/api/collections/savings_goals/records") {
        rejectGoals();
        throw new Error("Goals temporarily unavailable");
      }
      return originalBeforeSend?.(requestUrl, options) ?? { url: requestUrl, options };
    };
    let view!: ReactTestRenderer;
    try {
      await parent.giveKudos(child.id, 1, "Existing Kudos");
      await act(async () => { view = create(createElement(KidPreview, { kid: { ...child, simplified_mode: simplified }, onClose() {} })); });
      await settle(view, "Great work ×1");
      failGoals = true;
      await act(async () => { await parent.giveKudos(child.id, 1, "Kudos during partial refresh"); });
      await settle(view, "Great work ×2");
      expect(rejectGoals).toHaveBeenCalled();
      const kudosControls = view.root.findAllByType("button").filter((node) => node.props.accessibilityLabel === "Great work ×2");
      expect(kudosControls).toHaveLength(2);
      const history = kudosControls.find((node) => node.props.accessibilityState?.expanded !== undefined)!;
      if (!history.props.accessibilityState.expanded) await act(async () => history.props.onPress());
      await settle(view, "Kudos during partial refresh");
    } finally {
      kid.pb.beforeSend = originalBeforeSend;
      if (view) await act(async () => view.unmount());
    }
  });

  it("shows repeated streaks and each kudos award in the read-only kid preview", async () => {
    const admin = new PaydirtClient(url);
    await admin.pb.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
    const child = await parent.pb.collection("users").getOne(target);
    await admin.pb.collection("earned_badges").create({ child: target, badge: "streak_30", earned_at: "2026-04-30 12:00:00Z" });
    await admin.pb.collection("earned_badges").create({ child: target, badge: "streak_3", earned_at: "2026-04-03 12:00:00Z" });
    for (const month of ["04", "06"]) {
      await admin.pb.collection("streak_history").create({
        child: target, first_day: `2026-${month}-01`, last_day: `2026-${month}-30`, days: 30,
        milestones: { 30: { amount: 30, currency: "Grit" } },
      });
    }
    for (const month of ["07", "08"]) {
      await admin.pb.collection("streak_history").create({
        child: target, first_day: `2026-${month}-01`, last_day: `2026-${month}-03`, days: 3,
      });
    }
    const first = await parent.giveKudos(target, 5, "Helped a sibling");
    const second = await parent.giveKudos(target, 7, "Kept trying");
    const household = await parent.getHousehold(parent.currentUser!.household);
    let view!: ReactTestRenderer;
    await act(async () => { view = create(createElement(KidDetail, { kidId: target, household, onClose() {} })); });
    try {
      await settle(view, child.display_name);
      const press = async (label: string) => {
        const item = view.root.findAllByType("button").find((node) => node.props.accessibilityLabel === label);
        expect(item).toBeDefined();
        await act(async () => item!.props.onPress());
      };
      await press(`View as ${child.display_name}`);
      await settle(view, "3-day streak ×4");
      await settle(view, "30-day streak ×2");
      expect(text(view)).not.toContain("Earned 2 times");
      await settle(view, "Great work ×2");
      expect(view.root.findAllByType("button").some((node) => node.props.accessibilityLabel === "50 chores")).toBe(false);
      await press("Show all badges");
      const catalog = view.root.findAllByType("button");
      expect(catalog.map((node) => node.props.accessibilityLabel)).toEqual(expect.arrayContaining(["50 chores", "14-day streak", "3 goals", "500 in the bank"]));
      const fifty = catalog.find((node) => node.props.accessibilityLabel === "50 chores");
      expect(fifty?.props.accessibilityValue.text).toMatch(/^Locked/);
      expect(fifty?.findAllByType("section").flatMap((node) => node.children)).toEqual(expect.arrayContaining(["Chores", "T50"]));
      const catalogScroll = () => view.root.findAllByType("div").find((node) => node.props.testID === "badge-catalog-scroll")!;
      await act(async () => catalogScroll().props.onScroll({ nativeEvent: { contentOffset: { x: 0, y: 240 } } }));
      await press("50 chores");
      await settle(view, "Get 50 chores approved.");
      await settle(view, `First-unlock bonus: 25 ${currencyDisplayName(household)}, subject to bank capacity.`);
      await act(async () => button(view, "Back to all badges").props.onPress());
      expect(catalogScroll().props.contentOffset).toEqual({ x: 0, y: 240 });
      await press("14-day streak");
      await settle(view, `Milestone bonus: ${household.streak_bonus_14 || 40} ${currencyDisplayName(household)}`);
      await act(async () => button(view, "Back to all badges").props.onPress());
      await act(async () => button(view, "Close").props.onPress());
      const badgeDimensions = ["3-day streak", "30-day streak", "Show all badges", "Great work ×2"].map((label) => {
        const tile = view.root.findAllByType("button").find((node) =>
          node.props.accessibilityLabel === label && node.props.accessibilityState?.expanded === undefined,
        );
        expect(tile).toBeDefined();
        const { width, height, borderRadius } = Object.assign({}, ...(tile!.props.style ?? []));
        expect(width).toBeGreaterThan(0);
        expect(height).toBe(width);
        expect(borderRadius).toBeGreaterThan(0);
        return { width, height, borderRadius };
      });
      expect(badgeDimensions).toEqual(Array(4).fill(badgeDimensions[0]));
      await press("30-day streak");
      await settle(view, "Earned 2 times");
      await act(async () => button(view, "Close").props.onPress());
      await settle(view, "Great work ×2");
      await press("Great work ×2");
      expect(text(view)).toContain("Helped a sibling");
      expect(text(view)).toContain("Kept trying");
      await act(async () => button(view, "Close").props.onPress());
      const historyToggle = () => view.root.findAllByType("button").find((node) =>
        node.props.accessibilityLabel === "Great work ×2" && node.props.accessibilityState?.expanded !== undefined,
      );
      expect(historyToggle()?.props.accessibilityState.expanded).toBe(false);
      await act(async () => historyToggle()!.props.onPress());
      await settle(view, "Helped a sibling");
      expect(historyToggle()?.props.accessibilityState.expanded).toBe(true);
      await act(async () => button(view, "Archived awards").props.onPress());
      await settle(view, "No archived items.");
      await act(async () => historyToggle()!.props.onPress());
      expect(text(view)).not.toContain("Archived awards");
      expect(text(view)).not.toContain("No archived items.");
      for (const award of [first, second]) {
        expect((await parent.pb.collection("kudos").getOne(award.id)).seen_at).toBeFalsy();
      }
    } finally { await act(async () => view.unmount()); }
  });

  it("lets a native parent offer a chore, decline an ask, and send a proactive offer", async () => {
    const admin = new PaydirtClient(url).pb;
    await admin.collection("_superusers").authWithPassword("admin@paydirt.local", "password123");
    const household = await admin.collection("households").create({
      name: "Native time asks", screen_rate: 1, time_offer_nudges_enabled: true, time_offer_nudge_daily_limit: 1,
    });
    const parentEmail = "native-time-parent@test.local";
    const childEmail = "native-time-child@test.local";
    const otherEmail = "native-time-other@test.local";
    const childName = "Time ask kid";
    for (const user of [
      { email: parentEmail, role: "parent", display_name: "Time ask parent" },
      { email: childEmail, role: "child", display_name: childName },
      { email: otherEmail, role: "child", display_name: "Another time ask kid" },
    ]) {
      await admin.collection("users").create({
        ...user, household: household.id, password: "password123", passwordConfirm: "password123", verified: true,
      });
    }
    const child = new PaydirtClient(url);
    const other = new PaydirtClient(url);
    const childUser = await child.login(childEmail, "password123");
    await other.login(otherEmail, "password123");
    const note = "Can I earn more game time?";
    const ask = await child.askForTime(note);
    const user = await kid.login(parentEmail, "password123");
    const chore = await kid.createChore({
      household: household.id, name: "Set the dinner table", reward: 10, active: true, type: "oneoff",
    });
    const extra = await kid.createChore({
      household: household.id, name: "Sweep the stairs", reward: 10, active: true, type: "oneoff",
    });
    let view!: ReactTestRenderer;
    try {
      await act(async () => { view = create(createElement(ParentHome, { user, onLogout() {} })); });
      await act(async () => view.root.findByType("nav").props.onTabPress({ route: { key: "approvals" } }));
      await settle(view, note);
      const press = async (label: string) => {
        const control = button(view, label);
        expect(control, label).toBeDefined();
        await act(async () => control.props.onPress());
      };
      const fillOffer = async (name: string) => {
        await settle(view, name);
        await press(name);
        const bonus = view.root.findAllByType("input").find((node) => node.props.label === "Bonus minutes");
        expect(bonus, "Bonus minutes").toBeDefined();
        await act(async () => bonus!.props.onChangeText("15"));
      };
      await press("Offer chore");
      await settle(view, `Reply to ${childName}`);
      await fillOffer(chore.name);
      await press("Send offer");
      await settle(view, "No time requests waiting.");
      expect(await child.listTimeAsks(childUser.id)).toMatchObject([{ id: ask.id, status: "offered", bonus_minutes: 15 }]);

      const otherNote = "Is tomorrow an option instead?";
      let declined!: Awaited<ReturnType<PaydirtClient["askForTime"]>>;
      await act(async () => { declined = await other.askForTime(otherNote); });
      await settle(view, otherNote);
      await press("Decline");
      await press("Not today");
      await press("Decline request");
      await settle(view, "No time requests waiting.");
      const requests = await other.pb.collection("time_asks").getFullList();
      expect(requests).toHaveLength(1);
      expect(requests[0]).toMatchObject({ id: declined.id, status: "denied", denial_reason: "Not today" });

      await press("Send bonus chore nudge");
      await press(childName);
      await fillOffer(extra.name);
      await press("Send nudge");
      for (let attempt = 0; attempt < 100 && button(view, "Send nudge"); attempt++) {
        await act(async () => { await new Promise((done) => setTimeout(done, 20)); });
      }
      expect(button(view, "Send nudge")).toBeUndefined();

      const nudge = await child.pb.collection("time_asks").getFirstListItem('origin = "nudge"');
      expect(nudge).toMatchObject({ child: childUser.id, status: "offered", bonus_minutes: 15 });
      expect(nudge.assignment).toBeTruthy();
      expect(await child.getBalance(childUser.id)).toBe(0);
      expect((await child.getTimeBank(childUser.id)).ledger).toHaveLength(0);
    } finally {
      if (view) await act(async () => view.unmount());
      await kid.login("parent1@test.local", "password123");
    }
  });

});
