import { describe, expect, it } from "vitest";
import { checkDay, type DayDraft } from "./dayResult";

const now = new Date(2026, 11, 11, 15);
const draft = (extra: Partial<DayDraft> = {}): DayDraft => ({
  mode: "teams",
  day: "2026-12-10",
  teams: { A: { id: "t1", name: "Avengers" }, B: { id: "t2", name: "Doom" } },
  players: { A: ["umar", "firoz"], B: ["khan", "aariz"] },
  games: { A: "6", B: "4" },
  ...extra,
});
const error = (extra: Partial<DayDraft>) => {
  const checked = checkDay(draft(extra), "m", now);
  return "error" in checked ? checked.error : null;
};

describe("a day's result", () => {
  it("keeps the games won, the winner and the day", () => {
    const checked = checkDay(draft(), "m", now);
    expect(checked).toMatchObject({ result: { id: "m", won: { A: 6, B: 4 }, winner: "A" } });
    expect("result" in checked && new Date(checked.result.createdAt).getDate()).toBe(10);
  });
  it("allows a level day", () => {
    expect(checkDay(draft({ games: { A: "5", B: "5" } }), "m", now)).toMatchObject({ result: { winner: null } });
  });
  it("takes players without teams, one or two a side", () => {
    const none = { A: null, B: null };
    expect(error({ mode: "singles", teams: none, players: { A: ["umar"], B: ["khan"] } })).toBeNull();
    expect(error({ mode: "doubles", teams: none })).toBeNull();
    expect(error({ mode: "singles", teams: none, players: { A: ["umar"], B: [""] } })).toBe("Pick both players.");
    expect(error({ mode: "singles", teams: none, players: { A: ["umar"], B: ["umar"] } })).toMatch("only be picked once");
  });
  it("says what is missing or wrong", () => {
    expect(error({ day: "" })).toMatch("date");
    expect(error({ day: "2026-12-12" })).toMatch("future");
    expect(error({ teams: { A: null, B: null } })).toMatch("both teams");
    expect(error({ teams: { A: { id: "t1", name: "A" }, B: { id: "t1", name: "A" } } })).toMatch("different");
    expect(error({ players: { A: ["umar", ""], B: ["khan", "aariz"] } })).toMatch("two players for each side");
    expect(error({ players: { A: ["umar", "firoz"], B: ["umar", "aariz"] } })).toMatch("only be picked once");
    for (const A of ["", "-1", "2.5", "100", "x"]) expect(error({ games: { A, B: "1" } })).toMatch("games won");
    expect(error({ games: { A: "0", B: "0" } })).toMatch("at least one");
  });
});
