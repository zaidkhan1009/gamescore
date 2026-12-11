// Who competed in a set of matches, how they did, and the colour each is shown in.
import type { Side } from "./engine";
import type { SavedMatch } from "./tournament";

/** The number of colours in styles.css (--c1 to --c8). Anyone past that is grey (--c0). */
const COLOURS = 8;

/** A named team is one competitor whoever played; otherwise the player or pair is. */
export function competitorKey(match: SavedMatch, side: Side): string {
  const team = match.teams?.[side];
  return team ? `team:${match.teamIds?.[side] ?? team}` : `players:${[...match.sides[side]].sort().join("+")}`;
}

/**
 * Colours are handed out in order of first appearance over every match, so a competitor
 * keeps its colour whatever dates are picked.
 */
export function colourOrder(matches: SavedMatch[]): Map<string, number> {
  const colours = new Map<string, number>();
  const oldestFirst = matches.filter((m) => m.status !== "abandoned").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const match of oldestFirst) {
    for (const side of ["A", "B"] as Side[]) {
      const key = competitorKey(match, side);
      if (!colours.has(key)) colours.set(key, colours.size < COLOURS ? colours.size + 1 : 0);
    }
  }
  return colours;
}

export type SummaryRow = {
  key: string;
  team: string | null;
  players: string[];
  played: number;
  won: number;
  drawn: number;
  gamesWon: number;
};

/** Finished matches only. Most games won first, then most matches. */
export function summarize(matches: SavedMatch[]) {
  const rows = new Map<string, SummaryRow>();
  let played = 0;
  let drawn = 0;
  for (const match of matches) {
    if (match.status !== "finished") continue;
    played++;
    if (!match.winner) drawn++;
    for (const side of ["A", "B"] as Side[]) {
      const key = competitorKey(match, side);
      const row = rows.get(key) ?? { key, team: match.teams?.[side] ?? null, players: [], played: 0, won: 0, drawn: 0, gamesWon: 0 };
      row.players = [...new Set([...row.players, ...match.sides[side]])];
      row.played++;
      if (match.winner === side) row.won++;
      if (!match.winner) row.drawn++;
      row.gamesWon += match.won[side];
      rows.set(key, row);
    }
  }
  const list = [...rows.values()].sort((a, b) => b.gamesWon - a.gamesWon || b.won - a.won);
  return { played, drawn, games: list.reduce((sum, r) => sum + r.gamesWon, 0), rows: list };
}
