// Filtering matches by the day they were played, in the viewer's own time zone.
import { toDay } from "./manual";

/** Ready-made periods, in the order the dropdown lists them. */
export const PERIODS = {
  thisWeek: "This week",
  lastWeek: "Last week",
  twoWeeks: "Last 2 weeks",
  thisMonth: "This month",
  lastMonth: "Last month",
  twoMonths: "Last 2 months",
  threeMonths: "Last 3 months",
  sixMonths: "Last 6 months",
  thisYear: "This year",
  lastYear: "Last year",
} as const;

export type Period = keyof typeof PERIODS;

export type DateFilter = { mode: "all" | "day" | "range" | Period; from: string; to: string };

export const ALL_DATES: DateFilter = { mode: "all", from: "", to: "" };
/** What History shows when it opens. */
export const DEFAULT_DATES: DateFilter = { mode: "thisWeek", from: "", to: "" };

/**
 * First and last day of a period, both inclusive. "Last N weeks or months" count back
 * from today; "this" and "last" week, month or year are calendar ones. Weeks start on Monday.
 */
export function periodDays(period: Period, now = new Date()): { from: string; to: string } {
  const year = now.getFullYear();
  const month = now.getMonth();
  const date = now.getDate();
  const day = (y: number, m: number, d: number) => toDay(new Date(y, m, d, 12));
  const today = day(year, month, date);
  const daysBack = (n: number) => ({ from: day(year, month, date - n + 1), to: today });
  const monthsBack = (n: number) => {
    // The day after the same date n months ago; short months stop at their last day.
    const lastOfThen = new Date(year, month - n + 1, 0).getDate();
    return { from: day(year, month - n, Math.min(date, lastOfThen) + 1), to: today };
  };

  const sinceMonday = (now.getDay() + 6) % 7;

  switch (period) {
    case "thisWeek":
      return { from: day(year, month, date - sinceMonday), to: today };
    case "lastWeek":
      return { from: day(year, month, date - sinceMonday - 7), to: day(year, month, date - sinceMonday - 1) };
    case "twoWeeks":
      return daysBack(14);
    case "thisMonth":
      return { from: day(year, month, 1), to: today };
    case "lastMonth":
      return { from: day(year, month - 1, 1), to: day(year, month, 0) };
    case "twoMonths":
      return monthsBack(2);
    case "threeMonths":
      return monthsBack(3);
    case "sixMonths":
      return monthsBack(6);
    case "thisYear":
      return { from: day(year, 0, 1), to: today };
    case "lastYear":
      return { from: day(year - 1, 0, 1), to: day(year - 1, 11, 31) };
  }
}

/** First and last day picked, either of which may be empty for an open end. */
function span(filter: DateFilter, now: Date): [string, string] {
  const { mode } = filter;
  if (mode === "all") return ["", ""];
  if (mode === "day") return [filter.from, filter.from];
  const { from, to } = mode === "range" ? filter : periodDays(mode, now);
  return from && to && from > to ? [to, from] : [from, to];
}

/** The dates picked, as used in a file name: 2026-12-07-to-2026-12-11. */
export function datesSlug(filter: DateFilter, now = new Date()): string {
  const [start, end] = span(filter, now);
  if (start && end) return start === end ? start : `${start}-to-${end}`;
  return start ? `from-${start}` : end ? `up-to-${end}` : "all-dates";
}

/** The dates picked, in words, for text that is read away from the dropdown. */
export function datesLabel(filter: DateFilter, now = new Date()): string {
  const { mode } = filter;
  const nice = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  if (mode === "all") return "All dates";
  if (mode === "day") return filter.from ? nice(filter.from) : "All dates";
  const [start, end] = span(filter, now);
  const words = start && end ? `${nice(start)} to ${nice(end)}` : start ? `From ${nice(start)}` : end ? `Up to ${nice(end)}` : "All dates";
  return mode === "range" ? words : `${PERIODS[mode]}: ${words}`;
}

/**
 * `from` and `to` are yyyy-mm-dd and both inclusive. A single day uses `from`.
 * An empty box leaves that side open, and dates picked the wrong way round still work.
 */
export function inDates(iso: string, filter: DateFilter, now = new Date()): boolean {
  const { mode } = filter;
  if (mode === "all") return true;
  const day = toDay(new Date(iso));
  if (mode === "day") return !filter.from || day === filter.from;
  const { from, to } = mode === "range" ? filter : periodDays(mode, now);
  const [start, end] = from && to && from > to ? [to, from] : [from, to];
  return (!start || day >= start) && (!end || day <= end);
}
