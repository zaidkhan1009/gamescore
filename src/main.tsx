import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import AuthGate from "./AuthGate";
import { clearDraft, SETUP_DRAFT, writeDraft } from "./draft";
import History from "./History";
import Live from "./Live";
import Manage from "./Manage";
import { matchState, type Match } from "./match";
import Setup from "./Setup";
import type { SyncStatus } from "./outbox";
import type { RosterTeam } from "./teams";
import type { Tournament } from "./tournament";
import Tournaments from "./Tournaments";
import {
  cachedPlayers,
  cachedTeams,
  cachePlayers,
  cacheTeams,
  cachedTournaments,
  fetchPlayers,
  fetchTeams,
  fetchTournaments,
  flush,
  loadMatch,
  newId,
  onSync,
  queueDropLastGame,
  queueSave,
  retryFailed,
  saveManual,
  storeMatch,
  type Player,
} from "./store";
import "./styles.css";

/** Adds or replaces by id, keeping the list in name order. */
const upsert = <T extends { id: string; name: string }>(list: T[], item: T) =>
  [...list.filter((x) => x.id !== item.id), item].sort((a, b) => a.name.localeCompare(b.name));

function App({ signOut }: { signOut: (() => void) | null }) {
  const [players, setPlayers] = useState<Player[]>(cachedPlayers);
  const [loadError, setLoadError] = useState("");
  const [match, setMatch] = useState<Match | null>(loadMatch);
  // True when this browser refuses to keep the match, so a reload would lose it.
  const [notKept, setNotKept] = useState(false);
  const [sync, setSync] = useState<SyncStatus>({ state: "saved", waiting: 0, failed: 0 });
  const [teams, setTeams] = useState<RosterTeam[]>(cachedTeams);
  const [tournaments, setTournaments] = useState<Tournament[]>(cachedTournaments);
  const [tab, setTab] = useState<"match" | "tournaments" | "history" | "manage">("match");
  const [nextTournament, setNextTournament] = useState("");

  useEffect(() => {
    onSync(setSync);
    fetchPlayers()
      .then(setPlayers)
      .catch((e: Error) => setLoadError(e.message));
    fetchTeams()
      .then(setTeams)
      .catch((e: Error) => console.warn("Could not load teams:", e.message));
    fetchTournaments()
      .then(setTournaments)
      .catch((e: Error) => console.warn("Could not load tournaments:", e.message));
    void flush();
    const retry = () => void flush();
    // The queue retries by itself; these send at once when the phone wakes or reconnects.
    window.addEventListener("online", retry);
    document.addEventListener("visibilitychange", retry);
    return () => {
      window.removeEventListener("online", retry);
      document.removeEventListener("visibilitychange", retry);
    };
  }, []);

  useEffect(() => void cachePlayers(players), [players]);
  useEffect(() => void cacheTeams(teams), [teams]);

  const playerName = (id: string) => players.find((p) => p.id === id)?.name ?? "Player";

  function update(next: Match) {
    // Fewer games than before means an unstarted game was undone.
    if (match && match.id === next.id && next.games.length < match.games.length) queueDropLastGame(match);
    setMatch(next);
    setNotKept(!storeMatch(next));
    queueSave(next);
  }
  function close() {
    setMatch(null);
    setNotKept(false);
    storeMatch(null);
  }

  return (
    <main>
      <header>
        <h1>🏓 Table Tennis Game Score</h1>
        {signOut && (
          <button className="link signout" onClick={signOut}>
            Sign out
          </button>
        )}
        <span className={`sync ${sync.failed ? "failed" : sync.state}`} role="status">
          {sync.failed > 0 ? (
            <>
              {sync.failed} not accepted
              <button onClick={() => void retryFailed()}>Try again</button>
            </>
          ) : sync.state === "saved" ? (
            "Saved"
          ) : sync.state === "saving" ? (
            "Saving…"
          ) : (
            `Kept on this device, retrying (${sync.waiting})`
          )}
        </span>
      </header>
      <nav>
        {(["match", "tournaments", "history", "manage"] as const).map((t) => (
          <button key={t} className={tab === t ? "selected" : ""} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {{ match: "Match", tournaments: "Tournaments", history: "History", manage: "Manage" }[t]}
          </button>
        ))}
      </nav>
      {tab === "history" && <History playerName={playerName} />}
      {tab === "manage" && (
        <Manage
          players={players}
          teams={teams}
          tournaments={tournaments}
          onPlayers={(p) => setPlayers((list) => upsert(list, p))}
          onTeam={(t) => setTeams((list) => upsert(list, t))}
          onTournament={(t) => setTournaments((list) => list.map((x) => (x.id === t.id ? t : x)))}
        />
      )}
      {tab === "tournaments" && (
        <Tournaments
          tournaments={tournaments}
          playerName={playerName}
          matchOpen={!!match && !matchState(match).over}
          onCreated={(t) => setTournaments((list) => [t, ...list])}
          onAssigned={(matchId, tournamentId) => {
            if (match?.id !== matchId) return;
            const next = { ...match, tournamentId };
            setMatch(next);
            storeMatch(next);
          }}
          onNewMatch={(id) => {
            close(); // Only reachable when no match is being played; a finished one is already saved.
            writeDraft(localStorage, SETUP_DRAFT, "", { tournamentId: id });
            setNextTournament(id);
            setTab("match");
          }}
        />
      )}
      {/* Hidden rather than removed, so the scoring screen keeps its place. */}
      <div hidden={tab !== "match"}>
      {match && notKept && (
        <p className="error" role="alert">
          This browser is not saving the match. Keep this page open: if it reloads, the match is lost from this phone.
        </p>
      )}
      {match ? (
        <Live
          key={match.id}
          match={match}
          teams={teams}
          tournaments={tournaments}
          playerName={playerName}
          onChange={update}
          onNewMatch={close}
          onAbandon={() => {
            queueSave({ ...match, abandoned: true });
            close();
          }}
        />
      ) : (
        <Setup
          players={players}
          loadError={loadError}
          teams={teams}
          onTeamAdded={(t) => setTeams((list) => upsert(list, t))}
          tournaments={tournaments}
          initialTournament={nextTournament}
          key={nextTournament}
          onPlayerAdded={(p) => setPlayers((list) => upsert(list, p))}
          onSaveResult={saveManual}
          onStart={({ firstServer, firstReceiver, ...setup }) => {
            const createdAt = new Date().toISOString();
            setNextTournament("");
            clearDraft(localStorage, SETUP_DRAFT);
            update({
              ...setup,
              id: newId(),
              createdAt,
              games: [{ id: newId(), createdAt, firstServer, firstReceiver, events: [] }],
            });
          }}
        />
      )}
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthGate>{(signOut) => <App signOut={signOut} />}</AuthGate>
  </StrictMode>,
);
