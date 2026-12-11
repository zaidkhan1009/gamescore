// Data layer. The current game is kept in the browser first, then copied to Supabase,
// so a refresh or a dropped connection never loses a point.
import { createClient } from "@supabase/supabase-js";
import { anonymousAccess, memberAccess, type Access } from "./access";
import type { DayResult } from "./dayResult";
import type { GameEvent } from "./engine";
import { checkResult, type ManualResult } from "./manual";
import { matchState, type Match } from "./match";
import { createOutbox, type Row } from "./outbox";
import type { RosterTeam } from "./teams";
import type { SavedMatch, Tournament } from "./tournament";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) throw new Error("Missing Supabase settings: copy .env.example to .env.local");
const supabase = createClient(url, key);

export type Player = { id: string; name: string };

const read = <T>(k: string, fallback: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? (JSON.parse(v) as T) : fallback;
  } catch {
    return fallback;
  }
};
/** False when the browser refused: the game still works until the page closes. */
const write = (k: string, v: unknown): boolean => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false; // Storage full or blocked.
  }
};

/** crypto.randomUUID is missing on plain-http LAN addresses (a phone opening the dev server). */
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const cachedPlayers = () => read<Player[]>("tt.players", []);
export const cachePlayers = (list: Player[]) => write("tt.players", list);

export async function fetchPlayers(): Promise<Player[]> {
  const { data, error } = await supabase.from("players").select("id, name").order("name");
  if (error) throw new Error(error.message);
  write("tt.players", data);
  return data;
}

export async function addPlayer(name: string): Promise<Player> {
  const { data, error } = await supabase.from("players").insert({ name }).select("id, name").single();
  if (error) throw new Error(error.code === "23505" ? `${name} is already in the list` : error.message);
  return data;
}

// Bump DATA_VERSION after clearing the database, so browsers drop their old copy instead of re-uploading it.
const DATA_VERSION = 3;
const MATCH_KEY = `tt.match.${DATA_VERSION}`;
const PENDING_MATCHES = `tt.pendingMatches.${DATA_VERSION}`;
const PENDING_GAMES = `tt.pending.${DATA_VERSION}`;

export const loadMatch = () => read<Match | null>(MATCH_KEY, null);
export const storeMatch = (match: Match | null) => write(MATCH_KEY, match);

const status = (finished: unknown, stopped?: boolean) => (finished ? "finished" : stopped ? "abandoned" : "in_progress");

const players = ({ sides }: Match) => ({
  a1: sides.A[0],
  a2: sides.A[1] ?? null,
  b1: sides.B[0],
  b2: sides.B[1] ?? null,
});

function matchRow(match: Match) {
  const { won, winner, over } = matchState(match);
  return {
    id: match.id,
    format: match.format,
    best_of: match.bestOf,
    ...players(match),
    team_a_id: match.teams?.A?.id ?? null,
    team_b_id: match.teams?.B?.id ?? null,
    deciding_switch: match.decidingSwitch,
    games_a: won.A,
    games_b: won.B,
    winner,
    // An ended unlimited match counts as finished (possibly level) once a game was completed.
    status: status(over && won.A + won.B > 0, match.abandoned || over),
    points_to_win: match.pointsToWin ?? 11,
    serve_every: match.serveEvery ?? 2,
    // Left out when never chosen, so saving a point cannot undo a choice made on the Tournaments screen.
    ...(match.tournamentId !== undefined && { tournament_id: match.tournamentId }),
    created_at: match.createdAt,
    updated_at: new Date().toISOString(),
  };
}

/** Row for game number `index + 1`. `dropped` marks a game that was started and then undone. */
function gameRow(match: Match, index: number, dropped = false) {
  const game = match.games[index];
  const { configs, games } = matchState(match);
  const config = configs[index];
  const state = games[index];
  return {
    id: game.id,
    match_id: match.id,
    game_number: index + 1,
    format: match.format,
    ...players(match),
    first_server: game.firstServer,
    first_receiver: game.firstReceiver,
    deciding_switch: config.decidingSwitch,
    starts_expedite: config.startsExpedite ?? false,
    events: game.events,
    final_entry: !!game.final,
    score_a: state.score.A,
    score_b: state.score.B,
    winner: state.winner,
    status: dropped ? "abandoned" : status(state.winner, match.abandoned || match.ended),
    created_at: game.createdAt,
    updated_at: new Date().toISOString(),
  };
}

/** Matches go first because games point at them. */
const outbox = createOutbox({
  tables: [
    { name: "matches", key: PENDING_MATCHES },
    { name: "games", key: PENDING_GAMES },
  ],
  failedKey: `tt.failed.${DATA_VERSION}`,
  storage: {
    getItem: (k) => localStorage.getItem(k),
    setItem: (k, v) => localStorage.setItem(k, v),
  },
  // The time limit stops a stalled mobile connection from blocking the queue.
  send: async (table, row) => (await supabase.from(table).upsert(row).abortSignal(AbortSignal.timeout(10_000))).error,
});

