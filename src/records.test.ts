import { describe, expect, it } from "vitest";
import { callFor } from "./engine";
import { checkResult, scoreError } from "./manual";
import { playerRecords } from "./records";
import type { SavedMatch } from "./tournament";

describe("deuce, advantage and win", () => {
  it.each([
    [9, 9, null],
    [10, 9, null],
    [10, 10, "deuce"],
    [11, 10, "advantage"],
    [11, 11, "deuce"],
    [12, 11, "advantage"],
    [13, 11, "win"],
    [11, 9, "win"],
  ])("%i-%i is %s", (a, b, call) => expect(callFor(a, b)).toBe(call));
  it("follows the points target", () => expect(callFor(20, 20, 21)).toBe("deuce"));
});

describe("manual result", () => {
  it.each([
    [11, 9, true],
    [12, 10, true],
    [15, 13, true],
    [11, 10, false],
    [13, 9, false],
    [10, 8, false],
  ])("accepts %i-%i: %s", (A, B, ok) => expect(scoreError({ A, B }, 11) === null).toBe(ok));

  it("works out the winner of a best of 3", () => {
    const result = checkResult([{ A: 11, B: 7 }, { A: 9, B: 11 }, { A: 12, B: 10 }], 3, 11);
    expect(result).toEqual({ won: { A: 2, B: 1 }, winner: "A", error: null });
  });
  it("rejects an undecided match and games after the decision", () => {
    expect(checkResult([{ A: 11, B: 7 }], 3, 11).error).toContain("win 2 games");
    const extra = [{ A: 11, B: 7 }, { A: 11, B: 7 }, { A: 11, B: 7 }];
    expect(checkResult(extra, 3, 11).error).toContain("already decided");
    expect(checkResult([], 0, 11).error).toContain("at least one");
  });
  it("lets an unlimited match end level", () => {
    const result = checkResult([{ A: 11, B: 7 }, { A: 7, B: 11 }], 0, 11);
    expect(result.error).toBeNull();
    expect(result.winner).toBeNull();
  });
});

describe("player records", () => {
  const match = (over: Partial<SavedMatch>): SavedMatch => ({
    id: "m",
    createdAt: "2026-01-01T10:00:00.000Z",
    format: "singles",
    bestOf: 1,
    sides: { A: ["a"], B: ["b"] },
    won: { A: 1, B: 0 },
    winner: "A",
    status: "finished",
    tournamentId: null,
    games: [{ A: 12, B: 10 }],
    ...over,
  });

  it("adds up results, form, head-to-head and deuce games", () => {
    const records = playerRecords([
      match({}),
      match({ createdAt: "2026-01-02T10:00:00.000Z", winner: "B", won: { A: 0, B: 1 }, games: [{ A: 5, B: 11 }] }),
      match({ status: "abandoned" }),
    ]);
    const a = records.find((r) => r.id === "a")!;
    expect(a.all).toEqual({ won: 1, drawn: 0, lost: 1 });
    expect(a.form).toEqual(["L", "W"]);
    expect(a.against.b).toEqual({ won: 1, drawn: 0, lost: 1 });
    expect(a.points).toEqual({ won: 17, lost: 21 });
    expect(a.deuceGames).toEqual({ won: 1, lost: 0 });
  });
});
