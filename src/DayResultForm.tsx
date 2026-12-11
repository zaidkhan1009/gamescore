import { useEffect, useState } from "react";
import { checkDay, type DayMode, type DayResult } from "./dayResult";
import { toDay } from "./manual";
import { cachedPlayers, cachedTeams, fetchPlayers, fetchTeams, newId, saveDayResult } from "./store";
import { competitorKey } from "./summary";
import { autoTeam, slotsFor, type RosterTeam } from "./teams";
import type { SavedMatch } from "./tournament";

type Props = {
  matches: SavedMatch[];
  playerName: (id: string) => string;
  onSaved: (result: DayResult) => Promise<void>;
  onClose: () => void;
};

type Side = "A" | "B";
const SIDES: Side[] = ["A", "B"];
const MODES: Record<DayMode, string> = { teams: "Teams", doubles: "Doubles", singles: "Singles" };

/** Date, two teams or players, and how many games each won. Saved results cannot be edited, so it asks once more. */
export default function DayResultForm({ matches, playerName, onSaved, onClose }: Props) {
  const [teams, setTeams] = useState<RosterTeam[]>(cachedTeams);
  const [players, setPlayers] = useState(cachedPlayers);
  const [mode, setMode] = useState<DayMode>("teams");
  const [day, setDay] = useState(toDay(new Date()));
  const [picked, setPicked] = useState({ A: "", B: "" });
  const [chosen, setChosen] = useState<{ A: string[]; B: string[] }>({ A: [], B: [] });
  const [games, setGames] = useState({ A: "", B: "" });
  const [confirming, setConfirming] = useState(false);
  const [id] = useState(newId);

  useEffect(() => {
    // Offline, the cached lists are used.
    const keepCached = () => {};
    fetchTeams().then(setTeams, keepCached);
    fetchPlayers().then(setPlayers, keepCached);
  }, []);

  const usable = teams.filter((t) => t.players.length >= 2);
  // With exactly two teams there is nothing to choose.
  const teamId = (side: Side) => picked[side] || (usable.length === 2 ? usable[side === "A" ? 0 : 1].id : "");
  const team = (side: Side) => usable.find((t) => t.id === teamId(side)) ?? null;
  const lineup = (side: Side) => {
    if (mode !== "teams") return Array.from({ length: mode === "singles" ? 1 : 2 }, (_, i) => chosen[side][i] ?? "");
    const t = team(side);
    return t ? slotsFor(t, chosen[side], 2) : [];
  };
  // A pair picked by name still counts for its team, as it does for a live match.
  const pairs = { A: autoTeam(teams, lineup("A").filter(Boolean), 2), B: autoTeam(teams, lineup("B").filter(Boolean), 2) };
  const sideTeams =
    mode === "teams"
      ? { A: team("A"), B: team("B") }
      : mode === "doubles" && pairs.A?.id !== pairs.B?.id
        ? pairs
        : { A: null, B: null };

  const checked = checkDay({ mode, day, teams: sideTeams, players: { A: lineup("A"), B: lineup("B") }, games }, id);
  const result = "result" in checked ? checked.result : null;
  const sideName = (r: DayResult, side: Side) => r.teams[side]?.name ?? r.sides[side].map(playerName).join(" & ");
  // The same two sides, in either order, already have a result on this date.
  const keys = (m: Pick<SavedMatch, "sides" | "teams" | "teamIds">) =>
    SIDES.map((s) => competitorKey(m as SavedMatch, s)).sort().join("|");
  const already =
    !!result &&
    matches.some(
      (m) =>
        m.finalScore &&
        m.status !== "abandoned" &&
        toDay(new Date(m.createdAt)) === day &&
        keys(m) ===
          keys({
            sides: result.sides,
            teams: { A: result.teams.A?.name ?? null, B: result.teams.B?.name ?? null },
            teamIds: { A: result.teams.A?.id ?? null, B: result.teams.B?.id ?? null },
          }),
    );
  const playerSelect = (side: Side, i: number, label: string, options: { id: string; name: string }[]) => (
    <label key={`${side}${i}`} className="field">
      <span>{label}</span>
      <select
        value={lineup(side)[i]}
        onChange={(e) => change(() => setChosen({ ...chosen, [side]: lineup(side).map((p, j) => (j === i ? e.target.value : p)) }))}
      >
        <option value="">Pick a player</option>
        {options.map((p) => (
          <option key={p.id} value={p.id} disabled={SIDES.some((s) => lineup(s).some((other, j) => other === p.id && (s !== side || j !== i)))}>
            {p.name}
          </option>
        ))}
      </select>
    </label>
  );

  function change(update: () => void) {
    update();
    setConfirming(false);
  }

  async function save(saved: DayResult) {
    saveDayResult(saved);
    onClose();
    await onSaved(saved);
  }

  return (
    <section className="card">
      <h2>Add a day's result</h2>
      <label className="field">
        <span>Date played</span>
        <input type="date" value={day} max={toDay(new Date())} onChange={(e) => change(() => setDay(e.target.value))} />
      </label>
      <div className="row">
        {(Object.keys(MODES) as DayMode[]).map((m) => (
          <button
            key={m}
            className={mode === m ? "selected" : ""}
            aria-pressed={mode === m}
            onClick={() =>
              change(() => {
                setMode(m);
                setChosen({ A: [], B: [] });
              })
            }
          >
            {MODES[m]}
          </button>
        ))}
      </div>
      <div className="columns">
        {SIDES.map((side) => {
          const t = mode === "teams" ? team(side) : null;
          const named = sideTeams[side]?.name ?? (mode === "singles" ? players.find((p) => p.id === lineup(side)[0])?.name : undefined);
          return (
            <div key={side}>
              {mode === "teams" ? (
                <label className="field">
                  <span>Team {side}</span>
                  <select value={teamId(side)} onChange={(e) => change(() => setPicked({ A: teamId("A"), B: teamId("B"), [side]: e.target.value }))}>
                    <option value="">Pick a team</option>
                    {usable.map((option) => (
                      <option key={option.id} value={option.id} disabled={option.id === teamId(side === "A" ? "B" : "A")}>
                        {option.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                lineup(side).map((_, i) => playerSelect(side, i, mode === "singles" ? `Player ${side}` : `Side ${side} player ${i + 1}`, players))
              )}
              {t && t.players.length === 2 && <p className="muted lineup">{t.players.map(playerName).join(" & ")}</p>}
              {t &&
                t.players.length > 2 &&
                lineup(side).map((_, i) =>
                  playerSelect(
                    side,
                    i,
                    `Player ${i + 1}`,
                    t.players.map((p) => ({ id: p, name: playerName(p) })),
                  ),
                )}
              <label className="field">
                <span>Games Won{named ? ` by ${named}` : t ? ` by ${t.name}` : ""}</span>
                <input
                  className="count"
                  inputMode="numeric"
                  maxLength={2}
                  placeholder="0"
                  value={games[side]}
                  onChange={(e) => change(() => setGames({ ...games, [side]: e.target.value.replace(/\D/g, "") }))}
                />
              </label>
            </div>
          );
        })}
      </div>
      {mode === "teams" && usable.length < 2 && <p className="error">Add two teams with their players on the Manage tab first.</p>}
      {"error" in checked && <p className="muted">{checked.error}</p>}
      {already && <p className="error">This date already has a result for these two sides. Saving adds a second one.</p>}
      {result && confirming ? (
        <>
          <p>
            <strong>
              {sideName(result, "A")} {result.won.A} – {result.won.B} {sideName(result, "B")}
            </strong>{" "}
            on {new Date(result.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}. It cannot be edited after saving.
          </p>
          <div className="row">
            <button className="primary" onClick={() => void save(result)}>
              Yes, save
            </button>
            <button onClick={() => setConfirming(false)}>Change</button>
          </div>
        </>
      ) : (
        <div className="row">
          <button className="primary" disabled={!result} onClick={() => setConfirming(true)}>
            Save result
          </button>
          <button onClick={onClose}>Cancel</button>
        </div>
      )}
    </section>
  );
}
