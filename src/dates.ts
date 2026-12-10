// Filtering matches by the day they were played, in the viewer's own time zone.
import { toDay } from "./manual";

export type DateFilter = { mode: "all" | "day" | "range"; from: string; to: string };

export const ALL_DATES: DateFilter = { mode: "all", from: "", to: "" };

/**
 * `from` and `to` are yyyy-mm-dd and both inclusive. A single day uses `from`.
 * An empty box leaves that side open, and dates picked the wrong way round still work.
 */
export function inDates(iso: string, { mode, from, to }: DateFilter): boolean {
  if (mode === "all") return true;
  const day = toDay(new Date(iso));
  if (mode === "day") return !from || day === from;
  const [start, end] = from && to && from > to ? [to, from] : [from, to];
  return (!start || day >= start) && (!end || day <= end);
}
