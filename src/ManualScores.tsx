// One row per game for typing a result.
export type ScoreRow = { id: string; A: string; B: string };

type Props = {
  rows: ScoreRow[];
  names: { A: string; B: string };
  onChange: (rows: ScoreRow[]) => void;
  newRow: () => ScoreRow;
};

export const toScores = (rows: ScoreRow[]) =>
  rows.map((r) => ({ id: r.id, A: r.A === "" ? NaN : Number(r.A), B: r.B === "" ? NaN : Number(r.B) }));

export default function ManualScores({ rows, names, onChange, newRow }: Props) {
  const set = (i: number, side: "A" | "B", value: string) =>
    onChange(rows.map((r, j) => (j === i ? { ...r, [side]: value } : r)));

  return (
    <div className="field">
      <div className="score-row heading">
        <span />
        <span>{names.A}</span>
        <span>{names.B}</span>
        <span />
      </div>
      {rows.map((row, i) => (
        <div key={row.id} className="score-row">
          <span>Game {i + 1}</span>
          {(["A", "B"] as const).map((side) => (
            <input
              key={side}
              aria-label={`Game ${i + 1} ${side === "A" ? "side A" : "side B"} score`}
              type="number"
              inputMode="numeric"
              min={0}
              value={row[side]}
              onChange={(e) => set(i, side, e.target.value)}
            />
          ))}
          <button type="button" aria-label={`Remove game ${i + 1}`} disabled={rows.length === 1} onClick={() => onChange(rows.filter((_, j) => j !== i))}>
            ✕
          </button>
        </div>
      ))}
      <button type="button" onClick={() => onChange([...rows, newRow()])}>
        + Add game
      </button>
    </div>
  );
}
