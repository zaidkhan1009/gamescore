import { useState } from "react";
import { callFor, REASON_LABEL, SHOT_KINDS, SHOT_LABEL, type GameState, type Side } from "./engine";
import type { Match, MatchState } from "./match";
import { combineStats, computeStats, insights, matchInsights, type Stats, type Tally, type Totals } from "./stats";

type Names = {
  sideName: (s: Side) => string;
  playerName: (id: string) => string;
};

const ratio = ({ won, played }: Tally) => (played ? `${won} of ${played} (${Math.round((won / played) * 100)}%)` : "–");

/** Lead after each point: bars above the line favour side A, below favour side B. */
function Momentum({ values, state, sideName }: { values: number[]; state: GameState; sideName: (s: Side) => string }) {
  const [active, setActive] = useState<number | null>(null);
  const points = values.slice(1);
  const W = 320;
  const H = 140;
  const mid = H / 2;
  const max = Math.max(3, ...points.map(Math.abs));
  const slot = W / Math.max(points.length, 20);
  const p = active === null ? null : state.points[active];

  return (
    <figure className="chart">
      <figcaption>Lead after each point</figcaption>
      <div className="legend">
        <span><i className="a" />▲ {sideName("A")} ahead</span>
        <span><i className="b" />▼ {sideName("B")} ahead</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Lead after each point" onPointerLeave={() => setActive(null)}>
        <line x1="0" x2={W} y1={mid} y2={mid} className="axis" />
        {points.map((v, i) => {
          const h = (Math.abs(v) / max) * (mid - 4);
          return (
            <g key={i} onPointerEnter={() => setActive(i)} onClick={() => setActive(i)}>
              <rect x={i * slot} y="0" width={slot} height={H} fill="transparent" />
              {v !== 0 && (
                <rect x={i * slot + 1} y={v > 0 ? mid - h : mid} width={slot - 2} height={h} rx="2" className={v > 0 ? "bar-a" : "bar-b"} />
              )}
              {v === 0 && <circle cx={i * slot + slot / 2} cy={mid} r="2" className="level" />}
            </g>
          );
        })}
      </svg>
      <p className="muted">
        {p ? `Point ${active! + 1}: ${p.after.A}-${p.after.B}` : `Scale ±${max} points. Tap a bar for the score.`}
      </p>
    </figure>
  );
}

