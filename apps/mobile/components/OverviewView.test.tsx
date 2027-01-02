import { createElement, type ReactNode } from "react";
import { act, create, type ReactTestRenderer, type ReactTestRendererJSON } from "react-test-renderer";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { Box, api } = vi.hoisted(() => ({
  Box: ({ children }: { children?: ReactNode }) => (children ?? null) as never,
  api: {
    listTransactionsInRange: vi.fn(),
    listApprovedInRange: vi.fn(async () => []),
    listSpendRequestsInRange: vi.fn(async () => []),
  },
}));
vi.mock("react-native", () => ({
  StyleSheet: { create: (styles: object) => styles },
  View: Box,
  ScrollView: Box,
  Modal: Box,
  ActivityIndicator: () => null,
}));
vi.mock("react-native-paper", () => ({
  useTheme: () => ({ colors: { onSurfaceVariant: "#000", surfaceVariant: "#eee", background: "#fff", error: "#b00020" } }),
  Text: ({ children, style }: { children?: ReactNode; style?: object }) => createElement("span", { style }, children),
  Button: (props: object) => createElement("button", props),
  SegmentedButtons: (props: object) => createElement("segmented", props),
  Card: Object.assign(Box, { Content: Box, Title: Box }),
  Appbar: Object.assign(Box, { Header: Box, Action: Box, BackAction: Box, Content: Box }),
  DataTable: Object.assign(Box, { Header: Box, Title: Box, Row: Box, Cell: Box }),
  Divider: () => null,
  Surface: Box,
  ActivityIndicator: () => null,
}));
vi.mock("../lib/client", () => ({ client: api }));

import { OverviewView } from "./OverviewView";
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Wed 2026-11-04 12:00 in America/Los_Angeles; the window is [2026-10-05, 2026-11-02).
const OLD = "2026-01-05 18:00:00.000Z";
const kid = (id: string, name: string, created = OLD) =>
  ({ id, display_name: name, created, balance: 0, streak_count: 0 }) as never;
const household = { id: "h1", currency_name: "Nuggets", goods_rate: 10 } as never;
const chores = [{ id: "c1", type: "recurring", cadence: "daily", reward: 10 }] as never[]; // 70 a week
const heldByChore = { c1: new Set(["k1", "k2"]) };
const row = (user: string, day: string, amount: number, type = "earn") =>
  ({ id: `${user}-${day}-${type}`, user, amount, type, created: `${day} 20:00:00.000Z` });

type Fetch = (ids: string[]) => Promise<unknown[]>;
const isAverage = (start: string, end: string) => start === "2026-10-05" && end === "2026-11-02";
const averageCalls = () => api.listTransactionsInRange.mock.calls.filter((c) => isAverage(c[1], c[2])).length;
/** Serve the four-week request with `average`, every period request with `period`. */
function serve(average: Fetch, period: Fetch = async () => []) {
  api.listTransactionsInRange.mockImplementation((ids: string[], start: string, end: string) =>
    isAverage(start, end) ? average(ids) : period(ids));
}
const rows = (list: ReturnType<typeof row>[]): Fetch => async (ids) => list.filter((r) => ids.includes(r.user));

let view: ReactTestRenderer;
const element = (kids: never[]) => createElement(OverviewView, { household, kids, chores, heldByChore });
const render = async (kids: never[]) => { await act(async () => { view = create(element(kids)); }); };

type Node = ReactTestRendererJSON | string;
function text(nodes: Node[] | Node | null): string {
  if (nodes === null) return "";
  if (typeof nodes === "string") return nodes;
  if (!Array.isArray(nodes)) return text(nodes.children ?? []);
  return nodes.reduce<string>((out, n, i) => out + (i && !(typeof n === "string" && typeof nodes[i - 1] === "string") ? " " : "") + text(n), "");
}
const screen = () => text(view.toJSON() as Node | Node[]);
const section = () => screen().slice(screen().indexOf("Weekly potential per kid"));
/** One kid's entry in the potential section: from their name to the next kid's. */
function entry(name: string, next?: string): string {
  const from = section().indexOf(name);
  return section().slice(from, next ? section().indexOf(next, from) : undefined);
}
const average = (s: string) => /Avg[^\d–…]*?(?:(?:4|four)[ -]?w(?:ee)?ks?[^\d–…]*)?(–|…|\d+(?:\.\d+)?)/.exec(s)?.[1];
const potential = (s: string) => /Potential[^\d]*(\d+)/.exec(s)?.[1];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-11-04T20:00:00Z"));
  api.listTransactionsInRange.mockReset();
});
afterEach(async () => {
  await act(async () => { view.unmount(); });
  vi.useRealTimers();
});

