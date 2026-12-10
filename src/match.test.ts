import { describe, expect, it } from "vitest";
import type { GameEvent, Side } from "./engine";
import { matchState, nextGameChoices, type Game, type Match } from "./match";
import { combineStats, computeStats, matchInsights } from "./stats";

const at = "2026-01-01T10:00:00.000Z";
const play = (s: string): GameEvent[] =>
  [...s].map((c) => ({ type: "point", to: c as Side, by: c === "A" ? "a" : "x", reason: "winner", at }));
const game = (events: GameEvent[], firstServer = "a", firstReceiver = "x"): Game => ({
  id: "g",
  createdAt: at,
  firstServer,
  firstReceiver,
  events,
});
const winA = play("A".repeat(11));
const winB = play("B".repeat(11));

const singles = (bestOf: number, games: Game[]): Match => ({
  id: "m",
  createdAt: at,
  bestOf,
  format: "singles",
  sides: { A: ["a"], B: ["x"] },
  decidingSwitch: true,
  games,
});
const doubles = (bestOf: number, games: Game[]): Match => ({
  ...singles(bestOf, games),
  format: "doubles",
  sides: { A: ["a", "b"], B: ["x", "y"] },
});

describe("match result", () => {
  it.each([
    [1, 1],
    [3, 2],
    [5, 3],
    [7, 4],
  ])("best of %i needs %i games", (bestOf, needed) => {
    const games = Array.from({ length: needed }, () => game(winA));
    expect(matchState(singles(bestOf, games.slice(1))).winner).toBeNull();
    expect(matchState(singles(bestOf, games)).winner).toBe("A");
  });
});

describe("next game serving", () => {
  it("singles: the first server now receives", () => {
    expect(nextGameChoices(singles(3, [game(winA)]))).toEqual([{ server: "x", receiver: "a" }]);
  });
  it("doubles: receiver is whoever served to the new server", () => {
    // Previous order a→x→b→y→a, so a served to x and b served to y.
    expect(nextGameChoices(doubles(3, [game(winA)]))).toEqual([
      { server: "x", receiver: "a" },
      { server: "y", receiver: "b" },
    ]);
  });
  it("doubles: carries on from the second game's order", () => {
    // Game 2 order x→a→y→b→x.
    expect(nextGameChoices(doubles(5, [game(winA), game(winB, "x", "a")]))).toEqual([
      { server: "a", receiver: "x" },
      { server: "b", receiver: "y" },
    ]);
  });
});

describe("deciding game", () => {
  it("changes ends at 5 only in the last possible game", () => {
    const state = matchState(singles(3, [game(winA), game(winB, "x", "a"), game(play("AAAAA"))]));
    expect(state.games.map((g) => g.endsSwitched)).toEqual([false, false, true]);
  });
});

describe("expedite", () => {
  it("stays on for the rest of the match, changing serve every point", () => {
    const first = game([{ type: "expedite", at }, ...winA]);
    const state = matchState(singles(3, [first, game(play("A"), "x", "a")]));
    expect(state.games[1].expedite).toBe(true);
    expect(state.games[1].server).toBe("a");
  });
});

describe("match stats", () => {
  it("adds up the games and reports a comeback", () => {
    const match = singles(3, [game(winB), game(winA, "x", "a"), game(winA)]);
    const state = matchState(match);
    const totals = combineStats(state.games.map((g, i) => computeStats(state.configs[i], g)));
    expect(totals.sides.A.winners).toBe(22);
    expect(totals.sides.B.winners).toBe(11);
    expect(totals.sides.A.serve.played + totals.sides.A.receive.played).toBe(33);
    expect(totals.sides.A.longestRun).toBe(11);
    const notes = matchInsights(match, totals, ["B", "A", "A"], state.winner, (s) => s, (id) => id);
    expect(notes[0]).toBe("A came back from 1 game down to win the match.");
  });
});

describe("points per game", () => {
  const toTwentyOne = (events: GameEvent[]) =>
    matchState({ ...singles(1, [game(events)]), pointsToWin: 21, serveEvery: 5, decidingSwitch: false }).games[0];
  const level = (n: number) => play("AB".repeat(n));

  it("21-point game: does not end at 11, ends at 21", () => {
    expect(toTwentyOne(play("A".repeat(11))).winner).toBeNull();
    expect(toTwentyOne(play("A".repeat(21))).winner).toBe("A");
  });
  it("serve changes every 5, then every point from 20-20", () => {
    expect(toTwentyOne(play("AAAA")).server).toBe("a");
    expect(toTwentyOne(play("AAAAA")).server).toBe("x");
    expect(toTwentyOne(level(20)).server).toBe("a");
    expect(toTwentyOne([...level(20), ...play("A")]).server).toBe("x");
    expect(toTwentyOne([...level(20), ...play("A")]).gamePoint).toBe("A");
  });
});

describe("unlimited match", () => {
  const unlimited = (games: Game[], ended = false) => ({ ...singles(0, games), ended });

  it("keeps going until ended", () => {
    const state = matchState(unlimited([game(winA), game(winA), game(winA), game(winA)]));
    expect(state.over).toBe(false);
    expect(state.winner).toBeNull();
  });
  it("the side with more games wins when ended", () => {
    expect(matchState(unlimited([game(winA), game(winB), game(winB)], true)).winner).toBe("B");
  });
  it("can end level", () => {
    const state = matchState(unlimited([game(winA), game(winB)], true));
    expect(state.over).toBe(true);
    expect(state.winner).toBeNull();
  });
});

describe("recorded shots", () => {
  it("counts the shot for its player without changing the score rules", () => {
    const events: GameEvent[] = [
      { type: "point", by: "x", reason: "missed", to: "A", at, shot: { by: "a", kind: "smash" } },
      { type: "point", by: "x", reason: "net", to: "A", at, shot: { by: "a", kind: "smash" } },
      { type: "point", by: "a", reason: "out", to: "B", at },
    ];
    const match = singles(1, [game(events)]);
    const state = matchState(match);
    const stats = computeStats(state.configs[0], state.games[0]);
    expect(state.games[0].score).toEqual({ A: 2, B: 1 });
    expect(stats.players.a.shots.smash).toBe(2);
    expect(stats.sides.A.shotPoints).toBe(2);
    expect(stats.sides.B.shotPoints).toBe(0);
    expect(combineStats([stats, stats]).players.a.shots.smash).toBe(4);
  });
});
