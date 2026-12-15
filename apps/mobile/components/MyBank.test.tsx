import { createElement, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async () => null,
  setItem: async () => {},
} }));
vi.mock("react-native", () => ({
  View: ({ children, accessibilityLabel, style }: { children: ReactNode; accessibilityLabel?: string; style?: CSSProperties | CSSProperties[] }) =>
    createElement("div", { "aria-label": accessibilityLabel, style: Array.isArray(style) ? Object.assign({}, ...style) : style }, children),
  StyleSheet: { create: (styles: unknown) => styles },
}));
vi.mock("react-native-paper", () => {
  const Container = ({ children }: { children: ReactNode }) => createElement("section", null, children);
  return {
    Card: Object.assign(Container, { Content: Container }),
    Text: ({ children, style }: { children: ReactNode; style?: CSSProperties }) => createElement("span", { style }, children),
    Icon: () => null,
    ProgressBar: ({ progress }: { progress: number }) => createElement("progress", { value: progress, max: 1 }),
    useTheme: () => ({ colors: {
      primary: "#2f7d4f", primaryContainer: "#d4eddb", onPrimaryContainer: "#123322",
      surface: "#fff", surfaceVariant: "#eee", onSurface: "#222", onSurfaceVariant: "#555",
      outlineVariant: "#ccc", secondaryContainer: "#dde", onSecondaryContainer: "#223",
    } }),
  };
});
import { MyBank } from "./MyBank";

const props = {
  balance: 100, currency: "Grit", goodsRate: 10, screenRate: 2,
  assignments: [{ id: "a", status: "completed", expand: { chore: { reward: 20, pay_mode: "bucks" } } }],
  goals: [{ id: "goal", name: "New bike", target: 150, achieved: false }],
  requests: [{ id: "spend", amount: 30, status: "pending" }],
  grants: [{ id: "grant", minutes: 30, grant_delivered_seconds: 900, grant_status: "queued" }],
} as ComponentProps<typeof MyBank>;
const render = (extra: Partial<typeof props> = {}) =>
  renderToStaticMarkup(createElement(MyBank, { ...props, ...extra })).replace(/<[^>]+>/g, " ");

describe("My Bank reward information", () => {
  it("rounds fractional totals without changing the dollar conversion", () => {
    const text = render({ balance: 100.01000000000002, expiringGrit: 12.00000000000001 });
    expect(text).toMatch(/70\s+Grit/);
    expect(text).toContain("$7.00");
    expect(text).toContain("12 Grit expires within 7 days.");
    expect(text).not.toContain("100.01000000000002");
  });

  it.each([false, true])("shows positive expiry forecasts only (simple=%s)", (simple) => {
    expect(render({ simple, expiringGrit: 12 })).toContain("12 Grit expires within 7 days.");
    expect(render({ simple, expiringGrit: 0 })).not.toContain("expires within 7 days.");
  });

  it.each([false, true])("preserves available funds, estimates, conversions, and queued remainder (simple=%s)", (simple) => {
    const text = render({ simple });
    expect(text).toMatch(/70\s+Grit/);
    expect(text).toContain("$7.00");
    expect(text).toContain("35 min");
    expect(text).toMatch(/20\s+Grit/);
    expect(text).toContain("15 min queued");
    expect(text).toContain("New bike");
    expect(text).toContain("150");
  });
  it.each([false, true])("puts a reached goal in its own box with room for its full name (simple=%s)", (simple) => {
    const name = "A long savings goal name that needs room to wrap on a narrow phone";
    const markup = renderToStaticMarkup(createElement(MyBank, {
      ...props, simple, goals: [{ ...props.goals[0]!, name, achieved: true }],
    }));
    expect(markup).toMatch(/<div style="[^"]*border-width:1px[^"]*border-radius:16px[^"]*"><div style="[^"]*"><span style="[^"]*flex:1;min-width:0[^"]*">A long savings goal name/);
    expect(markup).toContain("Goal reached");
    expect(markup).toContain("150 Grit · about $15.00");
    expect(markup).not.toContain("current rate");
  });
  it("does not invent a money conversion when the household has no money rate", () => {
    const text = render({ goodsRate: 0, goals: [] });
    expect(text).not.toContain("$");
    expect(text).toContain("No savings goal yet");
  });
});
