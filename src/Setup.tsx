import { useState } from "react";
import { SETUP_DRAFT, useDraft } from "./draft";
import ManualScores, { toScores, type ScoreRow } from "./ManualScores";
import { checkResult, dateToIso, toDay, type ManualResult } from "./manual";
import type { Format } from "./engine";
import { BEST_OF, type Match } from "./match";
import NamePicker from "./NamePicker";
import { addPlayer, addTeam, newId, type Player } from "./store";
import { autoTeam, slotsFor, type RosterTeam } from "./teams";
import type { Tournament } from "./tournament";

export type NewMatch = Pick<
  Match,
  "bestOf" | "format" | "sides" | "decidingSwitch" | "pointsToWin" | "serveEvery" | "tournamentId" | "teams"
> & {
  firstServer: string;
  firstReceiver: string;
};

type Props = {
  players: Player[];
  loadError: string;
  teams: RosterTeam[];
  onTeamAdded: (t: RosterTeam) => void;
  tournaments: Tournament[];
  initialTournament: string;
  onPlayerAdded: (p: Player) => void;
  onStart: (setup: NewMatch) => void;
  onSaveResult: (result: ManualResult) => void;
};

export default function Setup(props: Props) {
  const { players, loadError, teams, tournaments, initialTournament, onPlayerAdded, onTeamAdded, onStart, onSaveResult } = props;
  // null: fill in the team from the chosen players.
  const [teamChoice, setTeamChoice] = useDraft<{ A: string | null; B: string | null }>(SETUP_DRAFT, "teamChoice", { A: null, B: null });
  const [byHand, setByHand] = useDraft(SETUP_DRAFT, "byHand", false);
  const [day, setDay] = useDraft(SETUP_DRAFT, "day", () => toDay(new Date()));
  const [rows, setRows] = useDraft<ScoreRow[]>(SETUP_DRAFT, "rows", () => [{ id: newId(), A: "", B: "" }]);
  const [saved, setSaved] = useState("");
  const [format, setFormat] = useDraft<Format>(SETUP_DRAFT, "format", "singles");
  const [slots, setSlots] = useDraft(SETUP_DRAFT, "slots", ["", "", "", ""]); // A1, A2, B1, B2
  const [server, setServer] = useDraft(SETUP_DRAFT, "server", "");
  const [receiver, setReceiver] = useDraft(SETUP_DRAFT, "receiver", "");
  const [bestOf, setBestOf] = useDraft<number>(SETUP_DRAFT, "bestOf", 0);
  const [pointsChoice, setPointsChoice] = useDraft<"11" | "16" | "21" | "custom">(SETUP_DRAFT, "pointsChoice", "16");
  const [customPoints, setCustomPoints] = useDraft(SETUP_DRAFT, "customPoints", "15");
  const [serveChoice, setServeChoice] = useDraft(SETUP_DRAFT, "serveChoice", 5);
  const [switchChoice, setSwitchChoice] = useDraft(SETUP_DRAFT, "switchChoice", false);
  const [tournamentId, setTournamentId] = useDraft(SETUP_DRAFT, "tournamentId", initialTournament);

  const pointsToWin = Number(pointsChoice === "custom" ? customPoints : pointsChoice);
  const pointsValid = Number.isInteger(pointsToWin) && pointsToWin >= 3 && pointsToWin <= 99;
  const serveEvery = serveChoice;
  // An unlimited match has no deciding game.
  const decidingSwitch = bestOf !== 0 && switchChoice;

  const used = format === "singles" ? [0, 2] : [0, 1, 2, 3];
  const sides = {
    A: used.filter((i) => i < 2).map((i) => slots[i]),
    B: used.filter((i) => i >= 2).map((i) => slots[i]),
  };
  const chosen = [...sides.A, ...sides.B].filter(Boolean);
  const complete = chosen.length === used.length;
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? "";

  const sideSize = format === "singles" ? 1 : 2;
  const teamFor = (side: "A" | "B"): RosterTeam | null => {
    const id = teamChoice[side];
    const players = sides[side].filter(Boolean);
    if (id === null) return autoTeam(teams, players, sideSize);
    const team = teams.find((t) => t.id === id);
    // A chosen team stops applying if someone from outside it is picked.
    return team && players.every((p) => !team.players.length || team.players.includes(p)) ? team : null;
  };
  const sideTeams = { A: teamFor("A"), B: teamFor("B") };
  if (sideTeams.A && sideTeams.A.id === sideTeams.B?.id) sideTeams.B = null;

  function pickTeam(side: "A" | "B", id: string) {
    if (!id) {
      // Clearing a team empties that side, so it can be filled afresh.
      setTeamChoice((now) => ({ ...now, [side]: null }));
      setSlots((now) => now.map((s, j) => ((side === "A" ? j < 2 : j >= 2) ? "" : s)));
      return;
    }
    setTeamChoice((now) => ({ ...now, [side]: id }));
    const team = teams.find((t) => t.id === id);
    if (!team?.players.length) return;
    // A team plays as a pair, so picking one switches to doubles. Singles can be chosen again after.
    setFormat("doubles");
    const boxes = side === "A" ? [0, 1] : [2, 3];
    const filled = slotsFor(
      team,
      boxes.map((i) => slots[i]).filter(Boolean),
      2,
    );
    // Anyone moved onto this side leaves the other one.
    setSlots((now) => now.map((s, j) => (boxes.includes(j) ? filled[boxes.indexOf(j)] : filled.includes(s) ? "" : s)));
  }

  const firstServer = chosen.includes(server) ? server : "";
  const opponents = firstServer ? (sides.A.includes(firstServer) ? sides.B : sides.A).filter(Boolean) : [];
  const firstReceiver = format === "singles" ? (opponents[0] ?? "") : opponents.includes(receiver) ? receiver : "";
  const ready = complete && firstServer && firstReceiver && pointsValid;
  const check = checkResult(toScores(rows), bestOf, pointsToWin);
  const names = {
    A: sideTeams.A?.name ?? (sides.A.map(nameOf).filter(Boolean).join(" & ") || "Side A"),
    B: sideTeams.B?.name ?? (sides.B.map(nameOf).filter(Boolean).join(" & ") || "Side B"),
  };

  const picker = (i: number, label: string) => (
    <NamePicker
      label={label}
      noun="player"
      value={slots[i]}
      // Once a team is picked from the list, offer only its players.
      items={(() => {
        const side = i < 2 ? "A" : "B";
        const team = teamChoice[side] ? teams.find((t) => t.id === teamChoice[side]) : undefined;
        return team?.players.length ? players.filter((p) => team.players.includes(p.id)) : players;
      })()}
      taken={chosen}
      create={teamChoice[i < 2 ? "A" : "B"] ? undefined : addPlayer}
      onSelect={(id) => setSlots((now) => now.map((s, j) => (j === i ? id : s)))}
      onAdded={onPlayerAdded}
    />
  );
  const teamPicker = (side: "A" | "B") => {
    const players = sides[side].filter(Boolean);
    // A new team can be saved here only once its two players are chosen.
    const canSave = format === "doubles" && players.length === 2;
    const other = side === "A" ? "B" : "A";
    return (
      <NamePicker
        label={`Side ${side} team`}
        noun="team"
        optional
        value={sideTeams[side]?.id ?? ""}
        items={teams.filter((t) => !t.players.length || t.players.length >= sideSize)}
        taken={sideTeams[other] ? [sideTeams[other]!.id] : []}
        create={canSave ? (name) => addTeam(name, players) : undefined}
        onSelect={(id) => pickTeam(side, id)}
        onAdded={(t) => onTeamAdded(t as RosterTeam)}
      />
    );
  };
  const team = (t: RosterTeam | null) => (t ? { id: t.id, name: t.name } : null);
  const choice = (key: string | number, active: boolean, text: string, onClick: () => void) => (
    <button key={key} type="button" className={active ? "selected" : ""} aria-pressed={active} onClick={onClick}>
      {text}
    </button>
  );

  return (
    <>
      <section className="card">
        <h2>1. Game type</h2>
        <div className="row">
          {(["singles", "doubles"] as Format[]).map((f) =>
            choice(f, format === f, f === "singles" ? "Singles" : "Doubles", () => setFormat(f)),
          )}
        </div>
        <div className="field">
          <span>How to score</span>
          <div className="row">
            {choice("live", !byHand, "Live scorecard", () => setByHand(false))}
            {choice("hand", byHand, "Enter result", () => setByHand(true))}
          </div>
        </div>
      </section>

      <section className="card">
        <h2>2. Team or players</h2>
        {loadError && <p className="error">Could not load players: {loadError}</p>}
        <div className="columns">
          <div className="team a">
            <h3>Side A</h3>
            {teamPicker("A")}
            {picker(0, "Side A player 1")}
            {format === "doubles" && picker(1, "Side A player 2")}
          </div>
          <div className="team b">
            <h3>Side B</h3>
            {teamPicker("B")}
            {picker(2, "Side B player 1")}
            {format === "doubles" && picker(3, "Side B player 2")}
          </div>
        </div>

        {!byHand && (
        <label className="field">
          <span>First server</span>
          <select value={firstServer} onChange={(e) => setServer(e.target.value)} disabled={!chosen.length}>
            <option value="">Choose server</option>
            {chosen.map((id) => (
              <option key={id} value={id}>
                {nameOf(id)}
              </option>
            ))}
          </select>
        </label>
        )}
        {chosen.length > 0 && !complete && (
          <p className="muted">
            Still to pick:{" "}
            {used
              .filter((i) => !slots[i])
              .map((i) => `Side ${i < 2 ? "A" : "B"} player ${(i % 2) + 1}`)
              .join(", ")}
          </p>
        )}
        {!byHand && format === "doubles" && (
          <label className="field">
            <span>First receiver</span>
            <select value={firstReceiver} onChange={(e) => setReceiver(e.target.value)} disabled={!firstServer}>
              <option value="">Choose receiver</option>
              {opponents.map((id) => (
                <option key={id} value={id}>
                  {nameOf(id)}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      <section className="card">
        <h2>{byHand ? "3. Result" : "3. New match"}</h2>
        <div className="field">
          <span>Games</span>
          <div className="row lengths five">
            {BEST_OF.map((n) =>
              choice(n, bestOf === n, n === 0 ? "Unlimited" : n === 1 ? "Single game" : `Best of ${n}`, () => setBestOf(n)),
            )}
          </div>
        </div>
        <div className="field">
          <span>Points to win a game</span>
          <div className="row">
            {choice("11", pointsChoice === "11", "11", () => setPointsChoice("11"))}
            {choice("16", pointsChoice === "16", "16", () => setPointsChoice("16"))}
            {choice("21", pointsChoice === "21", "21", () => setPointsChoice("21"))}
            {choice("custom", pointsChoice === "custom", "Custom", () => setPointsChoice("custom"))}
          </div>
          {pointsChoice === "custom" && (
            <input
              aria-label="Custom points to win"
              type="number"
              inputMode="numeric"
              min={3}
              max={99}
              value={customPoints}
              onChange={(e) => setCustomPoints(e.target.value)}
            />
          )}
          {!pointsValid && <p className="error">Enter a whole number from 3 to 99.</p>}
        </div>
        {!byHand && (
        <label className="field">
          <span>Serve changes every</span>
          <select value={serveEvery} onChange={(e) => setServeChoice(Number(e.target.value))}>
            <option value={2}>2 points (official for 11)</option>
            <option value={5}>5 points</option>
          </select>
        </label>
        )}
        {!byHand && bestOf !== 0 && (
          <label className="check">
            <input type="checkbox" checked={decidingSwitch} onChange={(e) => setSwitchChoice(e.target.checked)} />
            <span>Change ends at {pointsValid ? Math.floor(pointsToWin / 2) : 5} points in the deciding game</span>
          </label>
        )}
        {tournaments.length > 0 && (
          <label className="field">
            <span>Tournament (optional)</span>
            <select value={tournamentId} onChange={(e) => setTournamentId(e.target.value)}>
              <option value="">None</option>
              {tournaments.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {byHand && (
          <>
            <label className="field">
              <span>Date played</span>
              <input type="date" value={day} max={toDay(new Date())} onChange={(e) => setDay(e.target.value)} />
            </label>
            <ManualScores
              rows={rows}
              names={names}
              onChange={(next) => {
                setRows(next);
                setSaved("");
              }}
              newRow={() => ({ id: newId(), A: "", B: "" })}
            />
            {saved ? <p role="status">{saved}</p> : check.error && <p className="muted">{check.error}</p>}
            <button
              className="primary"
              disabled={!complete || !pointsValid || !day || !!check.error}
              onClick={() => {
                onSaveResult({
                  id: newId(),
                  createdAt: dateToIso(day),
                  format,
                  bestOf,
                  sides,
                  teams: { A: team(sideTeams.A), B: team(sideTeams.B) },
                  pointsToWin,
                  ...(tournamentId && { tournamentId }),
                  games: toScores(rows),
                });
                const score = `${check.won.A}-${check.won.B}`;
                setSaved(`Saved: ${names.A} v ${names.B}, ${score}. See it under History.`);
                setRows([{ id: newId(), A: "", B: "" }]);
              }}
            >
              Save result
            </button>
          </>
        )}

        {!byHand && (
        <button
          className="primary"
          disabled={!ready}
          onClick={() =>
            onStart({
              bestOf,
              format,
              sides,
              firstServer,
              firstReceiver,
              decidingSwitch,
              pointsToWin,
              serveEvery,
              ...(tournamentId && { tournamentId }),
              teams: { A: team(sideTeams.A), B: team(sideTeams.B) },
            })
          }
        >
          Start match
        </button>
        )}
      </section>
    </>
  );
}
