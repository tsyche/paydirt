import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: ({ children }: { children: ReactNode }) => createElement("div", null, children),
}));
vi.mock("react-native-paper", () => ({
  Text: ({ children }: { children: ReactNode }) => createElement("span", null, children),
  Button: (props: object) => createElement("button", props),
}));
import { ChoreNotes } from "./ChoreNotes";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function render(text?: string) {
  let view!: ReactTestRenderer;
  await act(async () => { view = create(createElement(ChoreNotes, { text })); });
  return view;
}

it("hides instructions until More details is pressed, and hides them again", async () => {
  const view = await render("Use the blue bin.");
  const button = () => view.root.findByType("button");
  const shown = () => view.root.findAllByType("span").map((node) => node.props.children);
  expect(shown()).toEqual([]);
  expect(button().props.children).toBe("More details");
  await act(async () => { button().props.onPress(); });
  expect(shown()).toEqual(["Use the blue bin."]);
  expect(button().props.children).toBe("Less details");
  await act(async () => { button().props.onPress(); });
  expect(shown()).toEqual([]);
});

it.each([undefined, "", "   "])("renders nothing without instructions (%j)", async (text) => {
  expect((await render(text)).toJSON()).toBeNull();
});
