import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

vi.mock("@react-native-community/datetimepicker", () => ({ DateTimePickerAndroid: { open: vi.fn() } }));
vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children }: { children: ReactNode }) => createElement("div", null, children),
  Pressable: ({ children }: { children: ReactNode }) => createElement("div", null, children),
}));
vi.mock("react-native-paper", () => ({
  Text: ({ children }: { children: ReactNode }) => createElement("span", null, children),
  Button: (props: object) => createElement("button", props),
  TextInput: Object.assign((props: object) => createElement("input", props), { Icon: () => null, Affix: () => null }),
}));
import { TimeRangeField } from "./TimeField";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(value: string, onChange = vi.fn()) {
  let view!: ReactTestRenderer;
  await act(async () => { view = create(createElement(TimeRangeField, { label: "Hours", value, onChange })); });
  const buttons = (label: string) => view.root.findAllByType("button").filter((b) => b.props.children === label);
  const times = () => view.root.findAllByType("input").map((i) => i.props.value);
  return { buttons, times, onChange };
}

it("lists windows in time order and only offers to remove the last one", async () => {
  const { buttons, times, onChange } = await render("15:00-17:00,08:00-09:00");
  expect(times()).toEqual(["8:00 AM", "9:00 AM", "3:00 PM", "5:00 PM"]);
  expect(buttons("Remove last window")).toHaveLength(1);
  await act(async () => { buttons("Remove last window")[0].props.onPress(); });
  expect(onChange).toHaveBeenLastCalledWith("08:00-09:00");
  expect(times()).toEqual(["8:00 AM", "9:00 AM"]);
});

it("adds a window only through the explicit add button, one unfinished window at a time", async () => {
  const { buttons, times } = await render("");
  expect(times()).toEqual([]);
  const add = () => buttons("Add window")[0];
  expect(add().props).toMatchObject({ icon: "plus", mode: "outlined", disabled: false });
  await act(async () => { add().props.onPress(); });
  expect(times()).toEqual(["", ""]);
  expect(add().props.disabled).toBe(true);
});
