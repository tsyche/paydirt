import { createElement, useState, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

vi.mock("react-native-paper", () => ({
  useTheme: () => ({ colors: { primary: "#6750a4" } }),
  Icon: (props: object) => createElement("i", props),
  Chip: ({ icon, children, ...props }: { icon?: (p: { size: number }) => ReactNode; children: ReactNode }) =>
    createElement("label", props, icon?.({ size: 18 }), children),
  Button: (props: object) => createElement("button", props),
}));
import { AssignKids } from "./AssignKids";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const none = new Set<string>();
const kid = new Set(["k1"]);

const takeOff = vi.fn();

function Harness({ open = none, standing = none, atLimit = new Map<string, number>() }: {
  open?: Set<string>; standing?: Set<string>; atLimit?: Map<string, number>;
}) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  return createElement(AssignKids, {
    kids: [{ id: "k1", display_name: "Kid 1" }], open, standing, atLimit, picked, busy: false, onAssign: () => {}, onTakeOff: takeOff,
    onToggle: (id) => setPicked((cur) => (cur.has(id) ? new Set() : new Set([id]))),
  });
}

async function render(props: Parameters<typeof Harness>[0]) {
  let view!: ReactTestRenderer;
  await act(async () => { view = create(createElement(Harness, props)); });
  const chip = () => view.root.findByType("label").props;
  return {
    chip,
    tap: () => act(async () => { chip().onPress(); }),
    icon: () => view.root.findAllByType("i")[0]?.props.source,
    button: () => view.root.findByType("button").props,
  };
}

it("tells the parent that tapping a standing kid adds another, and lets them take it back", async () => {
  const view = await render({ standing: kid });
  expect(view.chip()).toMatchObject({ selected: true, disabled: false });
  expect(view.icon()).toBe("check-circle");
  expect(view.button()).toMatchObject({ children: "Assign", disabled: true });
  await view.tap();
  expect(view.chip().accessibilityLabel).toBe("Kid 1, adding another");
  expect(view.icon()).toBe("plus-circle");
  expect(view.button()).toMatchObject({ children: "Assign (1)", disabled: false });
  await view.tap();
  expect(view.icon()).toBe("check-circle");
  expect(view.button()).toMatchObject({ children: "Assign", disabled: true });
});

it("shows the at-limit icon for a kid who also holds the chore", async () => {
  const view = await render({ standing: kid, atLimit: new Map([["k1", 1]]) });
  expect(view.icon()).toBe("alert-circle");
  expect(view.chip()).toMatchObject({ selected: true, disabled: false });
});

it("leaves a kid with only a finished one-off unticked, and counts a first pick", async () => {
  const view = await render({});
  expect(view.chip().selected).toBe(false);
  expect(view.icon()).toBeUndefined();
  await view.tap();
  expect(view.chip().accessibilityLabel).toBe("Kid 1");
  expect(view.button().children).toBe("Assign (1)");
});

it("locks a kid with an open one-off or bonus occurrence", async () => {
  const view = await render({ open: kid });
  expect(view.chip()).toMatchObject({ selected: true, disabled: true, accessibilityLabel: "Kid 1, assigned" });
  expect(view.chip().onClose).toBeUndefined();
});

it.each([["between occurrences", {}], ["with one open", { open: kid }]])("offers to take a kid off a recurring chore %s", async (_when, extra) => {
  takeOff.mockClear();
  const view = await render({ standing: kid, ...extra });
  // Paper disables the × together with the chip, so the chip itself must stay enabled.
  expect(view.chip()).toMatchObject({ disabled: false, closeIconAccessibilityLabel: "Take Kid 1 off this chore" });
  expect(view.chip().onPress === undefined).toBe("open" in extra);
  view.chip().onClose();
  expect(takeOff).toHaveBeenCalledWith("k1");
});
