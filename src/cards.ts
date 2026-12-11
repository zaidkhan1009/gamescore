// What each shared picture says. Drawing it is draw.ts's job.
import { toDay } from "./manual";
import { REASON_LABEL, SHOT_KINDS, SHOT_LABEL, type Reason } from "./engine";
import { played, winRate, type PlayerRecord, type Tally3 } from "./records";
import { summarize } from "./summary";
import type { SavedMatch } from "./tournament";

type Names = (id: string) => string;
type Colour = (competitor: string) => string;

export type Tile = { name: string; detail?: string; big: string; lines: string[]; colour: string; badge?: string };
export type Section = { heading?: string; columns?: string[]; rows: string[][] };
/** The dates picked, in words and for a file name, and the one player the list is narrowed to. */
export type When = { label: string; slug: string; who?: string };
export type Card = {
  /** Name of the picture when it is saved or sent. */
  file: string;
  /** The dates or day the figures belong to, shown above the card. */
  context: string;
  title: string;
  subtitle?: string;
  centred?: boolean;
  tiles?: Tile[];
  /** Share of the whole for each tile, in order. */
  bar?: { value: number; colour: string }[];
  caption?: string;
  sections?: Section[];
};

const pair = (ids: string[], name: Names) => ids.map(name).join(" & ");
const fileName = (...parts: (string | undefined)[]) =>
  `table-tennis-${parts
    .map((p) => p?.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, ""))
    .filter(Boolean)
    .join("-")}.png`;
const record = (t: Tally3) => `${t.won}-${t.lost}${t.drawn ? `, ${t.drawn} drawn` : ""}`;

/** The two header lines of a result card. The winner comes first. */
export function resultHeader(match: SavedMatch, name: Names) {
  const [left, right] = match.winner === "B" ? (["B", "A"] as const) : (["A", "B"] as const);
  const side = (s: "A" | "B") => match.teams?.[s] ?? pair(match.sides[s], name);
  const title = match.status === "in_progress" ? "In progress" : match.winner ? `${side(match.winner)} won` : "Tie";
  // Each game's score where it was recorded, otherwise the games won by each side.
  const scores = match.games.length
    ? match.games.map((g) => `${g[left]}-${g[right]}`).join(", ")
    : match.status === "finished"
      ? `${match.won[left]}-${match.won[right]}`
      : "";
  const target = match.pointsToWin ?? 11;
  const joined = [
    scores,
    match.games.some((g) => Math.min(g.A, g.B) >= target - 1) ? "went to deuce" : "",
    match.entry === "manual" ? "entered manually" : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return { left, right, title, details: joined && joined[0].toUpperCase() + joined.slice(1) };
}

export function matchCard(match: SavedMatch, day: string, colour: Colour, key: (s: "A" | "B") => string, name: Names): Card {
  const { left, right, title, details } = resultHeader(match, name);
  const side = (s: "A" | "B") => match.teams?.[s] ?? pair(match.sides[s], name);
  return {
    file: fileName("result", toDay(new Date(match.createdAt)), side(left), "vs", side(right)),
    context: day,
    title,
    subtitle: details,
    centred: true,
    tiles: [left, right].map((s) => ({
      name: match.teams?.[s] ?? pair(match.sides[s], name),
      detail: match.teams?.[s] ? pair(match.sides[s], name) : undefined,
      big: String(match.won[s]),
      lines: [],
      colour: colour(key(s)),
      badge: match.winner === s ? "WINNER" : undefined,
    })),
  };
}

export function summaryCard(matches: SavedMatch[], when: When, colour: Colour, name: Names): Card {
  const { played: count, drawn, games, rows } = summarize(matches);
  const label = (r: (typeof rows)[number]) => r.team ?? pair(r.players, name);
  return {
    file: fileName("summary", when.who, when.slug),
    context: when.who ? `${when.label} · matches with ${when.who}` : when.label,
    title: "Summary",
    subtitle: `${games} ${games === 1 ? "game" : "games"} in ${count} ${count === 1 ? "match" : "matches"}${drawn ? ` · ${drawn} tied` : ""}`,
    tiles: rows.map((r) => ({
      name: label(r),
      detail: r.team ? pair(r.players, name) : undefined,
      big: String(r.gamesWon),
      lines: [r.gamesWon === 1 ? "Game Won" : "Games Won", `${r.won} won · ${r.drawn} tied · ${r.played - r.won - r.drawn} lost`],
      colour: colour(r.key),
    })),
    bar: games ? rows.map((r) => ({ value: r.gamesWon, colour: colour(r.key) })) : undefined,
    caption: games ? `Share of Games Won: ${rows.map((r) => `${label(r)} ${Math.round((r.gamesWon / games) * 100)}%`).join(" · ")}` : undefined,
  };
}

export function recordsCard(records: PlayerRecord[], when: When, name: Names): Card {
  return {
    file: fileName("player-records", when.slug),
    context: when.label,
    title: "Player records",
    centred: true,
    sections: [
      {
        columns: ["", "P", "W", "D", "L", "Win %", "Recent"],
        rows: records.map((r) => [
          name(r.id),
          String(played(r.all)),
          String(r.all.won),
          String(r.all.drawn),
          String(r.all.lost),
          `${winRate(r.all)}%`,
          r.form.slice(0, 5).join(""),
        ]),
      },
    ],
  };
}

export function playerCard(r: PlayerRecord, when: When, name: Names): Card {
  const counted = (heading: string, items: [string, number][]): Section => ({ heading, rows: items.filter(([, n]) => n > 0).map(([l, n]) => [l, String(n)]) });
  const sections: Section[] = [
    {
      rows: [
        ["Singles", record(r.singles)],
        ["Doubles", record(r.doubles)],
        ["Games", `${r.games.won}-${r.games.lost}`],
        ["Points", `${r.points.won}-${r.points.lost}`],
        ["Deuce games", `${r.deuceGames.won}-${r.deuceGames.lost}`],
      ],
    },
    { heading: "Head to head", rows: Object.entries(r.against).map(([id, t]) => [`against ${name(id)}`, record(t)]) },
    counted("Winning shots", SHOT_KINDS.map((k) => [SHOT_LABEL[k], r.shots[k] ?? 0])),
    counted("Errors", [["★ Winners", r.winners], ...(Object.keys(r.errors) as Reason[]).map((k): [string, number] => [REASON_LABEL[k], r.errors[k] ?? 0])]),
  ];
  return { file: fileName("player", name(r.id), when.slug), context: when.label, title: name(r.id), centred: true, sections: sections.filter((s) => s.rows.length) };
}
