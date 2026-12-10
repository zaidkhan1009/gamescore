import { describe, expect, it } from "vitest";
import { inDates, periodDays } from "./dates";

// Local times, so the day is the same in any time zone.
const at = (day: number, hour = 12) => new Date(2026, 11, day, hour).toISOString();
const days = [7, 8, 9, 10];
const kept = (filter: Parameters<typeof inDates>[1]) => days.filter((d) => inDates(at(d), filter));

describe("date filter", () => {
  it("keeps everything by default", () => {
    expect(kept({ mode: "all", from: "2026-12-09", to: "" })).toEqual(days);
  });
  it("keeps one day, from its first hour to its last", () => {
    const filter = { mode: "day" as const, from: "2026-12-08", to: "" };
    expect(kept(filter)).toEqual([8]);
    expect(inDates(at(8, 0), filter)).toBe(true);
    expect(inDates(at(8, 23), filter)).toBe(true);
  });
  it("includes both ends of a range, in either order", () => {
    expect(kept({ mode: "range", from: "2026-12-08", to: "2026-12-09" })).toEqual([8, 9]);
    expect(kept({ mode: "range", from: "2026-12-09", to: "2026-12-08" })).toEqual([8, 9]);
  });
  it("leaves an empty end open", () => {
    expect(kept({ mode: "range", from: "2026-12-09", to: "" })).toEqual([9, 10]);
    expect(kept({ mode: "range", from: "", to: "2026-12-08" })).toEqual([7, 8]);
    expect(kept({ mode: "day", from: "", to: "" })).toEqual(days);
  });
});

describe("periods", () => {
  const now = new Date(2026, 11, 10, 15); // 10 December 2026
  const span = (period: Parameters<typeof periodDays>[0], when = now) => Object.values(periodDays(period, when)).join(" ");

  it("counts weeks and months back from today", () => {
    expect(span("twoWeeks")).toBe("2026-11-27 2026-12-10");
    expect(span("twoMonths")).toBe("2026-10-11 2026-12-10");
    expect(span("threeMonths")).toBe("2026-09-11 2026-12-10");
    expect(span("sixMonths")).toBe("2026-06-11 2026-12-10");
  });
  it("starts weeks on Monday", () => {
    expect(span("thisWeek")).toBe("2026-12-07 2026-12-10"); // 10 December is a Thursday
    expect(span("lastWeek")).toBe("2026-11-30 2026-12-06");
    expect(span("thisWeek", new Date(2026, 11, 7))).toBe("2026-12-07 2026-12-07"); // Monday
    expect(span("thisWeek", new Date(2026, 11, 13))).toBe("2026-12-07 2026-12-13"); // Sunday
  });
  it("uses calendar months and years", () => {
    expect(span("thisMonth")).toBe("2026-12-01 2026-12-10");
    expect(span("lastMonth")).toBe("2026-11-01 2026-11-30");
    expect(span("thisYear")).toBe("2026-01-01 2026-12-10");
    expect(span("lastYear")).toBe("2025-01-01 2025-12-31");
  });
  it("copes with January and short months", () => {
    expect(span("lastMonth", new Date(2027, 0, 5))).toBe("2026-12-01 2026-12-31");
    expect(span("thisWeek", new Date(2027, 0, 3))).toBe("2026-12-28 2027-01-03");
    // Two months before 30 April is the end of February.
    expect(span("twoMonths", new Date(2027, 3, 30))).toBe("2027-03-01 2027-04-30");
  });
  it("filters matches by the period", () => {
    const filter = { mode: "thisWeek" as const, from: "", to: "" };
    expect([6, 7, 10, 11].filter((d) => inDates(new Date(2026, 11, d, 12).toISOString(), filter, now))).toEqual([7, 10]);
  });
});
