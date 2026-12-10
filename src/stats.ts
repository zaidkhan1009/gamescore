import {
  ERROR_REASONS,
  other,
  SHOT_KINDS,
  sideOf,
  type GameConfig,
  type GameState,
  type Reason,
  type ShotKind,
  type Side,
} from "./engine";

export type Tally = { won: number; played: number };

export type SideStats = {
  serve: Tally;
  receive: Tally;
  winners: number;
  errors: number;
  shotPoints: number;
  longestRun: number;
  biggestLead: number;
  gamePoints: number;
  gamePointsSaved: number;
};

export type PlayerStats = {
  winners: number;
  errors: number;
  byReason: Record<Reason, number>;
  /** Rallies won with each shot. */
  shots: Record<ShotKind, number>;
  serve: Tally;
};

export type Stats = {
  sides: Record<Side, SideStats>;
  players: Record<string, PlayerStats>;
  /** Score difference (A minus B) after each point, starting at 0. */
  momentum: number[];
  leadChanges: number;
  timesLevel: number;
  afterDeuce: { A: number; B: number } | null;
  bestRun: { side: Side; length: number; from: string; to: string } | null;
  durationMs: number;
};

const emptySide = (): SideStats => ({
  serve: { won: 0, played: 0 },
  receive: { won: 0, played: 0 },
  winners: 0,
  errors: 0,
  shotPoints: 0,
  longestRun: 0,
  biggestLead: 0,
  gamePoints: 0,
  gamePointsSaved: 0,
});

const emptyPlayer = (): PlayerStats => ({
  winners: 0,
  errors: 0,
  byReason: { net: 0, out: 0, missed: 0, serve_fault: 0, other: 0, winner: 0 },
  shots: { hit: 0, smash: 0, net_placement: 0, white_line: 0, net_drop: 0 },
  serve: { won: 0, played: 0 },
});

export function computeStats(config: GameConfig, state: GameState): Stats {
  const sides = { A: emptySide(), B: emptySide() };
  const players: Record<string, PlayerStats> = {};
  for (const id of [...config.sides.A, ...config.sides.B]) players[id] = emptyPlayer();

  const oneShort = (config.pointsToWin ?? 11) - 1;
  const momentum = [0];
  let leadChanges = 0;
  let timesLevel = 0;
  let lastLeader: Side | null = null;
  let afterDeuce: { A: number; B: number } | null = null;
  let bestRun: Stats["bestRun"] = null;
  let run: { side: Side; length: number; from: string } | null = null;

  for (const p of state.points) {
    const serving = sideOf(config, p.server);
    const receiving = other(serving);
    sides[serving].serve.played++;
    sides[receiving].receive.played++;
    sides[p.to][p.to === serving ? "serve" : "receive"].won++;
    players[p.server].serve.played++;
    if (p.to === serving) players[p.server].serve.won++;

    const actor = sideOf(config, p.by);
    players[p.by].byReason[p.reason]++;
    if (p.reason === "winner") {
      players[p.by].winners++;
      sides[actor].winners++;
    } else if (ERROR_REASONS.includes(p.reason)) {
      players[p.by].errors++;
      sides[actor].errors++;
    }

    if (p.shot) {
      players[p.shot.by].shots[p.shot.kind]++;
      sides[p.to].shotPoints++;
    }

    // Was either side on game point when this rally started?
    for (const side of ["A", "B"] as Side[]) {
      const mine = p.before[side];
      const theirs = p.before[other(side)];
      if (mine >= oneShort && mine - theirs >= 1) {
        sides[side].gamePoints++;
        if (p.to !== side) sides[other(side)].gamePointsSaved++;
      }
    }

    if (p.before.A >= oneShort && p.before.B >= oneShort) {
      afterDeuce ??= { A: 0, B: 0 };
      afterDeuce[p.to]++;
    }

    if (!run || run.side !== p.to) run = { side: p.to, length: 0, from: `${p.before.A}-${p.before.B}` };
    run.length++;
    sides[p.to].longestRun = Math.max(sides[p.to].longestRun, run.length);
    if (!bestRun || run.length > bestRun.length) bestRun = { ...run, to: `${p.after.A}-${p.after.B}` };

    const diff = p.after.A - p.after.B;
    momentum.push(diff);
    sides.A.biggestLead = Math.max(sides.A.biggestLead, diff);
    sides.B.biggestLead = Math.max(sides.B.biggestLead, -diff);
    if (diff === 0) timesLevel++;
    else {
      const leader: Side = diff > 0 ? "A" : "B";
      if (lastLeader && leader !== lastLeader) leadChanges++;
      lastLeader = leader;
    }
  }

  const first = state.points[0];
  const last = state.points[state.points.length - 1];
  const durationMs = first && last ? Date.parse(last.at) - Date.parse(first.at) : 0;

  return { sides, players, momentum, leadChanges, timesLevel, afterDeuce, bestRun, durationMs };
}

