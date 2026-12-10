// Standings for a tournament, worked out from its finished matches.
import type { Format, Side } from "./engine";
import type { Match } from "./match";

export type Tournament = { id: string; name: string };

export type SavedMatch = {
  id: string;
  createdAt: string;
  format: Format;
  bestOf: number;
  sides: { A: string[]; B: string[] };
  teams?: { A: string | null; B: string | null };
  won: { A: number; B: number };
  winner: Side | null;
  status: "in_progress" | "finished" | "abandoned";
  tournamentId: string | null;
  /** Scores of completed games. */
  games: { A: number; B: number; id?: string }[];
  /** "manual" results were typed in, so they have no points. */
  entry?: "live" | "manual";
  /** Recorded as it stands, such as an old result with games won only. It cannot be edited. */
  finalScore?: boolean;
  pointsToWin?: number;
  /** The scorecard, for matches scored point by point. */
  replay?: Match | null;
  teamIds?: { A: string | null; B: string | null };
  /** Ids of every stored game row, including dropped ones. */
  gameRows?: { id: string; number: number }[];
};

export type Standing = {
  /** Set when the side played under a team name. */
  team: string | null;
  /** One player or a doubles pair; for a team, everyone who has played for it. */
  players: string[];
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gamesFor: number;
  gamesAgainst: number;
  pointsFor: number;
  pointsAgainst: number;
};

/** A named team is one entry whoever played. Ranked by matches won, then draws, then game difference, then point difference. */
export function standings(matches: SavedMatch[]): Standing[] {
  const table = new Map<string, Standing>();
  for (const match of matches) {
    if (match.status !== "finished") continue;
    for (const side of ["A", "B"] as Side[]) {
      const opponent: Side = side === "A" ? "B" : "A";
      const team = match.teams?.[side] ?? null;
      const key = team ? `team:${team}` : [...match.sides[side]].sort().join("+");
      let row = table.get(key);
      if (!row) {
        row = {
          team,
          players: [...match.sides[side]],
          played: 0,
          won: 0,
          drawn: 0,
          lost: 0,
          gamesFor: 0,
          gamesAgainst: 0,
          pointsFor: 0,
          pointsAgainst: 0,
        };
        table.set(key, row);
      }
      row.players = [...new Set([...row.players, ...match.sides[side]])];
      row.played++;
      if (match.winner === side) row.won++;
      else if (match.winner === opponent) row.lost++;
      else row.drawn++;
      row.gamesFor += match.won[side];
      row.gamesAgainst += match.won[opponent];
      for (const game of match.games) {
        row.pointsFor += game[side];
        row.pointsAgainst += game[opponent];
      }
    }
  }
  return [...table.values()].sort(
    (a, b) =>
      b.won - a.won ||
      b.drawn - a.drawn ||
      b.gamesFor - b.gamesAgainst - (a.gamesFor - a.gamesAgainst) ||
      b.pointsFor - b.pointsAgainst - (a.pointsFor - a.pointsAgainst),
  );
}
