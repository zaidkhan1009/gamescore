import { useCallback, useEffect, useState, type CSSProperties } from "react";
import DayResultForm from "./DayResultForm";
import { matchCard, playerCard, recordsCard, resultHeader, summaryCard, type When } from "./cards";
import { ALL_DATES, datesLabel, datesSlug, DEFAULT_DATES, inDates, periodDays, PERIODS, type DateFilter } from "./dates";
import { REASON_LABEL, SHOT_KINDS, SHOT_LABEL, type Reason } from "./engine";
import ManualScores, { toScores, type ScoreRow } from "./ManualScores";
import { checkResult, dateToIso, toDay } from "./manual";
import { matchState } from "./match";
import { played, playerRecords, winRate, type PlayerRecord, type Tally3 } from "./records";
import ShareButton from "./ShareButton";
import StatsPanel from "./StatsPanel";
import { fetchMatches, flush, newId, saveManual, voidMatch } from "./store";
import { colourOrder, competitorKey, summarize, type SummaryRow } from "./summary";
import type { SavedMatch } from "./tournament";

type Props = { playerName: (id: string) => string };

const message = (err: unknown) => (err instanceof Error ? err.message : "Something went wrong");
const dayLabel = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
const record = (t: Tally3) => `${t.won}-${t.lost}${t.drawn ? `, ${t.drawn} drawn` : ""}`;

