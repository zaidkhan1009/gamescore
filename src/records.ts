// Each player's record across finished matches, typed-in and scorecard alike.
import { other, type Reason, type ShotKind, type Side } from "./engine";
import type { SavedMatch } from "./tournament";

export type Tally3 = { won: number; drawn: number; lost: number };

export type PlayerRecord = {
  id: string;
  all: Tally3;
  singles: Tally3;
  doubles: Tally3;
  games: { won: number; lost: number };
  points: { won: number; lost: number };
  /** Games that reached deuce. */
  deuceGames: { won: number; lost: number };
  /** Newest first: W, D or L. */
  form: ("W" | "D" | "L")[];
  against: Record<string, Tally3>;
  /** The three below come from scorecard matches only. */
  winners: number;
  errors: Partial<Record<Reason, number>>;
  shots: Partial<Record<ShotKind, number>>;
};

const tally = (): Tally3 => ({ won: 0, drawn: 0, lost: 0 });
export const played = (t: Tally3) => t.won + t.drawn + t.lost;
export const winRate = (t: Tally3) => (played(t) ? Math.round((t.won / played(t)) * 100) : 0);

export function playerRecords(matches: SavedMatch[]): PlayerRecord[] {
  const records = new Map<string, PlayerRecord>();
  const record = (id: string) => {
    let r = records.get(id);
    if (!r) {
      r = {
        id,
        all: tally(),
        singles: tally(),
        doubles: tally(),
        games: { won: 0, lost: 0 },
        points: { won: 0, lost: 0 },
        deuceGames: { won: 0, lost: 0 },
        form: [],
        against: {},
        winners: 0,
        errors: {},
        shots: {},
      };
      records.set(id, r);
    }
    return r;
  };

  const finished = matches
    .filter((m) => m.status === "finished")
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  for (const match of finished) {
    const target = match.pointsToWin ?? 11;
    for (const side of ["A", "B"] as Side[]) {
      const opponent = other(side);
      const result = match.winner === side ? "won" : match.winner === opponent ? "lost" : "drawn";
      for (const id of match.sides[side]) {
        const r = record(id);
        r.all[result]++;
        r[match.format][result]++;
        r.form.push(result === "won" ? "W" : result === "lost" ? "L" : "D");
        for (const rival of match.sides[opponent]) (r.against[rival] ??= tally())[result]++;
        r.games.won += match.won[side];
        r.games.lost += match.won[opponent];
        for (const game of match.games) {
          r.points.won += game[side];
          r.points.lost += game[opponent];
          if (Math.min(game.A, game.B) >= target - 1) r.deuceGames[game[side] > game[opponent] ? "won" : "lost"]++;
        }
      }
    }
    for (const game of match.replay?.games ?? []) {
      for (const event of game.events) {
        if (event.type !== "point") continue;
        const actor = record(event.by);
        if (event.reason === "winner") actor.winners++;
        else actor.errors[event.reason] = (actor.errors[event.reason] ?? 0) + 1;
        if (event.shot) {
          const shooter = record(event.shot.by);
          shooter.shots[event.shot.kind] = (shooter.shots[event.shot.kind] ?? 0) + 1;
        }
      }
    }
  }
  return [...records.values()].sort((a, b) => b.all.won - a.all.won || winRate(b.all) - winRate(a.all));
}