/** Short sentences from simple rules. `sideName` and `playerName` turn ids into names. */
export function insights(
  config: GameConfig,
  state: GameState,
  stats: Stats,
  sideName: (s: Side) => string,
  playerName: (id: string) => string,
): string[] {
  const out: string[] = [];
  if (state.points.length < 4) return out;
  const both: Side[] = ["A", "B"];

  out.push(...serveNotes(stats.sides, sideName));

  const run = stats.bestRun;
  if (run && run.length >= 3) {
    out.push(`Biggest swing: ${sideName(run.side)} took ${run.length} in a row, from ${run.from} to ${run.to}.`);
  }

  if (state.winner && !state.typed) {
    const deficit = stats.sides[other(state.winner)].biggestLead;
    if (deficit >= 3) out.push(`${sideName(state.winner)} came back from ${deficit} points down to win.`);
  }

  for (const side of both) {
    const saved = stats.sides[side].gamePointsSaved;
    if (saved > 0) out.push(`${sideName(side)} saved ${saved} game point${saved > 1 ? "s" : ""}.`);
  }

  out.push(...errorNotes(config, stats.players, playerName));

  out.push(...shotNotes(config, stats.players, playerName));

  // With shots recorded, an error may have been forced, so this sentence would mislead.
  const errorPoints = stats.sides.A.errors + stats.sides.B.errors;
  if (stats.sides.A.shotPoints + stats.sides.B.shotPoints === 0 && errorPoints / state.points.length >= 0.7) {
    out.push(`${errorPoints} of ${state.points.length} points ended on an error rather than a winner.`);
  }
  return out;
}

function serveNotes(sides: Stats["sides"], sideName: (s: Side) => string): string[] {
  const out: string[] = [];
  for (const side of ["A", "B"] as Side[]) {
    const { serve, receive } = sides[side];
    if (serve.played < 4 || receive.played < 4) continue;
    const gap = serve.won / serve.played - receive.won / receive.played;
    if (Math.abs(gap) >= 0.25) {
      out.push(
        `${sideName(side)}: stronger ${gap > 0 ? "on serve" : "on receive"}, won ${serve.won} of ${serve.played} serving and ${receive.won} of ${receive.played} receiving.`,
      );
    }
  }
  return out;
}

function errorNotes(
  config: Pick<GameConfig, "sides">,
  players: Stats["players"],
  playerName: (id: string) => string,
): string[] {
  const out: string[] = [];
  for (const id of [...config.sides.A, ...config.sides.B]) {
    const p = players[id];
    if (p.errors < 3) continue;
    const top = ERROR_REASONS.reduce((a, b) => (p.byReason[b] > p.byReason[a] ? b : a));
    const count = p.byReason[top];
    if (top !== "other" && count >= 3 && count / p.errors >= 0.5) {
      const label = { net: "into the net", out: "out", missed: "missed returns", serve_fault: "serve faults" }[
        top as "net" | "out" | "missed" | "serve_fault"
      ];
      out.push(`${playerName(id)}: ${count} of ${p.errors} errors were ${label}.`);
    }
  }
  return out;
}

const SHOT_PLURAL: Record<ShotKind, string> = {
  hit: "hits",
  smash: "smashes",
  net_placement: "net placements",
  white_line: "white-line shots",
  net_drop: "net drops",
};

function shotNotes(
  config: Pick<GameConfig, "sides">,
  players: Stats["players"],
  playerName: (id: string) => string,
): string[] {
  const out: string[] = [];
  for (const id of [...config.sides.A, ...config.sides.B]) {
    const { shots } = players[id];
    const total = SHOT_KINDS.reduce((sum, k) => sum + shots[k], 0);
    const top = SHOT_KINDS.reduce((a, b) => (shots[b] > shots[a] ? b : a));
    if (total >= 3 && shots[top] / total >= 0.5) {
      out.push(`${playerName(id)}: ${shots[top]} of ${total} winning shots were ${SHOT_PLURAL[top]}.`);
    }
  }
  return out;
}

export type Totals = Pick<Stats, "sides" | "players">;

/** Adds up the games of a match. Runs and leads keep the best single game. */
export function combineStats(games: Stats[]): Totals {
  const sides = { A: emptySide(), B: emptySide() };
  const players: Record<string, PlayerStats> = {};
  const add = (into: Tally, from: Tally) => {
    into.won += from.won;
    into.played += from.played;
  };
  for (const game of games) {
    for (const side of ["A", "B"] as Side[]) {
      const t = sides[side];
      const g = game.sides[side];
      add(t.serve, g.serve);
      add(t.receive, g.receive);
      t.winners += g.winners;
      t.errors += g.errors;
      t.shotPoints += g.shotPoints;
      t.gamePoints += g.gamePoints;
      t.gamePointsSaved += g.gamePointsSaved;
      t.longestRun = Math.max(t.longestRun, g.longestRun);
      t.biggestLead = Math.max(t.biggestLead, g.biggestLead);
    }
    for (const [id, g] of Object.entries(game.players)) {
      const t = (players[id] ??= emptyPlayer());
      t.winners += g.winners;
      t.errors += g.errors;
      add(t.serve, g.serve);
      for (const r of Object.keys(g.byReason) as Reason[]) t.byReason[r] += g.byReason[r];
      for (const k of SHOT_KINDS) t.shots[k] += g.shots[k];
    }
  }
  return { sides, players };
}

export function matchInsights(
  config: Pick<GameConfig, "sides">,
  totals: Totals,
  gameWinners: Side[],
  matchWinner: Side | null,
  sideName: (s: Side) => string,
  playerName: (id: string) => string,
): string[] {
  const out: string[] = [];
  if (matchWinner) {
    let deficit = 0;
    let diff = 0;
    for (const w of gameWinners) {
      diff += w === matchWinner ? 1 : -1;
      deficit = Math.max(deficit, -diff);
    }
    if (deficit > 0) {
      out.push(`${sideName(matchWinner)} came back from ${deficit} game${deficit > 1 ? "s" : ""} down to win the match.`);
    }
  }
  return [
    ...out,
    ...serveNotes(totals.sides, sideName),
    ...errorNotes(config, totals.players, playerName),
    ...shotNotes(config, totals.players, playerName),
  ];
}