export default function History({ playerName }: Props) {
  const [matches, setMatches] = useState<SavedMatch[] | null>(null);
  const [error, setError] = useState("");
  const [view, setView] = useState<"matches" | "players">("matches");
  const [filter, setFilter] = useState("");
  const [dates, setDates] = useState<DateFilter>(DEFAULT_DATES);
  const [adding, setAdding] = useState(false);
  const [saved, setSaved] = useState("");

  const load = useCallback(async () => {
    try {
      await flush();
      setMatches(await fetchMatches());
      setError("");
    } catch (err) {
      setError(message(err));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (!matches) return <p className={error ? "error" : "muted"}>{error || "Loading history…"}</p>;

  // The date filter applies to both views; the player filter only to the match list.
  const dated = matches.filter((m) => inDates(m.createdAt, dates));
  const shown = dated.filter(
    (m) => m.status !== "abandoned" && (!filter || [...m.sides.A, ...m.sides.B].includes(filter)),
  );
  const days = [...new Set(shown.map((m) => dayLabel(m.createdAt)))];
  // Colours come from every match, so they do not change with the dates picked.
  const colours = colourOrder(matches);
  const colourOf = (key: string) => `var(--c${colours.get(key) ?? 0})`;
  const when: When = { label: datesLabel(dates), slug: datesSlug(dates) };
  const summary = (
    <Summary
      matches={view === "matches" ? shown : dated}
      when={view === "matches" && filter ? { ...when, who: playerName(filter) } : when}
      colourOf={colourOf}
      playerName={playerName}
    />
  );
  const records = playerRecords(dated);
  const inHistory = [...new Set(matches.flatMap((m) => [...m.sides.A, ...m.sides.B]))].sort((a, b) =>
    playerName(a).localeCompare(playerName(b)),
  );

  return (
    <>
      {error && <p className="error">{error}</p>}
      <div className="row">
        {(["matches", "players"] as const).map((v) => (
          <button key={v} className={view === v ? "selected" : ""} aria-pressed={view === v} onClick={() => setView(v)}>
            {v === "matches" ? "Matches by date" : "Player records"}
          </button>
        ))}
      </div>

      {adding ? (
        <DayResultForm
          matches={matches}
          playerName={playerName}
          onClose={() => setAdding(false)}
          onSaved={async (result) => {
            setSaved(inDates(result.createdAt, dates) ? "Result saved." : "Result saved. Its date is outside the dates selected below.");
            await load();
          }}
        />
      ) : (
        <button
          className="add"
          onClick={() => {
            setSaved("");
            setAdding(true);
          }}
        >
          + Add a day's result
        </button>
      )}
      {saved && !adding && <p className="muted">{saved}</p>}

      <DatePicker value={dates} onChange={setDates} />

      {view === "matches" ? (
        <>
          <label className="field">
            <span>Show matches for</span>
            <select value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Everyone</option>
              {inHistory.map((id) => (
                <option key={id} value={id}>
                  {playerName(id)}
                </option>
              ))}
            </select>
          </label>
          {!shown.length && <p className="muted">{matches.length ? "No matches for this selection." : "No matches yet."}</p>}
          {summary}
          {days.map((day) => (
            <section key={day}>
              <h2 className="day">{day}</h2>
              {shown
                .filter((m) => dayLabel(m.createdAt) === day)
                .map((m) => (
                  <MatchCard key={m.id} match={m} colourOf={colourOf} playerName={playerName} onChanged={load} />
                ))}
            </section>
          ))}
        </>
      ) : (
        <>
          {summary}
          <Players records={records} when={when} playerName={playerName} dated={dates.mode !== "all"} />
        </>
      )}
    </>
  );
}

function DatePicker({ value, onChange }: { value: DateFilter; onChange: (v: DateFilter) => void }) {
  const today = toDay(new Date());
  const input = (key: "from" | "to", label: string) => (
    <label className="field">
      <span>{label}</span>
      <input type="date" max={today} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} />
    </label>
  );
  const choose = (mode: DateFilter["mode"]) => {
    // A single day starts on today; a range keeps the day already picked as its start.
    if (mode === "day" || mode === "range") onChange({ mode, to: value.to, from: value.from || (mode === "day" ? today : "") });
    else onChange({ ...ALL_DATES, mode });
  };
  const period = value.mode === "all" || value.mode === "day" || value.mode === "range" ? null : periodDays(value.mode);
  const nice = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

  return (
    <>
      <label className="field">
        <span>Dates</span>
        <select value={value.mode} onChange={(e) => choose(e.target.value as DateFilter["mode"])}>
          <option value="all">All dates</option>
          {Object.entries(PERIODS).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
          <option value="day">Specific date…</option>
          <option value="range">Date range…</option>
        </select>
      </label>
      {period && (
        <p className="muted period">
          {nice(period.from)} to {nice(period.to)}
        </p>
      )}
      {value.mode === "day" && input("from", "Date")}
      {value.mode === "range" && (
        <div className="columns">
          {input("from", "From")}
          {input("to", "To")}
        </div>
      )}
    </>
  );
}

type Colours = { colourOf: (competitor: string) => string };

/** Totals for the matches picked by the filters. The legend names each colour used on the cards below. */
function Summary({ matches, when, colourOf, playerName }: Props & Colours & { matches: SavedMatch[]; when: When }) {
  const { played, drawn, games, rows } = summarize(matches);
  if (!played) return null;
  const pair = (ids: string[]) => ids.map(playerName).join(" & ");
  const label = (r: SummaryRow) => r.team ?? pair(r.players);
  const colour = (r: SummaryRow) => ({ "--c": colourOf(r.key) }) as CSSProperties;

  return (
    <section className="card summary">
      <div className="head">
        <div>
          <h2>Summary</h2>
          <p className="muted">
            {games} {games === 1 ? "game" : "games"} in {played} {played === 1 ? "match" : "matches"}
            {drawn > 0 && ` · ${drawn} tied`}
          </p>
        </div>
        <ShareButton label="Share summary" worded card={() => summaryCard(matches, when, colourOf, playerName)} />
      </div>
      <ul className="key">
        {rows.map((r) => (
          <li key={r.key} style={colour(r)}>
            <i />
            <strong>{label(r)}</strong>
            {r.team && <span className="muted"> {pair(r.players)}</span>}
          </li>
        ))}
      </ul>
      <div className="tiles">
        {rows.map((r) => (
          <div key={r.key} className="tile" style={colour(r)}>
            <span className="who">{label(r)}</span>
            <strong className="big">{r.gamesWon}</strong>
            <span>{r.gamesWon === 1 ? "Game Won" : "Games Won"}</span>
            <span className="tally">Matches</span>
            <span>
              <strong>{r.won}</strong> won · {r.drawn} tied · {r.played - r.won - r.drawn} lost
            </span>
          </div>
        ))}
      </div>
      {games > 0 && (
        <>
          <div className="share" role="img" aria-label={`Share of Games Won: ${rows.map((r) => `${label(r)} ${r.gamesWon}`).join(", ")}`}>
            {rows
              .filter((r) => r.gamesWon > 0)
              .map((r) => (
                <span key={r.key} style={{ ...colour(r), flexGrow: r.gamesWon }} title={`${label(r)}: ${r.gamesWon} of ${games} games`} />
              ))}
          </div>
          <p className="muted">
            Share of Games Won: {rows.map((r) => `${label(r)} ${Math.round((r.gamesWon / games) * 100)}%`).join(" · ")}
          </p>
        </>
      )}
    </section>
  );
}

function MatchCard({ match, colourOf, playerName, onChanged }: Props & Colours & { match: SavedMatch; onChanged: () => Promise<void> }) {
  const [open, setOpen] = useState<"" | "stats" | "edit">("");
  const names = (ids: string[]) => ids.map(playerName).join(" & ");
  const sideName = (s: "A" | "B") => match.teams?.[s] ?? names(match.sides[s]);
  const manual = match.entry === "manual";
  // The winner comes first; a level or unfinished match keeps the order it was entered in.
  const { left, right, title, details } = resultHeader(match, playerName);

  return (
    // --a and --b colour this card and the stats opened inside it.
    <article className="card result" style={{ "--a": colourOf(competitorKey(match, "A")), "--b": colourOf(competitorKey(match, "B")) } as CSSProperties}>
      <div className="head">
        <div>
          <h2>{title}</h2>
          {details && <p className="muted">{details}</p>}
        </div>
        <ShareButton label="Share this result" card={() => matchCard(match, dayLabel(match.createdAt), colourOf, (s) => competitorKey(match, s), playerName)} />
      </div>
      <div className="columns">
        {[left, right].map((side) => (
          <div key={side} className={`side ${side.toLowerCase()}`}>
            <span className="who">{sideName(side)}</span>
            {match.teams?.[side] && <small>{names(match.sides[side])}</small>}
            <strong className="big">{match.won[side]}</strong>
            {/* Kept on both sides, hidden on one, so the two scores stay level. */}
            <span className={`badge ${match.winner === side ? "" : "none"}`}>Winner</span>
          </div>
        ))}
      </div>
      <div className="row">
        {!manual && match.replay && match.replay.games.length > 0 && (
          <button aria-expanded={open === "stats"} onClick={() => setOpen(open === "stats" ? "" : "stats")}>
            {open === "stats" ? "Hide stats" : "Show stats"}
          </button>
        )}
        {manual && !match.finalScore && (
          <button aria-expanded={open === "edit"} onClick={() => setOpen(open === "edit" ? "" : "edit")}>
            {open === "edit" ? "Close" : "Edit result"}
          </button>
        )}
      </div>
      {open === "stats" && match.replay && (
        <StatsPanel match={match.replay} state={matchState(match.replay)} sideName={sideName} playerName={playerName} />
      )}
      {open === "edit" && (
        <EditResult
          match={match}
          names={{ A: sideName("A"), B: sideName("B") }}
          onDone={async () => {
            setOpen("");
            await onChanged();
          }}
        />
      )}
    </article>
  );
}

function EditResult({ match, names, onDone }: { match: SavedMatch; names: { A: string; B: string }; onDone: () => Promise<void> }) {
  const [day, setDay] = useState(toDay(new Date(match.createdAt)));
  const [rows, setRows] = useState<ScoreRow[]>(match.games.map((g) => ({ id: g.id!, A: String(g.A), B: String(g.B) })));
  const [confirmRemove, setConfirmRemove] = useState(false);
  const [error, setError] = useState("");
  const target = match.pointsToWin ?? 11;
  const problem = checkResult(toScores(rows), match.bestOf, target).error;

  async function save() {
    const team = (s: "A" | "B") => {
      const id = match.teamIds?.[s];
      return id ? { id, name: names[s] } : null;
    };
    const kept = new Set(rows.map((r) => r.id));
    saveManual(
      {
        id: match.id,
        // Keep the original time unless the day changed.
        createdAt: day === toDay(new Date(match.createdAt)) ? match.createdAt : dateToIso(day),
        format: match.format,
        bestOf: match.bestOf,
        sides: match.sides,
        teams: { A: team("A"), B: team("B") },
        pointsToWin: target,
        games: toScores(rows),
      },
      (match.gameRows ?? []).filter((g) => !kept.has(g.id)),
    );
    await onDone();
  }

  async function remove() {
    try {
      await voidMatch(match.id);
      await onDone();
    } catch (err) {
      setError(message(err));
    }
  }

  return (
    <>
      <label className="field">
        <span>Date played</span>
        <input type="date" value={day} max={toDay(new Date())} onChange={(e) => setDay(e.target.value)} />
      </label>
      <ManualScores rows={rows} names={names} onChange={setRows} newRow={() => ({ id: newId(), A: "", B: "" })} />
      {problem && <p className="error">{problem}</p>}
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={!!problem || !day} onClick={() => void save()}>
        Save changes
      </button>
      <button className={`gap ${confirmRemove ? "danger" : ""}`} onClick={() => (confirmRemove ? void remove() : setConfirmRemove(true))}>
        {confirmRemove ? "Tap again to remove from records" : "Remove this result"}
      </button>
    </>
  );
}

function Players({ records, when, playerName, dated }: Props & { records: PlayerRecord[]; when: When; dated: boolean }) {
  const [openId, setOpenId] = useState("");
  if (!records.length) {
    return <p className="muted">{dated ? "No finished matches in these dates." : "Records appear after the first finished match."}</p>;
  }
  const open = records.find((r) => r.id === openId);

  return (
    <>
      <section className="card scroll">
        <div className="head">
          <div>
            <h2>Player records</h2>
          </div>
          <ShareButton label="Share all players" card={() => recordsCard(records, when, playerName)} />
        </div>
        <table>
          <thead>
            <tr>
              <th />
              <th title="Matches played">P</th>
              <th title="Won">W</th>
              <th title="Drawn">D</th>
              <th title="Lost">L</th>
              <th>Win %</th>
              <th>Recent</th>
            </tr>
          </thead>
          <tbody>
            {records.map((r) => (
              <tr key={r.id}>
                <th scope="row">
                  <button className={`link ${r.id === openId ? "selected" : ""}`} aria-pressed={r.id === openId} onClick={() => setOpenId(r.id === openId ? "" : r.id)}>
                    {playerName(r.id)}
                  </button>
                </th>
                <td>{played(r.all)}</td>
                <td>{r.all.won}</td>
                <td>{r.all.drawn}</td>
                <td>{r.all.lost}</td>
                <td>{winRate(r.all)}%</td>
                <td>{r.form.slice(0, 5).join("")}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted">Tap a name for details. Recent results are newest first.</p>
      </section>
      {open && <PlayerDetail key={open.id} player={open} when={when} playerName={playerName} />}
    </>
  );
}

function PlayerDetail({ player: r, when, playerName }: Props & { player: PlayerRecord; when: When }) {
  const list = (items: [string, number][]) => items.filter(([, n]) => n > 0).map(([label, n]) => `${label} ${n}`).join(" · ") || "none recorded";
  const rows: [string, string][] = [
    ["Singles", record(r.singles)],
    ["Doubles", record(r.doubles)],
    ["Games", `${r.games.won}-${r.games.lost}`],
    ["Points", `${r.points.won}-${r.points.lost}`],
    ["Deuce games", `${r.deuceGames.won}-${r.deuceGames.lost}`],
  ];
  return (
    <section className="card">
      <div className="head">
        <div>
          <h2>{playerName(r.id)}</h2>
        </div>
        <ShareButton label={`Share ${playerName(r.id)} only`} card={() => playerCard(r, when, playerName)} />
      </div>
      <table>
        <tbody>
          {rows.map(([label, value]) => (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="gap">Head to head</h3>
      <table>
        <tbody>
          {Object.entries(r.against).map(([id, t]) => (
            <tr key={id}>
              <th scope="row">against {playerName(id)}</th>
              <td>{record(t)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="gap">From scorecard matches</h3>
      <p>Winning shots: {list(SHOT_KINDS.map((k) => [SHOT_LABEL[k], r.shots[k] ?? 0]))}</p>
      {r.winners > 0 && <p>★ Winners: {r.winners}</p>}
      <p>Errors: {list((Object.keys(r.errors) as Reason[]).map((k) => [REASON_LABEL[k], r.errors[k]!]))}</p>
    </section>
  );
}
