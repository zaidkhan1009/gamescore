import { describe, expect, it } from "vitest";
import { colourOrder, competitorKey, summarize } from "./summary";
import type { SavedMatch } from "./tournament";

const match = (day: number, a: number, b: number, extra: Partial<SavedMatch> = {}): SavedMatch => ({
  id: `m${day}`,
  createdAt: `2026-12-${String(day).padStart(2, "0")}T12:00:00Z`,
  format: "doubles",
  bestOf: 0,
  sides: { A: ["umar", "firoz"], B: ["khan", "aariz"] },
  teams: { A: "Avengers", B: "Doom" },
  teamIds: { A: "t1", B: "t2" },
  won: { A: a, B: b },
  winner: a > b ? "A" : b > a ? "B" : null,
  status: "finished",
  tournamentId: null,
  games: [],
  ...extra,
});
// The same two teams, the other way round.
const swapped = (day: number, a: number, b: number) =>
  match(day, a, b, { sides: { A: ["khan", "aariz"], B: ["umar", "firoz"] }, teams: { A: "Doom", B: "Avengers" }, teamIds: { A: "t2", B: "t1" } });

describe("summary", () => {
  it("adds up each team whichever side it was on", () => {
    const { played, games, rows } = summarize([match(8, 7, 4), swapped(9, 6, 3)]);
    expect([played, games]).toEqual([2, 20]);
    expect(rows.map((r) => [r.team, r.won, r.gamesWon])).toEqual([
      ["Avengers", 1, 10],
      ["Doom", 1, 10],
    ]);
  });
  it("ranks by games won, counts draws and leaves out unfinished matches", () => {
    const { played, drawn, rows } = summarize([swapped(7, 4, 3), swapped(8, 5, 1), match(9, 2, 2), match(10, 9, 0, { status: "in_progress" })]);
    expect([played, drawn]).toEqual([3, 1]);
    expect(rows.map((r) => [r.team, r.gamesWon, r.won, r.drawn, r.played - r.won - r.drawn])).toEqual([
      ["Doom", 11, 2, 1, 0],
      ["Avengers", 6, 0, 1, 2],
    ]);
  });
  it("treats a pair without a team as itself in either order", () => {
    const loose = (players: string[]) => match(1, 1, 0, { teams: { A: null, B: null }, sides: { A: players, B: ["x"] } });
    expect(competitorKey(loose(["umar", "firoz"]), "A")).toBe(competitorKey(loose(["firoz", "umar"]), "A"));
  });
  it("gives colours by first appearance, then grey", () => {
    const colours = colourOrder([swapped(9, 1, 0), match(8, 1, 0)]);
    expect([colours.get("team:t1"), colours.get("team:t2")]).toEqual([1, 2]);
    const many = Array.from({ length: 5 }, (_, i) => match(i + 1, 1, 0, { teamIds: { A: `a${i}`, B: `b${i}` } }));
    expect([...colourOrder(many).values()]).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0, 0]);
  });
});