function Insights({ notes }: { notes: string[] }) {
  if (!notes.length) return null;
  return (
    <section className="card">
      <h2>Insights</h2>
      <ul>
        {notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </section>
  );
}

type Row = [string, string | number, string | number];

function SideTable({ rows, sideName }: { rows: Row[]; sideName: (s: Side) => string }) {
  return (
    <table>
      <thead>
        <tr>
          <th />
          <th><i className="a" />{sideName("A")}</th>
          <th><i className="b" />{sideName("B")}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, a, b]) => (
          <tr key={label}>
            <th scope="row">{label}</th>
            <td>{a}</td>
            <td>{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function sideRows({ A, B }: Stats["sides"], points: { A: number; B: number }): Row[] {
  return [
    ["Points", points.A, points.B],
    ["Won on serve", ratio(A.serve), ratio(B.serve)],
    ["Won on receive", ratio(A.receive), ratio(B.receive)],
    // The Winner button is gone; older matches can still hold such points.
    ...(A.winners || B.winners ? [["Winners", A.winners, B.winners] as Row] : []),
    ["Won with a recorded shot", A.shotPoints, B.shotPoints],
    ["Errors", A.errors, B.errors],
    ["Longest run", A.longestRun, B.longestRun],
    ["Biggest lead", A.biggestLead, B.biggestLead],
    ["Game points had", A.gamePoints, B.gamePoints],
    ["Game points saved", A.gamePointsSaved, B.gamePointsSaved],
  ];
}

function PlayerTable({ players, ids, playerName }: { players: Totals["players"]; ids: string[]; playerName: (id: string) => string }) {
  const reasons = (["winner", "net", "out", "missed", "serve_fault", "other"] as const).filter(
    (r) => r !== "winner" || ids.some((id) => players[id].byReason.winner),
  );
  return (
    <section className="card">
      <h2>By player</h2>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th />
              {ids.map((id) => (
                <th key={id}>{playerName(id)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {reasons.map((r) => (
              <tr key={r}>
                <th scope="row">{REASON_LABEL[r]}</th>
                {ids.map((id) => (
                  <td key={id}>{players[id].byReason[r]}</td>
                ))}
              </tr>
            ))}
            {SHOT_KINDS.map((k) => (
              <tr key={k}>
                <th scope="row">Won by {SHOT_LABEL[k].toLowerCase()}</th>
                {ids.map((id) => (
                  <td key={id}>{players[id].shots[k]}</td>
                ))}
              </tr>
            ))}
            <tr>
              <th scope="row">Won while serving</th>
              {ids.map((id) => (
                <td key={id}>{ratio(players[id].serve)}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

function GameView({ match, ms, index, sideName, playerName }: Names & { match: Match; ms: MatchState; index: number }) {
  const config = ms.configs[index];
  const state = ms.games[index];
  if (!state.points.length) return <p className="muted">No points in this game yet.</p>;
  const stats = computeStats(config, state);
  const calls = state.points.map((p) => callFor(p.after.A, p.after.B, config.pointsToWin));
  const callText = (i: number) => {
    const { after, to } = state.points[i];
    if (calls[i] === "deuce") return " · Deuce";
    if (calls[i] === "advantage") return ` · Advantage ${sideName(after.A > after.B ? "A" : "B")}`;
    return calls[i] === "win" ? ` · Game ${sideName(to)}` : "";
  };
  const minutes = Math.floor(stats.durationMs / 60000);
  const seconds = Math.round((stats.durationMs % 60000) / 1000);

  return (
    <>
      <Insights notes={insights(config, state, stats, sideName, playerName)} />
      <section className="card">
        <h2>{match.bestOf > 1 ? `Game ${index + 1} stats` : "Game stats"}</h2>
        <Momentum values={stats.momentum} state={state} sideName={sideName} />
        {state.typed && (
          <p className="muted">Final score typed in. The stats cover the {state.points.length} point{state.points.length === 1 ? "" : "s"} recorded before that.</p>
        )}
        <SideTable rows={sideRows(stats.sides, state.score)} sideName={sideName} />
        <p className="muted">
          Deuces: {calls.filter((c) => c === "deuce").length} · Lead changes: {stats.leadChanges} · Times level: {stats.timesLevel} · Lets: {state.lets} · Time: {minutes}m {seconds}s
          {stats.afterDeuce &&
            ` · After ${(config.pointsToWin ?? 11) - 1}-all: ${stats.afterDeuce.A}-${stats.afterDeuce.B}`}
        </p>
      </section>
      <PlayerTable players={stats.players} ids={[...config.sides.A, ...config.sides.B]} playerName={playerName} />
      <details className="card">
        <summary>Point by point</summary>
        <ol>
          {state.points.map((p, i) => (
            <li key={i}>
              {p.after.A}-{p.after.B} · {p.shot && `${SHOT_LABEL[p.shot.kind]} by ${playerName(p.shot.by)} · `}
              {playerName(p.by)}: {REASON_LABEL[p.reason]} (served by {playerName(p.server)}){callText(i)}
            </li>
          ))}
        </ol>
      </details>
    </>
  );
}

function MatchView({ match, ms, sideName, playerName }: Names & { match: Match; ms: MatchState }) {
  const totals = combineStats(ms.games.map((g, i) => computeStats(ms.configs[i], g)));
  const points = ms.games.reduce((sum, g) => ({ A: sum.A + g.score.A, B: sum.B + g.score.B }), { A: 0, B: 0 });
  const gameWinners = ms.games.flatMap((g) => (g.winner ? [g.winner] : []));

  return (
    <>
      <Insights notes={matchInsights(match, totals, gameWinners, ms.winner, sideName, playerName)} />
      <section className="card">
        <h2>Match stats</h2>
        <SideTable
          rows={[
            ["Games", ms.won.A, ms.won.B],
            ...ms.games.map((g, i): Row => [`Game\u00a0${i + 1}`, g.score.A, g.score.B]),
          ]}
          sideName={sideName}
        />
        <h3 className="gap">All games</h3>
        <SideTable rows={sideRows(totals.sides, points)} sideName={sideName} />
      </section>
      <PlayerTable players={totals.players} ids={[...match.sides.A, ...match.sides.B]} playerName={playerName} />
    </>
  );
}

export default function StatsPanel({ match, state: ms, sideName, playerName }: Names & { match: Match; state: MatchState }) {
  const [picked, setPicked] = useState<number | "match" | null>(null);
  const current = match.games.length - 1;
  if (!ms.games.some((g) => g.points.length)) return null;

  // Follow the current game unless the user picked another tab.
  const auto = ms.over && current > 0 ? "match" : current;
  const view = picked === null || (typeof picked === "number" && picked > current) ? auto : picked;
  const tab = (value: number | "match", label: string) => (
    <button key={value} className={view === value ? "selected" : ""} aria-pressed={view === value} onClick={() => setPicked(value)}>
      {label}
    </button>
  );
  const names = { sideName, playerName };

  return (
    <>
      {current > 0 && (
        <div className="row tabs">
          {ms.games.map((_, i) => tab(i, `Game ${i + 1}`))}
          {tab("match", "Match")}
        </div>
      )}
      {view === "match" ? (
        <MatchView match={match} ms={ms} {...names} />
      ) : (
        <GameView key={view} match={match} ms={ms} index={view} {...names} />
      )}
    </>
  );
}
