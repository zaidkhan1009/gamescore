import { describe, expect, it } from "vitest";
import { matchCard, playerCard, recordsCard, resultHeader, summaryCard, type Card } from "./cards";
import { datesLabel, datesSlug } from "./dates";
import { drawCard, type Theme } from "./draw";
import { playerRecords } from "./records";
import { shareImage } from "./share";
import type { SavedMatch } from "./tournament";

const name = (id: string) => id.toUpperCase();
const colour = (key: string) => key;
const week = { label: "This week", slug: "2026-12-07-to-2026-12-11" };
const match = (over: Partial<SavedMatch> = {}): SavedMatch => ({
  id: "m1",
  createdAt: "2026-12-09T12:00:00Z",
  format: "doubles",
  bestOf: 0,
  sides: { A: ["umar", "firoz"], B: ["khan", "aariz"] },
  teams: { A: "Avengers", B: "Doom" },
  teamIds: { A: "t1", B: "t2" },
  won: { A: 4, B: 7 },
  winner: "B",
  status: "finished",
  tournamentId: null,
  games: [],
  ...over,
});
const card = (m: SavedMatch) => matchCard(m, "Wed, 9 Dec", colour, (s) => s, name);

/** Every piece of text the picture would show, and the picture's height. */
function drawn(c: Card) {
  const text: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) =>
      key in target
        ? target[key]
        : key === "fillText"
          ? (s: string) => text.push(s)
          : key === "measureText"
            ? (s: string) => ({ width: s.length * 6 })
            : () => {},
  }) as unknown as CanvasRenderingContext2D;
  const theme: Theme = { bg: "", surface: "", text: "", muted: "", line: "", resolve: (x) => x };
  const height = drawCard(ctx, c, theme, 0);
  return { text: text.join("\n"), height };
}

describe("result header", () => {
  it("puts the winner first and falls back to games won", () => {
    expect(resultHeader(match({ entry: "manual" }), name)).toMatchObject({ title: "Doom won", details: "7-4 · entered manually" });
  });
  it("shows each game's score where there is one", () => {
    expect(resultHeader(match({ games: [{ A: 9, B: 11 }], entry: "manual" }), name).details).toBe("11-9 · entered manually");
  });
  it("says Tie for a level match", () => {
    expect(resultHeader(match({ won: { A: 5, B: 5 }, winner: null }), name).title).toBe("Tie");
  });
});

describe("shared pictures", () => {
  it("draws a result with both sides, the winner first", () => {
    const { text, height } = drawn(card(match()));
    expect(text).toContain("Wed, 9 Dec\nDoom won\n7-4\nDoom\nKHAN & AARIZ\n7\nWINNER\nAvengers\nUMAR & FIROZ\n4");
    expect(height).toBeGreaterThan(150);
  });
  it("draws the summary for the dates picked", () => {
    const { text } = drawn(summaryCard([match()], week, colour, name));
    expect(text).toContain("This week\nSummary\n11 games in 1 match");
    expect(text).toContain("Games Won\n1 won · 0 tied · 0 lost");
    expect(text.replaceAll("\n", " ")).toContain("Share of Games Won: Doom 64% · Avengers 36%");
  });
  it("draws one player without the others' figures", () => {
    const records = playerRecords([match()]);
    const khan = drawn(playerCard(records.find((r) => r.id === "khan")!, week, name)).text;
    expect(khan).toContain("KHAN\nSingles\n0-0\nDoubles\n1-0\nGames\n7-4");
    expect(khan).toContain("against UMAR");
    expect(khan).not.toContain("AARIZ");
    expect(khan).not.toContain("Errors");
    expect(drawn(recordsCard(records, week, name)).text).toContain("AARIZ\n1\n1\n0\n0\n100%\nW");
  });
  it("names each file by what it shows", () => {
    const records = playerRecords([match()]);
    const khan = records.find((r) => r.id === "khan")!;
    expect(card(match()).file).toBe("table-tennis-result-2026-12-09-doom-vs-avengers.png");
    expect(summaryCard([match()], week, colour, name).file).toBe("table-tennis-summary-2026-12-07-to-2026-12-11.png");
    expect(summaryCard([match()], { ...week, who: "Khan" }, colour, name).file).toBe("table-tennis-summary-khan-2026-12-07-to-2026-12-11.png");
    expect(recordsCard(records, week, name).file).toBe("table-tennis-player-records-2026-12-07-to-2026-12-11.png");
    expect(playerCard(khan, week, name).file).toBe("table-tennis-player-khan-2026-12-07-to-2026-12-11.png");
  });
  it("writes the dates picked for a file name", () => {
    const now = new Date(2026, 11, 11, 12);
    const slug = (mode: "all" | "day" | "range", from = "", to = "") => datesSlug({ mode, from, to }, now);
    expect(datesSlug({ mode: "thisWeek", from: "", to: "" }, now)).toBe("2026-12-07-to-2026-12-11");
    expect([slug("all"), slug("day", "2026-12-09"), slug("range", "2026-12-09", "2026-12-08")]).toEqual(["all-dates", "2026-12-09", "2026-12-08-to-2026-12-09"]);
    expect([slug("range", "2026-12-08"), slug("range", "", "2026-12-09"), slug("day")]).toEqual(["from-2026-12-08", "up-to-2026-12-09", "all-dates"]);
  });
  it("names the dates picked", () => {
    const now = new Date(2026, 11, 11, 12);
    expect(datesLabel({ mode: "thisWeek", from: "", to: "" }, now)).toMatch(/^This week: .*7.* to .*11/);
    expect(datesLabel({ mode: "all", from: "", to: "" }, now)).toBe("All dates");
    expect(datesLabel({ mode: "range", from: "", to: "2026-12-09" }, now)).toMatch(/^Up to /);
  });
});

describe("share menu", () => {
  const file = {} as File;
  const device = (error?: string, can = true) => ({
    canShare: () => can,
    share: async () => {
      if (error) throw Object.assign(new Error(error), { name: error });
    },
  });
  it("opens it with the picture, and stays quiet if it is closed", async () => {
    expect(await shareImage(file, device())).toBe("shared");
    expect(await shareImage(file, device("AbortError"))).toBe("cancelled");
  });
  it("says when the picture cannot be shared this way", async () => {
    expect(await shareImage(file, {})).toBe("unavailable");
    expect(await shareImage(file, device(undefined, false))).toBe("unavailable");
    expect(await shareImage(file, device("NotAllowedError"))).toBe("unavailable");
  });
});
