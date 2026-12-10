import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DeliverySchedule } from "./DeliverySchedule";

describe("weekly delivery editor", () => {
  it("lists a day's windows in time order", () => {
    const html = renderToStaticMarkup(createElement(DeliverySchedule, {
      value: { grant_weekday_window: "16:30-20:30,05:30-08:50", grant_weekend_window: "", grant_day_windows: "" },
      onChange: () => {},
    }));
    expect(html.indexOf('value="05:30"')).toBeGreaterThan(-1);
    expect(html.indexOf('value="05:30"')).toBeLessThan(html.indexOf('value="16:30"'));
  });
  it("renders seven named day summaries and explicit delivery choices", () => {
    const html = renderToStaticMarkup(createElement(DeliverySchedule, {
      value: { grant_weekday_window: "15:00-20:00", grant_weekend_window: "", grant_day_windows: '{"3":"17:00-20:00","5":"none"}' },
      onChange: () => {},
    }));
    expect(html).toContain("Wednesday · 5:00 PM");
    expect(html).toContain("Friday · No delivery");
    expect(html).toContain("Sunday · All day");
    expect(html).toContain("Specific hours");
    expect(html.match(/class="settings-group"/g)).toHaveLength(8);
    expect(html).toContain("Advanced: set single days (2 set)");
    expect(html).toContain("are locked");
    expect(html).not.toContain('aria-label="Weekdays mode"');
  });
  it("makes inheritance visible for kid schedules", () => {
    const html = renderToStaticMarkup(createElement(DeliverySchedule, {
      kid: true, household: { grant_weekday_window: "14:30-20:30" }, value: { grant_weekday_window: "", grant_weekend_window: "", grant_day_windows: "" },
      onChange: () => {},
    }));
    expect(html).toContain("Monday · 2:30 PM – 8:30 PM · household");
    expect(html).toContain("Use weekday hours");
    expect(html).toContain("Use weekend hours");
    expect(html).toContain('aria-label="Weekdays mode"');
    expect(html).not.toContain("are locked");
  });
});
