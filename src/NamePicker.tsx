// One box that does both: pick a saved name from the list, or type a new one and save it.
import { useId, useState, type KeyboardEvent } from "react";
type Named = { id: string; name: string };

type Props = {
  label: string;
  value: string;
  items: Named[];
  /** Ids already chosen in other boxes. */
  taken: string[];
  noun: "player" | "team";
  /** The box may be left empty, so offer to clear it. */
  optional?: boolean;
  /** Left out when a new name cannot be saved from here. */
  create?: (name: string) => Promise<Named>;
  onSelect: (id: string) => void;
  onAdded: (item: Named) => void;
};

export default function NamePicker({ label, value, items, taken, noun, optional, create, onSelect, onAdded }: Props) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const listId = useId();

  const selected = items.find((p) => p.id === value);
  const name = text.trim().replace(/\s+/g, " ");
  const lower = name.toLowerCase();
  const matches = items.filter((p) => (p.id === value || !taken.includes(p.id)) && p.name.toLowerCase().includes(lower));
  const exists = items.find((p) => p.name.toLowerCase() === lower);
  const canCreate = !!create && name !== "" && !exists;
  const alreadyPicked = exists && exists.id !== value && taken.includes(exists.id);

  function choose(id: string) {
    onSelect(id);
    setText("");
    setError("");
    setOpen(false);
  }

  async function save() {
    setSaving(true);
    setError("");
    try {
      const item = await create!(name);
      onAdded(item);
      choose(item.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not add the ${noun}`);
    } finally {
      setSaving(false);
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") setOpen(false);
    if (e.key !== "Enter") return;
    e.preventDefault();
    if (exists && !alreadyPicked) choose(exists.id);
    else if (canCreate && !saving) void save();
    else if (name && matches.length) choose(matches[0].id);
  }

  return (
    <div
      className="field combo"
      onBlur={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        // A fully typed saved name counts as picking it.
        if (exists && !alreadyPicked) onSelect(exists.id);
        setText("");
        setOpen(false);
      }}
    >
      <span>{label}</span>
      <div className={optional && value ? "clearable" : ""}>
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        autoComplete="off"
        autoCapitalize="words"
        maxLength={30}
        placeholder={selected?.name ?? (optional ? "Optional" : "Pick or type a name")}
        value={open ? text : (selected?.name ?? "")}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          setText(e.target.value);
          setOpen(true);
        }}
        onKeyDown={onKeyDown}
      />
      {optional && value && (
        <button type="button" aria-label={`Clear ${label}`} onClick={() => choose("")}>
          ✕
        </button>
      )}
      </div>
      {open && (
        // preventDefault keeps focus in the box while an option is being tapped.
        <ul className="options" id={listId} role="listbox" onMouseDown={(e) => e.preventDefault()}>
          {canCreate && (
            <li>
              <button type="button" className="create" disabled={saving} onClick={() => void save()}>
                {saving ? "Saving…" : `+ Add “${name}” as new ${noun}`}
              </button>
            </li>
          )}
          {matches.map((p) => (
            <li key={p.id} role="option" aria-selected={p.id === value}>
              <button type="button" onClick={() => choose(p.id)}>
                {p.name}
              </button>
            </li>
          ))}
          {!canCreate && !matches.length && (
            <li className="muted">{alreadyPicked ? `${exists.name} is already picked` : create ? `Type a name to add a ${noun}` : `No matching ${noun}`}</li>
          )}
        </ul>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  );
}