it("labels the real average and the potential for each kid, with the currency name", async () => {
  serve(rows([row("k1", "2026-10-07", 40), row("k1", "2026-10-21", 20), row("k1", "2026-10-28", 20), row("k1", "2026-10-14", 99, "kudos")]));
  await render([kid("k1", "Kid One"), kid("k2", "Kid Two")]);
  const one = entry("Kid One", "Kid Two");
  expect(one).toMatch(/Avg[^.]*Nuggets|Nuggets[^.]*Avg/);
  expect(one).toMatch(/Potential[^.]*Nuggets|Nuggets[^.]*Potential/);
  expect(average(one)).toBe("20");
  expect(potential(one)).toBe("70");
  expect(average(entry("Kid Two", "Potential is a ceiling"))).toBe("0");
});

it("explains the average and keeps the explanation of the potential", async () => {
  serve(rows([]));
  await render([kid("k1", "Kid One")]);
  expect(section()).toMatch(/last (four|4) full weeks/i);
  expect(section()).toMatch(/one-off chores? and streak bonus/i);
  expect(section()).toMatch(/exceed/i);
  expect(section()).toContain("Potential is a ceiling: limits are advisory, one-offs are not counted");
});

it("shows a dash without a full week, divides a newer kid by their own weeks and rounds", async () => {
  serve(rows([row("k1", "2026-10-28", 50), row("k2", "2026-10-20", 20), row("k2", "2026-10-27", 31)]));
  await render([kid("k1", "Kid One", "2026-10-27 20:00:00.000Z"), kid("k2", "Kid Two", "2026-10-19 20:00:00.000Z")]);
  expect(average(entry("Kid One", "Kid Two"))).toBe("–");
  expect(average(entry("Kid Two"))).toBe("26"); // 51 / 2 = 25.5
});

it("does not refetch or change the average when the period changes", async () => {
  serve(rows([row("k1", "2026-10-07", 80)]));
  await render([kid("k1", "Kid One")]);
  expect(average(entry("Kid One"))).toBe("20");
  const segmented = () => view.root.findByType("segmented" as never);
  const press = (label: string) => view.root.findAllByType("button").find((b) => b.props.accessibilityLabel === label)!.props.onPress();
  for (const kind of ["week", "year", "month"]) {
    await act(async () => { segmented().props.onValueChange(kind); });
    await act(async () => { press("Previous period"); });
    await act(async () => { press("Previous period"); });
    await act(async () => { press("Next period"); });
    expect(average(entry("Kid One"))).toBe("20");
  }
  expect(averageCalls()).toBe(1);
});

it("shows '…' while first loading and keeps the old figure during a refresh", async () => {
  let release!: (v: unknown[]) => void;
  const held: Fetch = () => new Promise((resolve) => { release = resolve; });
  serve(held);
  await render([kid("k1", "Kid One")]);
  expect(average(entry("Kid One"))).toBe("…");
  await act(async () => { release([row("k1", "2026-10-07", 80)]); });
  expect(average(entry("Kid One"))).toBe("20");

  await act(async () => { view.update(element([kid("k1", "Kid One")])); }); // dashboard reload: new array
  expect(average(entry("Kid One"))).toBe("20");
  await act(async () => { release([row("k1", "2026-10-07", 120)]); });
  expect(average(entry("Kid One"))).toBe("30");
});

const errorText = () => view.root.findAll((n) =>
  typeof n.type === "string" && [n.props.style].flat().some((s) => s?.color === "#b00020")).map((n) => [n.props.children].flat().join(""));

it("shows an error, and no figure, when the four-week request fails, even after changing period", async () => {
  serve(async () => { throw new Error("average down"); }, rows([row("k1", "2026-11-03", 55)]));
  await render([kid("k1", "Kid One")]);
  const check = () => {
    expect(errorText().join(" ")).not.toBe("");
    const cell = entry("Kid One", "Potential is a ceiling").split("Avg")[1]!
      .replace(/(4|four)[ -]?w(ee)?ks?/i, "").split(/Potential|\d+ recurring|\$|~|\+/)[0];
    expect(cell).not.toMatch(/\d|–/);
    expect(screen()).toContain("55 Nuggets"); // period totals still load
  };
  check();
  await act(async () => { view.root.findByType("segmented" as never).props.onValueChange("week"); });
  check();
});

it("still shows the average when only the period request fails", async () => {
  serve(rows([row("k1", "2026-10-07", 80)]), async () => { throw new Error("period down"); });
  await render([kid("k1", "Kid One")]);
  expect(errorText().join(" ")).not.toBe("");
  expect(average(entry("Kid One"))).toBe("20");
});
