import { describe, expect, it } from "vitest";
import { matchState, type Match } from "./match";
import { autoTeam, slotsFor, type RosterTeam } from "./teams";

const pair: RosterTeam = { id: "p", name: "Pair", players: ["a", "b"] };
const four: RosterTeam = { id: "q", name: "Four", players: ["a", "b", "c", "d"] };

describe("picking a team", () => {
  it("prefers the team made of exactly the chosen pair", () => {
    expect(autoTeam([four, pair], ["b", "a"], 2)?.id).toBe("p");
    expect(autoTeam([four, pair], ["c", "d"], 2)?.id).toBe("q");
  });
  it("picks nothing when it is not clear or the side is incomplete", () => {
    expect(autoTeam([four, pair], ["a"], 1)).toBeNull();
    expect(autoTeam([pair], ["a"], 1)).toBeNull();
    expect(autoTeam([pair], ["a", ""].filter(Boolean), 2)).toBeNull();
  });
  it("fills the boxes from a pair and leaves a bigger team to choose", () => {
    expect(slotsFor(pair, ["", ""], 2)).toEqual(["a", "b"]);
    expect(slotsFor(four, ["c", "x"], 2)).toEqual(["c", ""]);
    expect(slotsFor(pair, ["x"], 1)).toEqual([""]);
  });
});

describe("a game finished by typing the score", () => {
  const match: Match = {
    id: "m",
    createdAt: "",
    bestOf: 0,
    format: "singles",
    sides: { A: ["a"], B: ["b"] },
    decidingSwitch: false,
    pointsToWin: 16,
    serveEvery: 5,
    games: [
      {
        id: "g",
        createdAt: "",
        firstServer: "a",
        firstReceiver: "b",
        events: [{ type: "point", by: "b", reason: "net", to: "A", at: "" }],
        final: { A: 9, B: 16 },
      },
    ],
  };
  it("uses the typed score and keeps the recorded points", () => {
    const { games, won } = matchState(match);
    expect(games[0].score).toEqual({ A: 9, B: 16 });
    expect(games[0].winner).toBe("B");
    expect(games[0].points).toHaveLength(1);
    expect(won).toEqual({ A: 0, B: 1 });
  });
});
