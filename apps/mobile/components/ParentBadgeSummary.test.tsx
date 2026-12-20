import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { expect, it, vi } from "vitest";

const { Box } = vi.hoisted(() => ({ Box: ({ children }: { children?: ReactNode }) => children as never }));
vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: Box,
  ScrollView: Box,
}));
vi.mock("react-native-paper", () => ({
  useTheme: () => ({ colors: { onSurfaceVariant: "#000", surfaceVariant: "#eee" } }),
  Text: ({ children }: { children?: ReactNode }) => createElement("span", null, children),
  Button: (props: object) => createElement("button", props),
  IconButton: (props: object) => createElement("button", { ...props, "data-icon": true }),
  Dialog: Object.assign(({ visible, children }: { visible: boolean; children?: ReactNode }) => (visible ? createElement("section", null, children) : null),
    { Title: Box, Content: Box, ScrollArea: Box, Actions: Box }),
  Portal: Box,
}));
vi.mock("../lib/client", () => ({
  client: {
    getBadgeInputs: vi.fn(async () => ({ approvedCount: 12, earned: [], kudosCount: 2 })),
  },
}));
import { ParentBadgeSummary } from "./ParentBadgeSummary";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const kid = { id: "k1", display_name: "Kid One", balance: 0, streak_count: 0 } as never;

it("shows a badge banner and an info icon, and opens the badge list", async () => {
  let view!: ReactTestRenderer;
  await act(async () => { view = create(createElement(ParentBadgeSummary, { kid, goals: [] })); });
  expect(view.root.findAllByType("button").some((n) => n.props.accessibilityLabel === "About badge tiers and earned counts")).toBe(true);
  const banner = view.root.findAllByType("button").find((n) => String(n.props.accessibilityLabel).includes("View badge details"))!;
  // first_chore + ten_chores by stat, plus Great work
  expect(banner.props.children).toBe("🏅 3 badges earned");
  await act(async () => { banner.props.onPress(); });
  expect(JSON.stringify(view.toJSON())).toContain("Kid One’s badges");
});
