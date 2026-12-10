import { describe, expect, it } from "vitest";
import { inDates } from "./dates";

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
