// A day's result typed in as games won by each side, with no scores for the single games.
import { dateToIso, toDay } from "./manual";
import type { Team } from "./match";

/** Pick two teams, or pick the players themselves. */
export type DayMode = "teams" | "doubles" | "singles";

export type DayDraft = {
  mode: DayMode;
  day: string;
  teams: { A: Team | null; B: Team | null };
  players: { A: string[]; B: string[] };
  games: { A: string; B: string };
};

export type DayResult = {
  id: string;
  createdAt: string;
  sides: { A: string[]; B: string[] };
  teams: { A: Team | null; B: Team | null };
  won: { A: number; B: number };
  winner: "A" | "B" | null;
};

/** The finished result, or what is still missing from the form. */
export function checkDay(draft: DayDraft, id: string, now = new Date()): { result: DayResult } | { error: string } {
  const { mode, day, teams, players, games } = draft;
  const size = mode === "singles" ? 1 : 2;
  if (!day) return { error: "Pick the date." };
  if (day > toDay(now)) return { error: "The date cannot be in the future." };
  if (mode === "teams" && (!teams.A || !teams.B)) return { error: "Pick both teams." };
  if (teams.A && teams.A.id === teams.B?.id) return { error: "Pick two different teams." };
  const everyone = [...players.A, ...players.B];
  if (players.A.length !== size || players.B.length !== size || everyone.some((p) => !p)) {
    return { error: size === 1 ? "Pick both players." : "Pick two players for each side." };
  }
  if (new Set(everyone).size !== size * 2) return { error: "A player can only be picked once." };
  if (![games.A, games.B].every((g) => /^\d{1,2}$/.test(g.trim()))) return { error: "Enter the games won by each side (0 to 99)." };
  const won = { A: Number(games.A), B: Number(games.B) };
  if (won.A + won.B === 0) return { error: "Enter at least one game." };
  const winner = won.A === won.B ? null : won.A > won.B ? "A" : "B";
  return { result: { id, createdAt: dateToIso(day, now), sides: players, teams, won, winner } };
}
