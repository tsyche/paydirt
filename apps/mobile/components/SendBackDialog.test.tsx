import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Native adapters and the server client are the boundary.
const boundary = vi.hoisted(() => ({
  camera: vi.fn(async () => ({ canceled: false, assets: [{ uri: "file:///a.jpg" }] })),
  permission: vi.fn(async () => ({ status: "granted" })),
  reject: vi.fn(async (_id: string, _reason: string) => {}),
  upload: vi.fn(async (_url: string, _init: { body: FormData }) => ({ ok: true })),
}));
vi.mock("../lib/client", () => ({ client: { rejectAssignment: boundary.reject, pb: { authStore: { token: "t" } } }, pbUrl: "http://pb" }));
vi.mock("expo-file-system", () => ({ File: class extends Blob { constructor(uri: string) { super([uri]); } } }));
vi.mock("expo/fetch", () => ({ fetch: boundary.upload }));
vi.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: boundary.permission,
  launchCameraAsync: boundary.camera,
}));
vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  Image: () => null,
}));
vi.mock("react-native-paper", () => {
  const Container = ({ children }: { children: ReactNode }) => createElement("section", null, children);
  return {
    Portal: Container,
    Dialog: Object.assign(({ visible, children }: { visible: boolean; children: ReactNode }) => visible ? createElement("section", null, children) : null,
      { Title: Container, Content: ({ children, ...props }: { children: ReactNode }) => createElement("section", props, children), Actions: Container }),
    TextInput: Object.assign((props: object) => createElement("input", props), { Icon: () => null, Affix: () => null }),
    Text: ({ children, accessibilityRole }: { children: ReactNode; accessibilityRole?: string }) => createElement("span", { role: accessibilityRole }, children),
    Button: (props: object) => createElement("button", props),
  };
});
import { PartialCredit } from "./PartialCredit";
import { SendBackDialog } from "./SendBackDialog";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const onCancel = vi.fn();
const onSent = vi.fn(async () => {});
const element = (assignmentId: string | null) => createElement(SendBackDialog, { assignmentId, onCancel, onSent });

let view: ReactTestRenderer;
async function open(assignmentId: string | null = "a1") {
  await act(async () => { view = create(element(assignmentId)); });
}
const button = (label: string) => view.root.findAllByType("button").find((b) => [b.props.children].flat().join("") === label)!;
const input = () => view.root.findByType("input");
const inputSection = () => view.root.findAllByType("section").findLast((node) => node.findAllByType("input").includes(input()));
const press = (label: string) => act(async () => { button(label).props.onPress(); });
const type = (value: string) => act(async () => { input().props.onChangeText(value); });
const alerts = () => view.root.findAllByProps({ role: "alert" }).map((node) => node.props.children);

beforeEach(() => vi.clearAllMocks());

describe("send-back dialog", () => {
  it("asks for a message the kid will see, and stays closed without an assignment", async () => {
    await open(null);
    expect(view.toJSON()).toBeNull();
    await act(async () => view.update(element("a1")));
    expect(input().props.label).toBe("What needs redone?");
    expect(JSON.stringify(view.toJSON())).toContain("They will see this message.");
  });

  it("sends the trimmed reason, then reports it sent", async () => {
    await open();
    await type("  Sweep under the table  ");
    await press("Send back");
    expect(boundary.reject).toHaveBeenCalledExactlyOnceWith("a1", "Sweep under the table");
    expect(onSent).toHaveBeenCalledOnce();
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("uploads attached photos with the reason", async () => {
    await open();
    expect(inputSection()?.props.style?.gap ?? 0).toBeGreaterThanOrEqual(8);
    await type("Like this");
    await press("Take photo");
    expect(boundary.permission).toHaveBeenCalledOnce();
    expect(boundary.camera).toHaveBeenCalledOnce();
    await press("Send back");
    await act(() => vi.waitFor(() => expect(onSent).toHaveBeenCalledOnce()));
    const [url, init] = boundary.upload.mock.lastCall!;
    expect(url).toBe("http://pb/api/paydirt/assignments/a1/reject-with-photos");
    expect(init.body.get("reason")).toBe("Like this");
    expect(init.body.getAll("photos")).toHaveLength(1);
    expect(boundary.reject).not.toHaveBeenCalled();
  });

  it("explains denied camera permission and leaves the review open", async () => {
    boundary.permission.mockResolvedValueOnce({ status: "denied" });
    await open();
    await press("Take photo");
    expect(alerts()).toEqual(["Camera permission is needed to take a reference photo."]);
    expect(boundary.camera).not.toHaveBeenCalled();
    expect(onSent).not.toHaveBeenCalled();
  });

  it("passes a camera photo along with partial credit", async () => {
    const onApprove = vi.fn(async () => {});
    const chore = { reward: 10 } as Parameters<typeof PartialCredit>[0]["chore"];
    await act(async () => { view = create(createElement(PartialCredit, { chore, currency: "Grit", onApprove })); });
    await press("Give partial credit");
    expect(inputSection()?.props.style?.gap ?? 0).toBeGreaterThanOrEqual(8);
    await press("Take photo");
    await press("Approve 50%");
    expect(onApprove).toHaveBeenCalledExactlyOnceWith(50, [{ uri: "file:///a.jpg" }]);
  });

  it("locks both buttons while sending", async () => {
    let finish!: () => void;
    boundary.reject.mockImplementationOnce(() => new Promise<void>((done) => { finish = done; }));
    await open();
    await press("Send back");
    expect(button("Send back").props.disabled).toBe(true);
    expect(button("Cancel").props.disabled).toBe(true);
    await act(async () => finish());
    expect(button("Send back").props.disabled).toBe(false);
  });

  it("keeps the message and shows the error when sending fails", async () => {
    boundary.reject.mockRejectedValueOnce(new Error("Server unreachable"));
    await open();
    await type("Try again");
    await press("Send back");
    expect(alerts()).toEqual(["Server unreachable"]);
    expect(input().props.value).toBe("Try again");
    expect(onSent).not.toHaveBeenCalled();
  });

  it("starts blank after being cancelled and reopened", async () => {
    await open();
    await type("Old message");
    await press("Take photo");
    boundary.upload.mockRejectedValueOnce(new Error("Server unreachable"));
    await press("Send back");
    await act(() => vi.waitFor(() => expect(alerts()).toEqual(["Server unreachable"])));
    await press("Cancel");
    expect(onCancel).toHaveBeenCalledOnce();
    await act(async () => view.update(element(null)));
    await act(async () => view.update(element("a1")));
    expect(input().props.value).toBe("");
    expect(button("Remove photo 1")).toBeUndefined();
    expect(alerts()).toEqual([]);
  });
});
