import { useRef, useState } from "react";
import {
  other,
  pointWinner,
  REASON_LABEL,
  SHOT_KINDS,
  SHOT_LABEL,
  sideOf,
  type GameEvent,
  type Reason,
  type ShotKind,
  type Side,
} from "./engine";
import { scoreError } from "./manual";
import { matchState, nextGameChoices, type Match } from "./match";
import StatsPanel from "./StatsPanel";
import { newId } from "./store";
import type { Tournament } from "./tournament";

type Props = {
  match: Match;
  /** Saved teams, so a rename shows on the scoreboard. */
  teams: { id: string; name: string }[];
  playerName: (id: string) => string;
  tournaments: Tournament[];
  onChange: (match: Match) => void;
  onNewMatch: () => void;
  onAbandon: () => void;
};

export default function Live({ match, teams, playerName, tournaments, onChange, onNewMatch, onAbandon }: Props) {
  const ms = matchState(match);
  const index = match.games.length - 1;
  const { events } = match.games[index];
  const config = ms.configs[index];
  const state = ms.games[index];
  const multi = match.bestOf !== 1;
  const unlimited = match.bestOf === 0;
  const target = match.pointsToWin ?? 11;

  const [swapped, setSwapped] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [nextServer, setNextServer] = useState({ game: -1, id: "" });
  // A chosen shot belongs to one rally: it lapses as soon as anything else is recorded or undone.
  const rally = `${index}:${events.length}`;
  const [picked, setPicked] = useState<{ rally: string; by: string; kind: ShotKind } | null>(null);
  const shot = picked?.rally === rally ? picked : null;
  const [shotsOpen, setShotsOpen] = useState(true);
  const lastTap = useRef(0);

  // Ends alternate every game, and once more at 5 points in a deciding game.
  const flipped = (index % 2 === 1) !== swapped;
  const order: Side[] = flipped !== state.endsSwitched ? ["B", "A"] : ["A", "B"];
  const pairName = (s: Side) => config.sides[s].map(playerName).join(" & ");
  const sideName = (s: Side) => {
    const team = match.teams?.[s];
    return team ? (teams.find((t) => t.id === team.id)?.name ?? team.name) : pairName(s);
  };
  const now = () => new Date().toISOString();

  /** Ignore an accidental double tap. */
  function tooSoon() {
    if (Date.now() - lastTap.current < 350) return true;
    lastTap.current = Date.now();
    setConfirmEnd(false);
    return false;
  }
  const setEvents = (next: GameEvent[]) =>
    onChange({ ...match, games: match.games.map((g, i) => (i === index ? { ...g, events: next } : g)) });
  function add(event: GameEvent) {
    if (!tooSoon()) setEvents([...events, event]);
  }
  const point = (by: string, reason: Reason) => {
    const to = pointWinner(config, by, reason);
    add({ type: "point", by, reason, to, at: now(), ...(shot && { shot: { by: shot.by, kind: shot.kind } }) });
  };
  // Once a shot is chosen, only the other side can have ended the rally.
  const ending: Side[] = shot ? [other(sideOf(config, shot.by))] : order;

  const { final } = match.games[index];
  const setFinal = (score: { A: number; B: number } | undefined) =>
    onChange({ ...match, games: match.games.map((g, i) => (i === index ? { ...g, final: score } : g)) });
  // The score being typed belongs to one game.
  const [typing, setTyping] = useState({ game: -1, A: "", B: "" });
  const typingOpen = typing.game === index && !state.winner && !ms.over;
  const typedScore = { A: typing.A === "" ? NaN : Number(typing.A), B: typing.B === "" ? NaN : Number(typing.B) };
  const typedError = typingOpen ? scoreError(typedScore, target) : null;

  const canUndo = events.length > 0 || index > 0 || !!final;
  function undo() {
    if (match.ended) onChange({ ...match, ended: false });
    else if (final) setFinal(undefined);
    else if (events.length) setEvents(events.slice(0, -1));
    else if (index > 0) onChange({ ...match, games: match.games.slice(0, -1) });
  }

  const choices = state.winner && !ms.over ? nextGameChoices(match) : [];
  const chosen =
    choices.length === 1
      ? choices[0]
      : choices.find((c) => nextServer.game === index && c.server === nextServer.id);
  function startNextGame() {
    if (!chosen || tooSoon()) return;
    onChange({
      ...match,
      games: [...match.games, { id: newId(), createdAt: now(), firstServer: chosen.server, firstReceiver: chosen.receiver, events: [] }],
    });
  }

  /** Finish an unlimited match. A game that was started but has no points is dropped. */
  function endMatch() {
    if (ms.won.A + ms.won.B === 0) return onAbandon();
    const games = !events.length && !final && index > 0 ? match.games.slice(0, -1) : match.games;
    onChange({ ...match, games, ended: true });
    setConfirmEnd(false);
  }

  const needed = Math.ceil(match.bestOf / 2);
  const matchPoint = match.bestOf > 1 && state.gamePoint !== null && ms.won[state.gamePoint] === needed - 1;
  const finished = ms.games.filter((g) => g.winner);

  const last = events[events.length - 1];
  const lastText = !last
    ? "Tap what happened under the player who ended the rally."
    : last.type === "let"
      ? "Let: replay the point."
      : last.type === "expedite"
        ? "Expedite system on: serve changes every point."
        : `${last.shot ? `${SHOT_LABEL[last.shot.kind]} by ${playerName(last.shot.by)} · ` : ""}${playerName(last.by)}: ${REASON_LABEL[last.reason]} → point to ${sideName(last.to)}`;

  return (
    <>
      <section className="card scoreboard" aria-live="polite">
        {multi && (
          <p className="match-line">
            {unlimited ? "Unlimited" : `Best of ${match.bestOf}`} · Game {index + 1}
            {target !== 11 && ` · to ${target}`}
            {finished.length > 0 &&
              ` · ${finished.length > 4 ? "…" : ""}${finished.slice(-4).map((g) => `${g.score[order[0]]}-${g.score[order[1]]}`).join(", ")}`}
            {state.expedite && " · Expedite"}
          </p>
        )}
        <div className="columns">
          {order.map((side) => (
            <div key={side} className={`score ${side.toLowerCase()}`}>
              <div className="name">{sideName(side)}</div>
              {/* Both sides get the line, so the two scores stay level. */}
              {(match.teams?.A || match.teams?.B) && (
                <div className="games">{match.teams?.[side] ? pairName(side) : "\u00a0"}</div>
              )}
              <div className="points">{state.score[side]}</div>
              {multi && <div className="games">Games: {ms.won[side]}</div>}
            </div>
          ))}
        </div>

        {!state.winner && !ms.over && (
          <>
            <p className="serving">
              <strong>{playerName(state.server)}</strong> serves to <strong>{playerName(state.receiver)}</strong>
            </p>
            {state.call === "deuce" && <p className="banner">Deuce</p>}
            {state.gamePoint && (
              <p className="banner">
                {state.call === "advantage"
                  ? `Advantage ${sideName(state.gamePoint)}${matchPoint ? " · match point" : ""}`
                  : `${matchPoint ? "Match point" : "Game point"}: ${sideName(state.gamePoint)}`}
              </p>
            )}
            {state.endsSwitched && Math.max(state.score.A, state.score.B) === Math.floor(target / 2) && <p className="banner">Change ends</p>}
          </>
        )}

        {ms.over && !ms.winner && <p className="banner">Match ended level, {ms.won.A}-{ms.won.B}</p>}
        {ms.winner && (
          <p className="banner">
            🏆 {sideName(ms.winner)} won {multi ? "the match " : ""}
            {multi
              ? `${ms.won[ms.winner]}-${ms.won[other(ms.winner)]}`
              : `${state.score[ms.winner]}-${state.score[other(ms.winner)]}`}
          </p>
        )}

        {state.winner && !ms.over && (
          <div className="next">
            <p className="banner">
              {sideName(state.winner)} won game {index + 1}. Change ends.
            </p>
            {choices.length > 1 && (
              <label className="field">
                <span>Who serves first in game {index + 2}?</span>
                <select value={chosen?.server ?? ""} onChange={(e) => setNextServer({ game: index, id: e.target.value })}>
                  <option value="">Choose server</option>
                  {choices.map((c) => (
                    <option key={c.server} value={c.server}>
                      {playerName(c.server)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {chosen && (
              <p>
                {playerName(chosen.server)} will serve to {playerName(chosen.receiver)}
              </p>
            )}
            <button className="primary" disabled={!chosen} onClick={startNextGame}>
              Start game {index + 2}
            </button>
            {unlimited && (
              <button className="end" onClick={endMatch}>
                End match
              </button>
            )}
          </div>
        )}
      </section>

      {!state.winner && !ms.over && (
        <>
          <details className="card shots" open={shotsOpen} onToggle={(e) => setShotsOpen(e.currentTarget.open)}>
            <summary>1. Shot played (optional)</summary>
            {shot ? (
              <div className="chosen">
                <span>
                  <strong>{playerName(shot.by)}</strong>: {SHOT_LABEL[shot.kind]}
                </span>
                <button onClick={() => setPicked(null)}>Cancel</button>
              </div>
            ) : (
              order.flatMap((side) =>
                config.sides[side].map((id) => (
                  <div key={id} className={`shooter ${side.toLowerCase()}`} role="group" aria-label={`Shot by ${playerName(id)}`}>
                    <span>{playerName(id)}</span>
                    <div className="chips">
                      {SHOT_KINDS.map((kind) => (
                        <button key={kind} onClick={() => setPicked({ rally, by: id, kind })}>
                          {SHOT_LABEL[kind]}
                        </button>
                      ))}
                    </div>
                  </div>
                )),
              )
            )}
          </details>

          <h2 className="step">
            2. How the point ended{shot && `: what did ${sideName(ending[0])} do?`}
          </h2>
        <div className={ending.length > 1 ? "columns" : ""}>
          {ending.map((side) => (
            <div key={side} className="stack">
              {config.sides[side].map((id) => (
                <div key={id} className={`card player ${side.toLowerCase()}`} role="group" aria-label={playerName(id)}>
                  <h3>
                    <span>{playerName(id)}</span>
                    {id === state.server && <span className="tag">Serving</span>}
                    {id === state.receiver && <span className="tag">Receiving</span>}
                  </h3>
                  <div className="reasons">
                    {(["net", "out", "missed", "other"] as Reason[]).map((r) => (
                      <button key={r} onClick={() => point(id, r)}>
                        {r === "other" ? "Other" : REASON_LABEL[r]}
                      </button>
                    ))}
                    {!shot && (
                      <>
                        <button disabled={id !== state.server} onClick={() => point(id, "serve_fault")}>
                          Fault
                        </button>
                        <button className="win" onClick={() => point(id, "winner")}>
                          ★ Winner
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
        </>
      )}

      <p className="last">{final ? `Game ${index + 1} score was typed in. Undo goes back to the scorecard.` : lastText}</p>

      {!state.winner && !ms.over && !typingOpen && (
        <button className="typed" onClick={() => setTyping({ game: index, A: String(state.score.A), B: String(state.score.B) })}>
          Skip scorecard: type this game's score
        </button>
      )}
      {typingOpen && (
        <form
          className="card typed"
          onSubmit={(e) => {
            e.preventDefault();
            if (typedError || tooSoon()) return;
            setFinal(typedScore);
            setTyping({ game: -1, A: "", B: "" });
          }}
        >
          <h2>Final score of game {index + 1}</h2>
          <div className="columns">
            {order.map((side) => (
              <label key={side} className="field">
                <span>{sideName(side)}</span>
                <input type="number" inputMode="numeric" min={0} value={typing[side]} onChange={(e) => setTyping({ ...typing, [side]: e.target.value })} />
              </label>
            ))}
          </div>
          {typedError && <p className="muted">A final score {typedError}.</p>}
          <p className="muted">Points already recorded are kept.</p>
          <div className="row">
            <button type="submit" className="selected" disabled={!!typedError}>
              Save score
            </button>
            <button type="button" onClick={() => setTyping({ game: -1, A: "", B: "" })}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className="row actions">
        <button disabled={!canUndo} onClick={undo}>
          Undo
        </button>
        {ms.over ? (
          <button className="primary" onClick={onNewMatch}>
            New match
          </button>
        ) : (
          <>
            <button disabled={!!state.winner} onClick={() => add({ type: "let", at: now() })}>
              Let
            </button>
            <button onClick={() => setSwapped(!swapped)}>Swap sides</button>
            <button disabled={!state.canExpedite} onClick={() => add({ type: "expedite", at: now() })}>
              Expedite
            </button>
            <button
              className={confirmEnd ? "danger" : ""}
              onClick={() => (!confirmEnd ? setConfirmEnd(true) : unlimited ? endMatch() : onAbandon())}
            >
              {unlimited ? (confirmEnd ? "Tap again to end" : "End match") : confirmEnd ? "Tap again to abandon" : "Abandon"}
            </button>
          </>
        )}
      </div>

      {ms.over && tournaments.length > 0 && (
        <label className="card field">
          <span>Tournament for this match</span>
          <select value={match.tournamentId ?? ""} onChange={(e) => onChange({ ...match, tournamentId: e.target.value || null })}>
            <option value="">None</option>
            {tournaments.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}

      <StatsPanel match={match} state={ms} sideName={sideName} playerName={playerName} />
    </>
  );
}
