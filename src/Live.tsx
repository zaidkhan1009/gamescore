import { useEffect, useRef, useState } from "react";
import { LIVE_DRAFT, useDraft } from "./draft";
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

  const [swapped, setSwapped] = useDraft(LIVE_DRAFT, "swapped", false, match.id);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [nextServer, setNextServer] = useDraft(LIVE_DRAFT, "nextServer", { game: -1, id: "" }, match.id);
  // A chosen shot belongs to one rally: it lapses as soon as anything else is recorded or undone.
  const rally = `${index}:${events.length}`;
  const [picked, setPicked] = useDraft<{ rally: string; by: string; kind: ShotKind } | null>(LIVE_DRAFT, "picked", null, match.id);
  const shot = picked?.rally === rally ? picked : null;
  const lastTap = useRef(0);

  // Picking a shot folds section 1 to one line and moves it to the top, with section 2 right below.
  // Recording the point moves back up to the score.
  const scoreboard = useRef<HTMLElement>(null);
  const stepOne = useRef<HTMLHeadingElement>(null);
  const jump = useRef<typeof scoreboard | typeof stepOne | null>(null);
  useEffect(() => {
    const to = jump.current?.current;
    if (!to) return;
    jump.current = null;
    to.focus({ preventScroll: true });
    to.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  });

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
    if (tooSoon()) return;
    if (shot) jump.current = scoreboard;
    setEvents([...events, event]);
  }
  const point = (by: string, reason: Reason) => {
    const to = pointWinner(config, by, reason);
    add({ type: "point", by, reason, to, at: now(), ...(shot && { shot: { by: shot.by, kind: shot.kind } }) });
  };
  const fault = () => {
    const to = pointWinner(config, state.server, "serve_fault");
    add({ type: "point", by: state.server, reason: "serve_fault", to, at: now() });
  };
  // Once a shot is chosen, only the other side can have ended the rally.
  const ending: Side[] = shot ? [other(sideOf(config, shot.by))] : order;

  const { final } = match.games[index];
  const setFinal = (score: { A: number; B: number } | undefined) =>
    onChange({ ...match, games: match.games.map((g, i) => (i === index ? { ...g, final: score } : g)) });
  // The score being typed belongs to one game.
  const [typing, setTyping] = useDraft(LIVE_DRAFT, "typing", { game: -1, A: "", B: "" }, match.id);
  const draft = typing.game === index ? typing : { game: index, A: "", B: "" };
  const entered = draft.A !== "" && draft.B !== "";
  const typedScore = { A: Number(draft.A), B: Number(draft.B) };
  const typedError = entered ? scoreError(typedScore, target) : null;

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
      <section className="card scoreboard" aria-live="polite" ref={scoreboard} tabIndex={-1}>
        <p className="target">Game to {target} points</p>
        <p className="match-line">
          Game {index + 1}
          {!unlimited && ` of ${match.bestOf}`}
          {finished.length > 0 &&
            ` · ${finished.length > 4 ? "…" : ""}${finished.slice(-4).map((g) => `${g.score[order[0]]}-${g.score[order[1]]}`).join(", ")}`}
          {state.expedite && " · Expedite"}
        </p>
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

        {ms.over && !ms.winner && <p className="banner">Match ended in a tie, {ms.won.A}-{ms.won.B}</p>}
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
          <h2 className="step" ref={stepOne} tabIndex={-1}>
            1. Shot played
          </h2>
          {shot ? (
            // Tapping anywhere on the line opens the shot cards again.
            <button
              type="button"
              className={`card chosen ${sideOf(config, shot.by).toLowerCase()}`}
              onClick={() => {
                jump.current = stepOne;
                setPicked(null);
              }}
            >
              <span>
                <strong>{SHOT_LABEL[shot.kind]}</strong> by {playerName(shot.by)}
              </span>
              <span className="change">Change</span>
            </button>
          ) : (
          <div className="columns">
            {order.map((side) => (
              <div key={side} className="stack">
                {config.sides[side].map((id) => (
                  <div key={id} className={`card player ${side.toLowerCase()}`} role="group" aria-label={`Shot by ${playerName(id)}`}>
                    <h3>
                      <span>{playerName(id)}</span>
                    </h3>
                    <div className="reasons shots">
                      {SHOT_KINDS.map((kind) => (
                        <button
                          key={kind}
                          onClick={() => {
                            jump.current = stepOne;
                            setPicked({ rally, by: id, kind });
                          }}
                        >
                          {SHOT_LABEL[kind]}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ))}
          </div>
          )}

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
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
          {/* Only the server can serve a fault. It ends the point before any shot, so a picked shot is not recorded. */}
          <button className="fault" onClick={fault}>
            Serve fault by {playerName(state.server)}
          </button>
        </>
      )}

      <p className="last">{final ? `Game ${index + 1} score was typed in. Undo goes back to the scorecard.` : lastText}</p>

      {!state.winner && !ms.over && (
        <form
          className="card typed"
          onSubmit={(e) => {
            e.preventDefault();
            if (!entered || typedError || tooSoon()) return;
            setFinal(typedScore);
            setTyping({ game: -1, A: "", B: "" });
          }}
        >
          <h2>Final score of game {index + 1}</h2>
          <p className="muted">Skip the scorecard by typing the result here. Points already recorded are kept.</p>
          <div className="columns">
            {order.map((side) => (
              <label key={side} className="field">
                <span>
                  <strong>{sideName(side)}</strong>
                  {match.teams?.[side] && <small>{pairName(side)}</small>}
                </span>
                <input
                  aria-label={`Final score for ${sideName(side)}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  placeholder={String(state.score[side])}
                  value={draft[side]}
                  onChange={(e) => setTyping({ ...draft, [side]: e.target.value })}
                />
              </label>
            ))}
          </div>
          {entered && typedError && <p className="muted">A final score {typedError}.</p>}
          <button type="submit" className="selected" disabled={!entered || !!typedError}>
            Save score
          </button>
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
            {!state.winner && (
              <button onClick={() => add({ type: "let", at: now() })}>Let</button>
            )}
            <button onClick={() => setSwapped(!swapped)}>Swap sides</button>
            {!state.winner && (
              <button disabled={!state.canExpedite} onClick={() => add({ type: "expedite", at: now() })}>
                Expedite
              </button>
            )}
            {/* An unlimited match between games already has "End match" under the score. */}
            {!(unlimited && state.winner) && (
              <button
                className={confirmEnd ? "danger" : ""}
                onClick={() => (!confirmEnd ? setConfirmEnd(true) : unlimited ? endMatch() : onAbandon())}
              >
                {unlimited ? (confirmEnd ? "Tap again to end" : "End match") : confirmEnd ? "Tap again to abandon" : "Abandon"}
              </button>
            )}
          </>
        )}
      </div>

      <dl className="help">
        <dt>Undo</dt>
        <dd>takes back the last thing recorded.</dd>
        {!ms.over && (
          <>
            {!state.winner && (
              <>
                <dt>Let</dt>
                <dd>replay the rally; nobody scores.</dd>
              </>
            )}
            <dt>Swap sides</dt>
            <dd>switches left and right on screen only.</dd>
            {!state.winner && (
              <>
                <dt>Expedite</dt>
                <dd>time rule for a long game: serve changes every point.</dd>
              </>
            )}
            <dt>{unlimited ? "End match" : "Abandon"}</dt>
            <dd>{unlimited ? "finishes the match; most games won wins. With no finished game, there is no result." : "stops the match without a result."}</dd>
          </>
        )}
      </dl>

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
