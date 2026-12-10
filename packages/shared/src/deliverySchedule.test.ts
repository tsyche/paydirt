import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { deliveryWindowLabel } from "./timeBank";
import { changedWindows, deliveryDayDescription, deliveryDays, deliverySummary, setDeliveryDay, sortSchedule, sortWindows } from "./deliverySchedule";

const { windowFor } = createRequire(import.meta.url)("../../../pocketbase/pb_hooks/lib/grantWindows.js");

describe("delivery schedule editing", () => {
  it("preserves unrelated days when adding and resetting an exception", () => {
    const initial = '{"3":"17:00-20:00"}';
    const next = setDeliveryDay(initial, 5, "none");
    expect(deliveryDays(next)).toEqual({ "3": "17:00-20:00", "5": "none" });
    expect(deliveryDays(setDeliveryDay(next, 3, ""))).toEqual({ "5": "none" });
  });
  it("names explicit modes and formats windows for the day summary", () => {
    expect(deliverySummary("none")).toBe("No delivery");
    expect(deliverySummary("all")).toBe("All day");
    expect(deliverySummary("", "Use household")).toBe("Use household");
    expect(deliverySummary("06:00-07:00,15:00-20:00")).toBe("6:00 AM – 7:00 AM, 3:00 PM – 8:00 PM");
  });
});

describe("delivery day description", () => {
  const household = { grant_weekday_window: "14:30-20:30", grant_weekend_window: "", grant_day_windows: '{"3":"12:15-20:30"}' };
  const own = { grant_weekday_window: "05:30-08:50", grant_weekend_window: "", grant_day_windows: "" };

  it("names the kid's own default hours, even over a household day exception", () => {
    expect(deliveryDayDescription(1, own, household)).toBe("5:30 AM – 8:50 AM · own weekday hours");
    expect(deliveryDayDescription(3, own, household)).toBe("5:30 AM – 8:50 AM · own weekday hours");
  });

  it("shows the actual household hours a kid inherits", () => {
    expect(deliveryDayDescription(3, { ...own, grant_weekday_window: "" }, household)).toBe("12:15 PM – 8:30 PM · household");
    expect(deliveryDayDescription(6, own, household)).toBe("All day · household");
  });

  it("marks day exceptions and describes the household's own editor", () => {
    expect(deliveryDayDescription(5, { ...own, grant_day_windows: '{"5":"none"}' }, household)).toBe("No delivery · this day only");
    expect(deliveryDayDescription(3, household)).toBe("12:15 PM – 8:30 PM · this day only");
    expect(deliveryDayDescription(6, household)).toBe("All day · weekend hours");
  });

  it("agrees with the server's precedence for every day", () => {
    const record = (values: Record<string, string>) => ({ getString: (key: string) => values[key] ?? "" });
    for (const kid of [own, { ...own, grant_weekday_window: "", grant_day_windows: '{"0":"none"}' }]) {
      for (let day = 0; day < 7; day++) {
        const server = windowFor(record(household), record(kid), null, { weekday: () => day });
        const shown = deliveryDayDescription(day, kid, household).split(" · ")[0];
        expect(shown).toBe(deliverySummary(server, "All day"));
      }
    }
  });
});

describe("window order", () => {
  const evening = "16:30-20:30,05:30-08:50";
  const sorted = "05:30-08:50,16:30-20:30";

  it("sorts by start time and leaves single values and keywords alone", () => {
    expect(sortWindows(evening)).toBe(sorted);
    for (const value of ["", "all", "none", "05:30-08:50"]) expect(sortWindows(value)).toBe(value);
    expect(sortWindows(",16:30-20:30")).toBe("16:30-20:30,"); // unfinished row stays last
  });

  it("sorts every field of a schedule before it is saved", () => {
    expect(sortSchedule({ grant_weekday_window: evening, grant_weekend_window: "", grant_day_windows: JSON.stringify({ 3: evening }) }))
      .toEqual({ grant_weekday_window: sorted, grant_weekend_window: "", grant_day_windows: JSON.stringify({ 3: sorted }) });
    expect(sortSchedule({ grant_weekday_window: "", grant_weekend_window: "", grant_day_windows: "" }).grant_day_windows).toBe("");
  });

  it("shows stored out-of-order windows in time order", () => {
    expect(deliverySummary(evening)).toBe("5:30 AM – 8:50 AM, 4:30 PM – 8:30 PM");
    expect(deliveryWindowLabel({ open: true, window: evening, next: "" }, 0)).toBe("Allowed 05:30–08:50, 16:30–20:30");
  });
});

describe("changed windows", () => {
  const before = { grant_weekday_window: "05:30-08:50", grant_weekend_window: "", grant_day_windows: "" };

  it("is empty when nothing was edited, and otherwise holds only edited fields, in time order", () => {
    expect(changedWindows(before, { ...before })).toEqual({});
    expect(changedWindows(before, { ...before, grant_weekend_window: "16:30-20:30,05:30-08:50" }))
      .toEqual({ grant_weekend_window: "05:30-08:50,16:30-20:30" });
  });
});
