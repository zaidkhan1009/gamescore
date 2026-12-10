// Match rules: what carries over from one game to the next.
import {
  deriveState,
  initialRing,
  sideOf,
  winnerOf,
  type Format,
  type GameConfig,
  type GameEvent,
  type GameState,
  type Side,
} from "./engine";

/** 0 means unlimited: games continue until the players end the match. */
export const BEST_OF = [1, 3, 5, 7, 0] as const;

export type Game = {
  id: string;
  createdAt: string;
  firstServer: string;
  firstReceiver: string;
  events: GameEvent[];
  /** Set when scoring was finished by typing the result. The events up to then are kept. */
  final?: { A: number; B: number };
};

export type Team = { id: string; name: string };

export type Match = {
  id: string;
  createdAt: string;
  bestOf: number;
  format: Format;
  sides: { A: string[]; B: string[] };
  /** Change ends (and doubles receiving order) at 5 points in the last possible game. */
  decidingSwitch: boolean;
  games: Game[];
  abandoned?: boolean;
  /** An unlimited match that the players have ended. */
  ended?: boolean;
  pointsToWin?: number;
  serveEvery?: number;
  tournamentId?: string | null;
  /** Optional team names, one per side. */
  teams?: { A: Team | null; B: Team | null };
};

export type MatchState = {
  configs: GameConfig[];
  games: GameState[];
  won: { A: number; B: number };
  /** Null while playing, and for an ended unlimited match that is level. */
  winner: Side | null;
  over: boolean;
};

export function matchState(match: Match): MatchState {
  const configs: GameConfig[] = [];
  const games: GameState[] = [];
  const won = { A: 0, B: 0 };
  let expedite = false;

  match.games.forEach((game, i) => {
    const config: GameConfig = {
      format: match.format,
      sides: match.sides,
      firstServer: game.firstServer,
      firstReceiver: game.firstReceiver,
      decidingSwitch: match.decidingSwitch && i + 1 === match.bestOf,
      startsExpedite: expedite,
      pointsToWin: match.pointsToWin,
      serveEvery: match.serveEvery,
    };
    let state = deriveState(config, game.events);
    if (game.final) {
      const winner = winnerOf(game.final.A, game.final.B, match.pointsToWin ?? 11);
      state = { ...state, score: game.final, winner, typed: true, gamePoint: null, call: "win", canExpedite: false };
    }
    configs.push(config);
    games.push(state);
    if (state.winner) won[state.winner]++;
    // Once introduced, expedite stays until the end of the match.
    expedite ||= state.expedite;
  });

  if (match.bestOf === 0) {
    const over = !!match.ended;
    const winner = !over || won.A === won.B ? null : won.A > won.B ? "A" : "B";
    return { configs, games, won, winner, over };
  }
  const needed = Math.ceil(match.bestOf / 2);
  const winner = won.A >= needed ? "A" : won.B >= needed ? "B" : null;
  return { configs, games, won, winner, over: winner !== null };
}

/**
 * Who may serve first in the next game, and who receives from each of them.
 * The side that served first now receives first; the receiver is whoever served to the new server before.
 */
export function nextGameChoices(match: Match): { server: string; receiver: string }[] {
  const { configs } = matchState(match);
  const previous = configs[configs.length - 1];
  const ring = initialRing(previous);
  const servedFirst = sideOf(previous, previous.firstServer);
  return ring
    .filter((id) => sideOf(previous, id) !== servedFirst)
    .map((server) => ({
      server,
      receiver: ring[(ring.indexOf(server) + ring.length - 1) % ring.length],
    }));
}
