import { describe, expect, it } from "vitest";
import { deriveState, pointWinner, type GameConfig, type GameEvent, type Side } from "./engine";
import { computeStats } from "./stats";

const singles: GameConfig = {
  format: "singles",
  sides: { A: ["a"], B: ["x"] },
  firstServer: "a",
  firstReceiver: "x",
  decidingSwitch: false,
};
const doubles: GameConfig = {
  format: "doubles",
  sides: { A: ["a", "b"], B: ["x", "y"] },
  firstServer: "a",
  firstReceiver: "x",
  decidingSwitch: false,
};

const at = "2026-01-01T10:00:00.000Z";
const point = (to: Side): GameEvent => ({ type: "point", to, by: to === "A" ? "a" : "x", reason: "winner", at });
/** "AAB" -> three points. */
const play = (s: string): GameEvent[] => [...s].map((c) => point(c as Side));
const level = (n: number) => play("AB".repeat(n));

/** server+receiver before each of the first `n` points, alternating winners. */
const order = (config: GameConfig, n: number, events = level(20)) =>
  Array.from({ length: n }, (_, i) => {
    const s = deriveState(config, events.slice(0, i));
    return s.server + s.receiver;
  });

describe("game end", () => {
  it("ends at 11-9", () => expect(deriveState(singles, [...level(9), ...play("AA")]).winner).toBe("A"));
  it("does not end at 11-10", () => {
    const s = deriveState(singles, [...level(10), ...play("A")]);
    expect(s.winner).toBeNull();
    expect(s.gamePoint).toBe("A");
  });
  it("ends at 12-10", () => expect(deriveState(singles, [...level(10), ...play("AA")]).winner).toBe("A"));
  it("ignores points after the game is over", () =>
    expect(deriveState(singles, play("A".repeat(14))).score).toEqual({ A: 11, B: 0 }));
});

describe("who scores", () => {
  it("gives errors to the opponent and winners to the player", () => {
    for (const reason of ["net", "out", "missed", "serve_fault", "other"] as const) {
      expect(pointWinner(doubles, "b", reason)).toBe("B");
    }
    expect(pointWinner(doubles, "b", "winner")).toBe("A");
  });
});

describe("serving order", () => {
  it("singles changes every 2 points, then every point from 10-10", () => {
    const o = order(singles, 24);
    expect(o.slice(0, 6)).toEqual(["ax", "ax", "xa", "xa", "ax", "ax"]);
    expect(o.slice(18)).toEqual(["xa", "xa", "ax", "xa", "ax", "xa"]);
  });
  it("doubles rotates A→X, X→B, B→Y, Y→A", () => {
    expect(order(doubles, 10)).toEqual(["ax", "ax", "xb", "xb", "by", "by", "ya", "ya", "ax", "ax"]);
    expect(order(doubles, 24).slice(20)).toEqual(["by", "ya", "ax", "xb"]);
  });
  it("a let changes neither score nor server", () => {
    const before = deriveState(singles, play("A"));
    const after = deriveState(singles, [...play("A"), { type: "let", at }]);
    expect({ ...after, lets: 0 }).toEqual({ ...before, lets: 0 });
    expect(after.lets).toBe(1);
  });
  it("undo returns to the previous server", () => {
    const events = play("AB");
    expect(deriveState(singles, events).server).toBe("x");
    expect(deriveState(singles, events.slice(0, -1)).server).toBe("a");
  });
});

describe("deciding game switch at 5", () => {
  const config = { ...doubles, decidingSwitch: true };
  it("swaps the receiver, keeps the server, and continues the sequence", () => {
    // A leads 5-0 after five points: B-pair's turn to serve was b→y, and the pair receiving is B.
    const events = play("AAAAABBBB");
    const at5 = deriveState(config, events.slice(0, 5));
    expect(at5.endsSwitched).toBe(true);
    expect(at5.server + at5.receiver).toBe("bx");
    const next = deriveState(config, events.slice(0, 6));
    expect(next.server + next.receiver).toBe("xa");
  });
  it("is off when the option is off", () => {
    const s = deriveState(doubles, play("AAAAA"));
    expect(s.endsSwitched).toBe(false);
    expect(s.server + s.receiver).toBe("by");
  });
});

describe("expedite", () => {
  const expedite: GameEvent = { type: "expedite", at };
  it("hands service to the previous receiver, then alternates every point", () => {
    const events = [...play("ABA"), expedite, ...play("BAB")];
    expect(deriveState(singles, events.slice(0, 4)).server).toBe("a");
    expect(deriveState(singles, events.slice(0, 5)).server).toBe("x");
    expect(deriveState(singles, events.slice(0, 6)).server).toBe("a");
  });
  it("cannot start once 18 points are scored", () => {
    const s = deriveState(singles, [...level(9), expedite]);
    expect(s.expedite).toBe(false);
    expect(s.canExpedite).toBe(false);
  });
});

describe("stats", () => {
  it("matches a hand count", () => {
    const events: GameEvent[] = [
      { type: "point", by: "a", reason: "winner", to: "A", at }, // a serves
      { type: "point", by: "x", reason: "net", to: "A", at }, //    a serves
      { type: "point", by: "x", reason: "out", to: "A", at }, //    x serves
      { type: "point", by: "a", reason: "missed", to: "B", at }, // x serves
    ];
    const state = deriveState(singles, events);
    const s = computeStats(singles, state);
    expect(state.score).toEqual({ A: 3, B: 1 });
    expect(s.sides.A.serve).toEqual({ won: 2, played: 2 });
    expect(s.sides.A.receive).toEqual({ won: 1, played: 2 });
    expect(s.sides.A.longestRun).toBe(3);
    expect(s.sides.A.winners).toBe(1);
    expect(s.sides.A.errors).toBe(1);
    expect(s.players.x.byReason).toMatchObject({ net: 1, out: 1 });
    expect(s.momentum).toEqual([0, 1, 2, 3, 2]);
  });
  it("counts game points and saves", () => {
    const state = deriveState(singles, [...level(10), ...play("ABBB")]);
    const s = computeStats(singles, state);
    expect(state.winner).toBe("B");
    expect(s.sides.A.gamePoints).toBe(2); // at 10-9 and at 11-10
    expect(s.sides.B.gamePointsSaved).toBe(2);
    expect(s.sides.B.gamePoints).toBe(1);
    expect(s.afterDeuce).toEqual({ A: 1, B: 3 });
  });
});
