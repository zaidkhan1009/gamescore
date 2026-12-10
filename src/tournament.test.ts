import { describe, expect, it } from "vitest";
import { standings, type SavedMatch } from "./tournament";

const match = (a: string[], b: string[], gamesA: number, gamesB: number, over: Partial<SavedMatch> = {}): SavedMatch => ({
  id: "m",
  createdAt: "2026-01-01T10:00:00.000Z",
  format: a.length === 1 ? "singles" : "doubles",
  bestOf: 3,
  sides: { A: a, B: b },
  won: { A: gamesA, B: gamesB },
  winner: gamesA > gamesB ? "A" : gamesB > gamesA ? "B" : null,
  status: "finished",
  tournamentId: "t",
  games: [{ A: 11, B: 5 }],
  ...over,
});

describe("standings", () => {
  it("ranks by wins, then game difference", () => {
    const table = standings([match(["a"], ["b"], 2, 0), match(["c"], ["b"], 2, 1), match(["a"], ["c"], 1, 1)]);
    expect(table.map((r) => r.players[0])).toEqual(["a", "c", "b"]);
    expect(table[0]).toMatchObject({ played: 2, won: 1, drawn: 1, lost: 0, gamesFor: 3, gamesAgainst: 1 });
    expect(table[2]).toMatchObject({ played: 2, lost: 2, pointsFor: 10, pointsAgainst: 22 });
  });
  it("treats a doubles pair as one entry whatever the order", () => {
    const table = standings([match(["a", "b"], ["x", "y"], 2, 0), match(["y", "x"], ["b", "a"], 0, 2)]);
    expect(table).toHaveLength(2);
    expect(table[0].won).toBe(2);
  });
  it("ignores unfinished and abandoned matches", () => {
    expect(
      standings([
        match(["a"], ["b"], 1, 0, { status: "in_progress", winner: null }),
        match(["a"], ["b"], 1, 0, { status: "abandoned", winner: null }),
      ]),
    ).toEqual([]);
  });
});

describe("team standings", () => {
  it("counts a named team as one entry whoever played", () => {
    const teams = { A: "Falcons", B: null };
    const table = standings([match(["a"], ["b"], 2, 0, { teams }), match(["c"], ["b"], 2, 0, { teams })]);
    expect(table[0]).toMatchObject({ team: "Falcons", players: ["a", "c"], played: 2, won: 2 });
    expect(table).toHaveLength(2);
  });
});
