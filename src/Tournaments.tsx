import { useCallback, useEffect, useState, type FormEvent } from "react";
import { addTournament, fetchMatches, flush, setMatchTournament } from "./store";
import { standings, type SavedMatch, type Tournament } from "./tournament";

type Props = {
  tournaments: Tournament[];
  playerName: (id: string) => string;
  /** A match is still being played on the other tab, so a new one cannot be started. */
  matchOpen: boolean;
  onCreated: (t: Tournament) => void;
  onAssigned: (matchId: string, tournamentId: string | null) => void;
  onNewMatch: (tournamentId: string) => void;
};

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong");

export default function Tournaments({ tournaments, playerName, matchOpen, onCreated, onAssigned, onNewMatch }: Props) {
  const [matches, setMatches] = useState<SavedMatch[] | null>(null);
  const [openId, setOpenId] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      await flush();
      setMatches(await fetchMatches());
    } catch (err) {
      setError(message(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  /** Runs one change against the database, showing any problem. */
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  function create(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim().replace(/\s+/g, " ");
    if (!trimmed) return;
    void run(async () => {
      const created = await addTournament(trimmed);
      onCreated(created);
      setOpenId(created.id);
      setName("");
    });
  }

  const assign = (matchId: string, tournamentId: string | null) =>
    run(async () => {
      await setMatchTournament(matchId, tournamentId);
      onAssigned(matchId, tournamentId);
      await load();
    });

  const names = (ids: string[]) => ids.map(playerName).join(" & ");
  const sideName = (m: SavedMatch, side: "A" | "B") => m.teams?.[side] ?? names(m.sides[side]);
  const result = (m: SavedMatch) => {
    if (m.status === "in_progress") return "In progress";
    if (m.status === "abandoned") return "Abandoned";
    // The winner's score is written first.
    const [first, second] = m.winner === "B" ? (["B", "A"] as const) : (["A", "B"] as const);
    const from = m.bestOf === 1 && m.games[0] ? m.games[0] : m.won;
    const score = `${from[first]}-${from[second]}`;
    return m.winner ? `${sideName(m, m.winner)} won · ${score}` : `Level · ${score}`;
  };
  const row = (m: SavedMatch, action: string, onClick: () => void) => (
    <li key={m.id}>
      <div>
        <strong>
          {sideName(m, "A")} v {sideName(m, "B")}
        </strong>
        <div className="muted">
          {new Date(m.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {result(m)}
        </div>
      </div>
      <button disabled={busy} onClick={onClick}>
        {action}
      </button>
    </li>
  );

  const open = tournaments.find((t) => t.id === openId);
  const inside = matches?.filter((m) => m.tournamentId === openId) ?? [];
  const available = matches?.filter((m) => !m.tournamentId && m.status === "finished") ?? [];
  const table = standings(inside);

  return (
    <>
      <section className="card">
        <h2>Tournaments</h2>
        <form className="row" onSubmit={create}>
          <input aria-label="New tournament name" placeholder="New tournament name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" disabled={busy || !name.trim()}>
            Create
          </button>
        </form>
        {error && <p className="error">{error}</p>}
        {!tournaments.length && <p className="muted">No tournaments yet.</p>}
        <ul className="list">
          {tournaments.map((t) => (
            <li key={t.id}>
              <button className={`grow ${t.id === openId ? "selected" : ""}`} aria-pressed={t.id === openId} onClick={() => setOpenId(t.id)}>
                {t.name}
              </button>
            </li>
          ))}
        </ul>
      </section>

      {open && !matches && !error && <p className="muted">Loading matches…</p>}
      {open && matches && (
        <>
          <section className="card">
            <h2>{open.name}: standings</h2>
            {table.length ? (
              <div className="scroll">
                <table>
                  <thead>
                    <tr>
                      <th />
                      <th title="Matches played">P</th>
                      <th title="Won">W</th>
                      <th title="Drawn">D</th>
                      <th title="Lost">L</th>
                      <th>Games</th>
                      <th title="Point difference">+/−</th>
                    </tr>
                  </thead>
                  <tbody>
                    {table.map((s, i) => (
                      <tr key={s.team ?? s.players.join()}>
                        <th scope="row">
                          {i + 1}. {s.team ?? names(s.players)}
                        </th>
                        <td>{s.played}</td>
                        <td>{s.won}</td>
                        <td>{s.drawn}</td>
                        <td>{s.lost}</td>
                        <td>
                          {s.gamesFor}-{s.gamesAgainst}
                        </td>
                        <td>{s.pointsFor - s.pointsAgainst}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="muted">No finished matches yet.</p>
            )}
          </section>

          <section className="card">
            <h2>Matches</h2>
            <ul className="list">{inside.map((m) => row(m, "Remove", () => void assign(m.id, null)))}</ul>
            {!inside.length && <p className="muted">No matches in this tournament.</p>}
            <button className="primary" disabled={matchOpen} onClick={() => onNewMatch(open.id)}>
              New match in this tournament
            </button>
            {matchOpen && <p className="muted">Finish the match on the Match tab first.</p>}
          </section>

          <section className="card">
            <h2>Add finished matches</h2>
            <ul className="list">{available.map((m) => row(m, "Add", () => void assign(m.id, open.id)))}</ul>
            {!available.length && <p className="muted">No other finished matches to add.</p>}
          </section>
        </>
      )}
    </>
  );
}
