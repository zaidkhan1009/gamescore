// Rename players, teams and tournaments, and set up team rosters. Everything is linked by id,
// so a new name shows up on past matches too.
import { useState, type FormEvent } from "react";
import { addPlayer, addTeam, renamePlayer, renameTournament, saveTeam, type Player } from "./store";
import type { RosterTeam } from "./teams";
import type { Tournament } from "./tournament";

type Props = {
  players: Player[];
  teams: RosterTeam[];
  tournaments: Tournament[];
  onPlayers: (p: Player) => void;
  onTeam: (t: RosterTeam) => void;
  onTournament: (t: Tournament) => void;
};

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");
const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong");

export default function Manage({ players, teams, tournaments, onPlayers, onTeam, onTournament }: Props) {
  const [editingTeam, setEditingTeam] = useState("");
  const nameOf = (id: string) => players.find((p) => p.id === id)?.name ?? "Player";

  return (
    <>
      <section className="card">
        <h2>Teams</h2>
        {teams.map((t) =>
          editingTeam === t.id ? (
            <TeamForm key={t.id} team={t} players={players} onSaved={(saved) => { onTeam(saved); setEditingTeam(""); }} onCancel={() => setEditingTeam("")} />
          ) : (
            <div key={t.id} className="item">
              <span>
                <strong>{t.name}</strong>
                <br />
                <span className="muted">{t.players.length ? t.players.map(nameOf).join(", ") : "No players set"}</span>
              </span>
              <button className="link" onClick={() => setEditingTeam(t.id)}>
                Edit
              </button>
            </div>
          ),
        )}
        <h3 className="gap">New team</h3>
        <TeamForm players={players} onSaved={onTeam} />
      </section>

      <section className="card">
        <h2>Players</h2>
        {players.map((p) => (
          <Rename key={p.id} label="player" value={p.name} save={(name) => renamePlayer(p.id, name).then(onPlayers)} />
        ))}
        <Rename key={players.length} label="new player" value="" save={(name) => addPlayer(name).then(onPlayers)} />
      </section>

      {tournaments.length > 0 && (
        <section className="card">
          <h2>Tournaments</h2>
          {tournaments.map((t) => (
            <Rename key={t.id} label="tournament" value={t.name} save={(name) => renameTournament(t.id, name).then(onTournament)} />
          ))}
        </section>
      )}
    </>
  );
}

/** A name in a box with a Save button that wakes up once it is changed. */
function Rename({ label, value, save }: { label: string; value: string; save: (name: string) => Promise<void> }) {
  const [text, setText] = useState(value);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const name = tidy(text);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name || name === value) return;
    setBusy(true);
    setError("");
    try {
      await save(name);
      setText(value ? name : "");
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <div className="rename">
        <input aria-label={value ? `Rename ${label} ${value}` : `Name of ${label}`} maxLength={30} placeholder={value ? "" : "Add a player"} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy || !name || name === value}>
          {value ? "Save" : "Add"}
        </button>
      </div>
      {error && <p className="error">{error}</p>}
    </form>
  );
}

function TeamForm({ team, players, onSaved, onCancel }: { team?: RosterTeam; players: Player[]; onSaved: (t: RosterTeam) => void; onCancel?: () => void }) {
  const [name, setName] = useState(team?.name ?? "");
  const [size, setSize] = useState(team?.players.length === 4 ? 4 : 2);
  const [slots, setSlots] = useState([0, 1, 2, 3].map((i) => team?.players[i] ?? ""));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const members = slots.slice(0, size);
  const ready = tidy(name) && members.every(Boolean) && new Set(members).size === size;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      onSaved(team ? await saveTeam(team.id, tidy(name), members) : await addTeam(tidy(name), members));
      if (!team) {
        setName("");
        setSlots(["", "", "", ""]);
      }
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit}>
      <label className="field">
        <span>Team name</span>
        <input maxLength={30} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="row">
        {[2, 4].map((n) => (
          <button key={n} type="button" className={size === n ? "selected" : ""} aria-pressed={size === n} onClick={() => setSize(n)}>
            {n} players
          </button>
        ))}
      </div>
      {members.map((value, i) => (
        <label key={i} className="field">
          <span>Team player {i + 1}</span>
          <select value={value} onChange={(e) => setSlots((now) => now.map((s, j) => (j === i ? e.target.value : s)))}>
            <option value="">Choose player</option>
            {players
              .filter((p) => p.id === value || !members.includes(p.id))
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
      ))}
      {error && <p className="error">{error}</p>}
      <div className="row">
        <button type="submit" className="selected" disabled={!ready || busy}>
          {team ? "Save team" : "Add team"}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
