// Rules engine for one game. Everything is derived from the setup plus the list of events.

export type Side = "A" | "B";
export type Format = "singles" | "doubles";

/** "winner" scores for the player's own side; every other reason gives the point away. */
export type Reason = "net" | "out" | "missed" | "serve_fault" | "other" | "winner";

export const ERROR_REASONS: Reason[] = ["net", "out", "missed", "serve_fault", "other"];
export const REASON_LABEL: Record<Reason, string> = {
  net: "Net",
  out: "Out",
  missed: "Missed",
  serve_fault: "Serve fault",
  other: "Other error",
  winner: "Winner",
};

/** The shot that won a rally, recorded before saying what the other side did. */
export type ShotKind = "hit" | "smash" | "net_placement" | "white_line" | "net_drop";
export type Shot = { by: string; kind: ShotKind };

export const SHOT_LABEL: Record<ShotKind, string> = {
  hit: "Hit",
  smash: "Smash",
  net_placement: "Net placement",
  white_line: "White line",
  net_drop: "Net drop",
};
export const SHOT_KINDS = Object.keys(SHOT_LABEL) as ShotKind[];

export type GameEvent =
  | { type: "point"; by: string; reason: Reason; to: Side; at: string; shot?: Shot }
  | { type: "let"; at: string }
  | { type: "expedite"; at: string };

export type GameConfig = {
  format: Format;
  sides: { A: string[]; B: string[] };
  firstServer: string;
  firstReceiver: string;
  /** Last possible game: change ends (and doubles receiving order) at 5 points. */
  decidingSwitch: boolean;
  /** Expedite was introduced in an earlier game of the match, so it applies from 0-0. */
  startsExpedite?: boolean;
  /** Points needed to win a game (official: 11). */
  pointsToWin?: number;
  /** Serves each before service changes (official: 2; the old 21-point game used 5). */
  serveEvery?: number;
};

export type PointRecord = {
  by: string;
  reason: Reason;
  to: Side;
  at: string;
  server: string;
  receiver: string;
  shot?: Shot;
  before: { A: number; B: number };
  after: { A: number; B: number };
};

/** What the score is called: both one short or beyond and level, one ahead there, or game over. */
export type Call = "deuce" | "advantage" | "win" | null;

export function callFor(a: number, b: number, target = 11): Call {
  if (winnerOf(a, b, target)) return "win";
  if (Math.min(a, b) < target - 1) return null;
  return a === b ? "deuce" : "advantage";
}

export type GameState = {
  score: { A: number; B: number };
  server: string;
  receiver: string;
  winner: Side | null;
  gamePoint: Side | null;
  call: Call;
  /** The final score was typed in, so it may not match the points recorded. */
  typed?: boolean;
  expedite: boolean;
  canExpedite: boolean;
  endsSwitched: boolean;
  lets: number;
  points: PointRecord[];
};

export const other = (side: Side): Side => (side === "A" ? "B" : "A");

export function sideOf(config: GameConfig, playerId: string): Side {
  return config.sides.A.includes(playerId) ? "A" : "B";
}

export function pointWinner(config: GameConfig, by: string, reason: Reason): Side {
  const side = sideOf(config, by);
  return reason === "winner" ? side : other(side);
}

/** Number of completed service turns: `every` points each, one each once both are one short of the target. */
function normalTurn(total: number, target: number, every: number): number {
  const deuce = 2 * (target - 1);
  return total < deuce ? Math.floor(total / every) : Math.ceil(deuce / every) + (total - deuce);
}

/** Serving order as a ring: server = ring[turn], receiver = ring[turn + 1]. */
export function initialRing(config: GameConfig): string[] {
  const { firstServer, firstReceiver, format, sides } = config;
  if (format === "singles") return [firstServer, firstReceiver];
  const partner = (id: string) => sides[sideOf(config, id)].find((p) => p !== id)!;
  return [firstServer, firstReceiver, partner(firstServer), partner(firstReceiver)];
}

export function winnerOf(a: number, b: number, target = 11): Side | null {
  if (Math.max(a, b) >= target && Math.abs(a - b) >= 2) return a > b ? "A" : "B";
  return null;
}

function gamePointFor(a: number, b: number, target: number): Side | null {
  if (winnerOf(a, b, target)) return null;
  if (winnerOf(a + 1, b, target)) return "A";
  if (winnerOf(a, b + 1, target)) return "B";
  return null;
}

export function deriveState(config: GameConfig, events: GameEvent[]): GameState {
  const ring = initialRing(config);
  const target = config.pointsToWin ?? 11;
  const every = config.serveEvery ?? 2;
  const score = { A: 0, B: 0 };
  const points: PointRecord[] = [];
  let expediteAt: number | null = config.startsExpedite ? 0 : null;
  let endsSwitched = false;
  let lets = 0;

  const turnAt = (total: number): number => {
    if (expediteAt === null) return normalTurn(total, target, every);
    // The receiver of the preceding rally serves next, then service alternates every point.
    const first = expediteAt === 0 ? 0 : normalTurn(expediteAt - 1, target, every) + 1;
    return first + (total - expediteAt);
  };
  const pair = () => {
    const turn = turnAt(score.A + score.B);
    return { server: ring[turn % ring.length], receiver: ring[(turn + 1) % ring.length] };
  };

  for (const event of events) {
    if (winnerOf(score.A, score.B, target)) break;
    if (event.type === "let") {
      lets++;
    } else if (event.type === "expedite") {
      if (expediteAt === null && score.A + score.B < 2 * (target - 2)) expediteAt = score.A + score.B;
    } else {
      const before = { ...score };
      const { server, receiver } = pair();
      score[event.to]++;
      points.push({ ...event, server, receiver, before, after: { ...score } });

      if (config.decidingSwitch && !endsSwitched && score[event.to] === Math.floor(target / 2)) {
        endsSwitched = true;
        if (config.format === "doubles") {
          // The pair due to receive next swaps which of them receives.
          const i = (turnAt(score.A + score.B) + 1) % 4;
          const j = (i + 2) % 4;
          [ring[i], ring[j]] = [ring[j], ring[i]];
        }
      }
    }
  }

  const winner = winnerOf(score.A, score.B, target);
  return {
    score,
    ...pair(),
    winner,
    gamePoint: gamePointFor(score.A, score.B, target),
    call: callFor(score.A, score.B, target),
    expedite: expediteAt !== null,
    canExpedite: expediteAt === null && !winner && score.A + score.B < 2 * (target - 2),
    endsSwitched,
    lets,
    points,
  };
}