export const onSync = outbox.onStatus;
export const flush = outbox.flush;
export const retryFailed = outbox.retryFailed;
const enqueue = outbox.enqueue;

/** Saves the match and its latest game (the only one that can change). */
export function queueSave(match: Match): void {
  enqueue("matches", matchRow(match));
  enqueue("games", gameRow(match, match.games.length - 1));
  void flush();
}

/** Call with the match as it was before its last, empty game was removed. */
export function queueDropLastGame(match: Match): void {
  enqueue("games", gameRow(match, match.games.length - 1, true));
  void flush();
}

export const cachedTournaments = () => read<Tournament[]>("tt.tournaments", []);

export async function fetchTournaments(): Promise<Tournament[]> {
  const { data, error } = await supabase.from("tournaments").select("id, name").order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  write("tt.tournaments", data);
  return data;
}

export async function addTournament(name: string): Promise<Tournament> {
  const { data, error } = await supabase.from("tournaments").insert({ name }).select("id, name").single();
  if (error) throw new Error(error.code === "23505" ? `${name} already exists` : error.message);
  return data;
}

/** A joined row arrives as an object, though the untyped client calls it a list. */
const teamName = (joined: unknown) => (joined as { name: string } | null)?.name ?? null;

const PAGE = 500;

/** Every saved match, newest first, with its games. */
export async function fetchMatches(): Promise<SavedMatch[]> {
  const out: SavedMatch[] = [];
  // The server caps rows per request, so read in pages.
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase
      .from("matches")
      .select(
        "*, games(id, game_number, score_a, score_b, winner, events, final_entry, first_server, first_receiver, created_at), team_a:teams!matches_team_a_id_fkey(name), team_b:teams!matches_team_b_id_fkey(name)",
      )
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...data.map(toSaved));
    if (data.length < PAGE) return out;
  }
}

type GameRow = {
  id: string;
  game_number: number;
  score_a: number;
  score_b: number;
  winner: string | null;
  events: GameEvent[];
  final_entry: boolean;
  first_server: string | null;
  first_receiver: string | null;
  created_at: string;
};

// The client is untyped, so the joined row is read loosely here.
function toSaved(m: any): SavedMatch {
  const rows = [...(m.games as GameRow[])].sort((x, y) => x.game_number - y.game_number);
  const sides = { A: [m.a1, m.a2].filter(Boolean), B: [m.b1, m.b2].filter(Boolean) };
  const teams = { A: teamName(m.team_a), B: teamName(m.team_b) };
  const team = (id: string | null, name: string | null) => (id && name ? { id, name } : null);
  return {
    id: m.id,
    createdAt: m.created_at,
    format: m.format,
    bestOf: m.best_of,
    sides,
    teams,
    teamIds: { A: m.team_a_id, B: m.team_b_id },
    won: { A: m.games_a, B: m.games_b },
    winner: m.winner,
    status: m.status,
    tournamentId: m.tournament_id,
    entry: m.entry,
    finalScore: m.final_score,
    pointsToWin: m.points_to_win,
    gameRows: rows.map((g) => ({ id: g.id, number: g.game_number })),
    games: rows.filter((g) => g.winner).map((g) => ({ id: g.id, A: g.score_a, B: g.score_b })),
    replay:
      m.entry === "manual"
        ? null
        : {
            id: m.id,
            createdAt: m.created_at,
            bestOf: m.best_of,
            format: m.format,
            sides,
            teams: { A: team(m.team_a_id, teams.A), B: team(m.team_b_id, teams.B) },
            decidingSwitch: m.deciding_switch,
            pointsToWin: m.points_to_win,
            serveEvery: m.serve_every,
            ended: m.best_of === 0 && m.status === "finished",
            // Games that were started and undone have no events and no typed score.
            games: rows
              .filter((g) => g.events.length || (g.final_entry && g.winner))
              .map((g) => ({
                id: g.id,
                createdAt: g.created_at,
                firstServer: g.first_server!,
                firstReceiver: g.first_receiver!,
                events: g.events,
                ...(g.final_entry && g.winner && { final: { A: g.score_a, B: g.score_b } }),
              })),
          },
  };
}

