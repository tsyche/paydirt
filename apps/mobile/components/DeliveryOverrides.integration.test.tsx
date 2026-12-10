import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "node:net";
import { PaydirtClient, type User } from "@paydirt/shared";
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
    Animated: { Value: class { setValue() {} }, View: Container, spring: () => ({ start() {} }) }, PanResponder: { create: () => ({ panHandlers: {} }) }, BackHandler: { addEventListener: () => ({ remove() {} }) }, useWindowDimensions: () => ({ width: 400 }), useColorScheme: () => "light", Platform: { OS: "android" }, Text: Container, Modal: ({ visible, children }: { visible: boolean; children?: ReactNode }) => visible ? createElement("section", null, children) : null, Easing: {}, Alert: { alert: vi.fn() },
    Image: Container, View: Container, ScrollView: Container, RefreshControl: Container,
    Pressable: ({ children, ...props }: { children: ReactNode | ((state: { pressed: boolean }) => ReactNode) }) =>
      createElement("button", props, typeof children === "function" ? children({ pressed: false }) : children),
    TouchableOpacity: Container,
    StyleSheet: { create: (s: unknown) => s },
  };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: ReactNode }) => createElement("div", null, children) }));
vi.mock("@expo/vector-icons", () => ({ MaterialCommunityIcons: () => null }));
// The system clock dialog: each open() "picks" the next queued time.
const picks = vi.hoisted(() => [] as string[]);
vi.mock("@react-native-community/datetimepicker", () => ({ DateTimePickerAndroid: {
  open({ onChange }: { onChange: (event: { type: string }, date: Date) => void }) {
    const [hours, minutes] = picks.shift()!.split(":").map(Number);
    const date = new Date();
    date.setHours(hours!, minutes!, 0, 0);
    onChange({ type: "set" }, date);
  },
} }));
vi.mock("expo-notifications", () => ({ cancelScheduledNotificationAsync: vi.fn(async () => {}) }));
vi.mock("expo-device", () => ({ deviceType: 1, DeviceType: { TABLET: 2 } }));
vi.mock("expo-image-picker", () => ({}));
vi.mock("expo-file-system/legacy", () => ({}));
vi.mock("react-native-paper", () => {
  const Container = ({ children, ...props }: { children?: ReactNode }) => createElement("section", props, children);
  const Button = (props: object) => createElement("button", props);
  return {
    List: { Accordion: Container, Item: Container, Icon: Container, Section: Container }, Portal: Container, Appbar: { Header: Container, BackAction: Button, Content: Container, Action: Button }, BottomNavigation: { Bar: (props: object) => createElement("nav", props) }, Divider: Container, Icon: Container, Badge: Container, HelperText: Container, SegmentedButtons: (props: object) => createElement("select", props), Menu: Object.assign(({ visible, anchor, children }: { visible: boolean; anchor: ReactNode; children?: ReactNode }) => createElement("section", null, anchor, visible ? children : null), { Item: Button }),
    Dialog: Object.assign(({ visible, children }: { visible: boolean; children?: ReactNode }) => visible ? createElement("section", null, children) : null,
      { Title: Container, Content: Container, Actions: Container, ScrollArea: Container }),
    TextInput: Object.assign((props: object) => createElement("input", props), { Icon: () => null, Affix: () => null }),
    Card: Object.assign(Container, { Content: Container }), Text: Container, Button, IconButton: Button,
    Chip: Container, ProgressBar: () => null, Switch: (props: object) => createElement("input", props),
    Snackbar: Container, Banner: () => null,
    useTheme: () => ({ colors: { primary: "#123456", error: "#aa0000", secondaryContainer: "#eeeeee" } }),
  };
});
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Only the platform adapters are faked; the editor, client and PocketBase are real.
describe("Native delivery window editor (isolated PocketBase)", () => {
  const repo = resolve(import.meta.dirname, "../../..");
  const root = mkdtempSync(join(tmpdir(), "paydirt-windows-native-"));
  let server: ChildProcess | undefined;
  let parent: PaydirtClient;
  let target: string;
  let stopReachability: () => void;
  let DeliveryOverrides: typeof import("./DeliveryOverrides").DeliveryOverrides;

  beforeAll(async () => {
    const reservation = createServer();
    await new Promise<void>((done) => reservation.listen(0, "127.0.0.1", done));
    const port = (reservation.address() as { port: number }).port;
    await new Promise<void>((done) => reservation.close(() => done()));
    const url = `http://127.0.0.1:${port}`;
    const hooks = join(root, "hooks");
    cpSync(join(repo, "pocketbase/pb_hooks"), hooks, { recursive: true });
    const binary = join(repo, "pocketbase/pocketbase");
    const args = ["--dir", join(root, "data"), "--migrationsDir", join(repo, "pocketbase/pb_migrations")];
    execFileSync(binary, ["migrate", "up", ...args], { stdio: "ignore" });
    execFileSync(binary, ["superuser", "upsert", "admin@paydirt.local", "password123", ...args], { stdio: "ignore" });
    server = spawn(binary, ["serve", ...args, "--hooksDir", hooks, "--http", `127.0.0.1:${port}`], {
      stdio: "ignore", env: { ...process.env, NTFY_DISABLED: "1", FL_AUTOMATION_ENABLED: "0" },
    });
    let healthy = false;
    for (let attempt = 0; attempt < 50; attempt++) {
      try { healthy = (await fetch(`${url}/api/health`)).ok; } catch { /* Startup. */ }
      if (healthy) break;
      await new Promise((done) => setTimeout(done, 100));
    }
    if (!healthy) throw new Error("Isolated PocketBase did not start");
    execFileSync(process.execPath, [join(repo, "pocketbase/seed.mjs")], { stdio: "ignore", env: { ...process.env, PB_URL: url } });
    parent = new PaydirtClient(url);
    vi.stubEnv("EXPO_PUBLIC_POCKETBASE_URL", url);
    const mobile = await import("../lib/client");
    stopReachability = mobile.reachability.stop;
    await mobile.client.login("parent1@test.local", "password123");
    await parent.login("parent1@test.local", "password123");
    target = (await parent.listChildren(parent.currentUser!.household))[0]!.id;
    DeliveryOverrides = (await import("./DeliveryOverrides")).DeliveryOverrides;
  }, 20_000);

  afterAll(async () => {
    stopReachability?.();
    vi.unstubAllEnvs();
    if (server && server.exitCode === null) {
      const exited = new Promise<void>((done) => server!.once("exit", () => done()));
      server.kill();
      await exited;
    }
    rmSync(root, { recursive: true, force: true });
  });

  const stored = () => parent.pb.collection("users").getOne<User>(target);
  const reset = (weekday: string) => parent.pb.collection("users").update(target, {
    grant_weekday_window: weekday, grant_weekend_window: "", grant_day_windows: "",
  });
  /** What "leave the screen and come back" does: a fresh record and a fresh editor. */
  async function openEditor() {
    const kid = await stored();
    let screen!: ReactTestRenderer;
    await act(async () => {
      screen = create(createElement(DeliveryOverrides, { kid, household: null, onSaved: async () => {} }));
    });
    await press(screen, "Edit delivery hours");
    return screen;
  }
  const text = (node: { children: unknown[] }): string =>
    node.children.map((child) => typeof child === "string" ? child : text(child as { children: unknown[] })).join("");
  const button = (screen: ReactTestRenderer, label: string) =>
    screen.root.findAll((node) => node.type === "button" && text(node) === label)[0]!;
  async function press(screen: ReactTestRenderer, label: string) {
    await act(async () => { await button(screen, label).props.onPress(); });
  }
  const shownTimes = (screen: ReactTestRenderer) => screen.root
    .findAll((node) => node.type === "input" && ["From", "Until"].includes(node.props.label))
    .map((node) => node.props.value);

  it("keeps both weekday windows after saving, leaving and coming back", async () => {
    await reset("05:30-08:50");
    const screen = await openEditor();
    await press(screen, "Add window");
    const rows = screen.root.findAll((node) => node.type === "button" && String(node.props.accessibilityLabel).startsWith("From:"));
    picks.push("16:30");
    await act(async () => { rows[1]!.props.onPress(); });
    const ends = screen.root.findAll((node) => node.type === "button" && String(node.props.accessibilityLabel).startsWith("Until:"));
    picks.push("20:30");
    await act(async () => { ends[1]!.props.onPress(); });
    await press(screen, "Save delivery hours");
    expect((await stored()).grant_weekday_window).toBe("05:30-08:50,16:30-20:30");
    await act(async () => screen.unmount());

    const again = await openEditor();
    expect(shownTimes(again)).toEqual(["5:30 AM", "8:50 AM", "4:30 PM", "8:30 PM"]);
    await act(async () => again.unmount());
  });

  it("shows the current hours read-only until Edit is pressed", async () => {
    await reset("05:30-08:50,16:30-20:30");
    const kid = await stored();
    let screen!: ReactTestRenderer;
    await act(async () => {
      screen = create(createElement(DeliveryOverrides, { kid, household: null, onSaved: async () => {} }));
    });
    expect(text(screen.root)).toContain("Monday: 5:30 AM – 8:50 AM, 4:30 PM – 8:30 PM · own weekday hours");
    expect(button(screen, "Save delivery hours")).toBeUndefined();
    await act(async () => screen.unmount());
  });

  it("shows why a save failed next to the Save button, not below the schedule", async () => {
    await reset("05:30-08:50");
    const screen = await openEditor();
    await press(screen, "Add window"); // left empty: the server refuses the whole save
    const from = screen.root.findAll((node) => node.type === "button" && String(node.props.accessibilityLabel).startsWith("From:"));
    picks.push("16:30");
    await act(async () => { from[1]!.props.onPress(); });
    await press(screen, "Save delivery hours");
    expect((await stored()).grant_weekday_window).toBe("05:30-08:50");
    const page = text(screen.root);
    expect(page).toContain("Choose a start and end");
    expect(page.indexOf("Choose a start and end")).toBeLessThan(page.indexOf("Queued time is delivered"));
    await act(async () => screen.unmount());
  });

  it("asks before discarding unsaved hours, and not when nothing changed", async () => {
    await reset("05:30-08:50");
    const { Alert } = await import("react-native");
    const alert = vi.mocked(Alert.alert);
    alert.mockClear();
    const screen = await openEditor();
    await press(screen, "Cancel");
    expect(alert).not.toHaveBeenCalled();
    expect(button(screen, "Save delivery hours")).toBeUndefined();

    await press(screen, "Edit delivery hours");
    await press(screen, "Add window");
    const from = screen.root.findAll((node) => node.type === "button" && String(node.props.accessibilityLabel).startsWith("From:"));
    picks.push("16:30"); // a blank row is nothing to lose; a picked time is
    await act(async () => { from[1]!.props.onPress(); });
    await press(screen, "Cancel");
    const [keep, discard] = alert.mock.calls.at(-1)![2]!;
    expect(keep!.text).toBe("Keep editing");
    expect(button(screen, "Save delivery hours")).toBeDefined(); // still open
    await act(async () => discard!.onPress!());
    expect(button(screen, "Save delivery hours")).toBeUndefined();
    expect((await stored()).grant_weekday_window).toBe("05:30-08:50");
    await act(async () => screen.unmount());
  });

  it("does not overwrite newer hours when saving a screen that was left open", async () => {
    await reset("05:30-08:50");
    const stale = await openEditor();
    await reset("05:30-08:50,16:30-20:30"); // saved from another device meanwhile
    await press(stale, "Save delivery hours");
    expect((await stored()).grant_weekday_window).toBe("05:30-08:50,16:30-20:30");
    await act(async () => stale.unmount());
  });
});
