// A result typed in directly, without the point-by-point scorecard.
import { winnerOf, type Format, type Side } from "./engine";
import type { Team } from "./match";

export type Score = { A: number; B: number };

export type ManualResult = {
  id: string;
  createdAt: string;
  format: Format;
  bestOf: number;
  sides: { A: string[]; B: string[] };
  teams?: { A: Team | null; B: Team | null };
  pointsToWin: number;
  tournamentId?: string | null;
  games: (Score & { id: string })[];
};

/** Why a game score cannot be a final score, or null if it can. */
export function scoreError({ A, B }: Score, target: number): string | null {
  if (![A, B].every((n) => Number.isInteger(n) && n >= 0)) return "needs both scores";
  const high = Math.max(A, B);
  if (!winnerOf(A, B, target)) return `needs ${target} points and a 2-point lead`;
  if (high > target && high - Math.min(A, B) !== 2) return `past ${target}, a game ends as soon as the lead is 2`;
  return null;
}

/** Games won, the match winner (null when level), and the first problem found. */
export function checkResult(scores: Score[], bestOf: number, target: number) {
  const won = { A: 0, B: 0 };
  const needed = Math.ceil(bestOf / 2);
  let error: string | null = scores.length ? null : "Add at least one game.";
  for (const [i, score] of scores.entries()) {
    if (!error && bestOf > 0 && Math.max(won.A, won.B) >= needed) {
      error = `The match was already decided before game ${i + 1}.`;
    }
    const problem = scoreError(score, target);
    if (problem) error ??= `Game ${i + 1}: ${problem}.`;
    else won[winnerOf(score.A, score.B, target)!]++;
  }
  if (!error && bestOf > 0 && Math.max(won.A, won.B) < needed) {
    error = `Best of ${bestOf} needs one side to win ${needed} game${needed > 1 ? "s" : ""}.`;
  }
  const winner: Side | null = won.A === won.B ? null : won.A > won.B ? "A" : "B";
  return { won, winner, error };
}

/** The chosen calendar day. Today keeps the current time, so matches stay in order. */
export function dateToIso(day: string, now = new Date()): string {
  return day === toDay(now) ? now.toISOString() : new Date(`${day}T12:00:00`).toISOString();
}

/** yyyy-mm-dd in local time, as a date input expects. */
export function toDay(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}