/** Saves a typed-in result. `removed` are stored games that are no longer part of it. */
export function saveManual(result: ManualResult, removed: { id: string; number: number }[] = []): void {
  const { won, winner } = checkResult(result.games, result.bestOf, result.pointsToWin);
  const now = new Date().toISOString();
  const lineup = {
    a1: result.sides.A[0],
    a2: result.sides.A[1] ?? null,
    b1: result.sides.B[0],
    b2: result.sides.B[1] ?? null,
  };
  enqueue("matches", {
    id: result.id,
    format: result.format,
    best_of: result.bestOf,
    ...lineup,
    team_a_id: result.teams?.A?.id ?? null,
    team_b_id: result.teams?.B?.id ?? null,
    deciding_switch: false,
    games_a: won.A,
    games_b: won.B,
    winner,
    status: "finished",
    entry: "manual",
    points_to_win: result.pointsToWin,
    ...(result.tournamentId !== undefined && { tournament_id: result.tournamentId }),
    created_at: result.createdAt,
    updated_at: now,
  } as Row);

  const gameRows = [
    ...result.games.map((g, i) => ({ id: g.id, number: i + 1, A: g.A, B: g.B, keep: true })),
    ...removed.map((g) => ({ id: g.id, number: g.number, A: 0, B: 0, keep: false })),
  ];
  for (const g of gameRows) {
    enqueue("games", {
      id: g.id,
      match_id: result.id,
      game_number: g.number,
      format: result.format,
      ...lineup,
      events: [],
      final_entry: true,
      score_a: g.A,
      score_b: g.B,
      winner: g.keep ? (g.A > g.B ? "A" : "B") : null,
      status: g.keep ? "finished" : "abandoned",
      created_at: result.createdAt,
      updated_at: now,
    } as Row);
  }
  void flush();
}

/** Saves games won by each side for a day. There are no game rows, and it is not editable. */
export function saveDayResult(result: DayResult): void {
  enqueue("matches", {
    id: result.id,
    format: result.sides.A.length > 1 ? "doubles" : "singles",
    best_of: 0,
    a1: result.sides.A[0],
    a2: result.sides.A[1] ?? null,
    b1: result.sides.B[0],
    b2: result.sides.B[1] ?? null,
    team_a_id: result.teams.A?.id ?? null,
    team_b_id: result.teams.B?.id ?? null,
    deciding_switch: false,
    games_a: result.won.A,
    games_b: result.won.B,
    winner: result.winner,
    status: "finished",
    entry: "manual",
    final_score: true,
    created_at: result.createdAt,
    updated_at: new Date().toISOString(),
  } as Row);
  void flush();
}

/** Takes a match out of history and records. Nothing is deleted from the database. */
export async function voidMatch(matchId: string): Promise<void> {
  const { error } = await supabase.from("matches").update({ status: "abandoned" }).eq("id", matchId);
  if (error) throw new Error(error.message);
}

export async function setMatchTournament(matchId: string, tournamentId: string | null): Promise<void> {
  const { error } = await supabase.from("matches").update({ tournament_id: tournamentId }).eq("id", matchId);
  if (error) throw new Error(error.message);
}

const TEAM_COLUMNS = "id, name, p1, p2, p3, p4";
type TeamRow = { id: string; name: string; p1: string | null; p2: string | null; p3: string | null; p4: string | null };

const toTeam = (r: TeamRow): RosterTeam => ({ id: r.id, name: r.name, players: [r.p1, r.p2, r.p3, r.p4].filter((id): id is string => !!id) });
const roster = (ids: string[]) => ({ p1: ids[0] ?? null, p2: ids[1] ?? null, p3: ids[2] ?? null, p4: ids[3] ?? null });
const nameError = (error: { code?: string; message: string }, name: string) =>
  new Error(error.code === "23505" ? `${name} is already used` : error.message);

export const cachedTeams = () => read<RosterTeam[]>("tt.teams.2", []);
export const cacheTeams = (list: RosterTeam[]) => write("tt.teams.2", list);

export async function fetchTeams(): Promise<RosterTeam[]> {
  const { data, error } = await supabase.from("teams").select(TEAM_COLUMNS).order("name");
  if (error) throw new Error(error.message);
  const teams = data.map(toTeam);
  write("tt.teams.2", teams);
  return teams;
}

export async function addTeam(name: string, players: string[]): Promise<RosterTeam> {
  const { data, error } = await supabase.from("teams").insert({ name, ...roster(players) }).select(TEAM_COLUMNS).single();
  if (error) throw nameError(error, name);
  return toTeam(data);
}

export async function saveTeam(id: string, name: string, players: string[]): Promise<RosterTeam> {
  const { data, error } = await supabase.from("teams").update({ name, ...roster(players) }).eq("id", id).select(TEAM_COLUMNS).single();
  if (error) throw nameError(error, name);
  return toTeam(data);
}

async function rename(table: "players" | "tournaments", id: string, name: string): Promise<{ id: string; name: string }> {
  const { data, error } = await supabase.from(table).update({ name }).eq("id", id).select("id, name").single();
  if (error) throw nameError(error, name);
  return data;
}
export const renamePlayer = (id: string, name: string) => rename("players", id, name);
export const renameTournament = (id: string, name: string) => rename("tournaments", id, name);

export async function checkAccess(): Promise<{ access: Access; signedIn: boolean }> {
  const { data } = await supabase.auth.getSession();
  if (data.session) {
    const members = await supabase.from("members").select("user_id");
    return { access: memberAccess(members.data, members.error), signedIn: true };
  }
  const probe = await supabase.from("players").select("id").limit(1);
  return { access: anonymousAccess(probe.error), signedIn: false };
}

/** Returns a message to show, or null on success. */
export async function signIn(email: string, password: string): Promise<string | null> {
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? error.message : null;
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}
