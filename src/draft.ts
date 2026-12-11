// Choices on screen that are not part of a match yet. A phone often reloads the page
// after being locked, so they are kept in the browser and put back.
import { useEffect, useState } from "react";

/** Older drafts are ignored, so yesterday's setup or date does not come back. */
export const DRAFT_HOURS = 6;

type Fields = Record<string, unknown>;
type Stored = { scope: string; at: number; fields: Fields };
type Box = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function readDraft(box: Box, key: string, scope: string, now = Date.now()): Fields {
  try {
    const stored = JSON.parse(box.getItem(key) ?? "null") as Stored | null;
    return stored && stored.scope === scope && now - stored.at < DRAFT_HOURS * 3_600_000 ? stored.fields : {};
  } catch {
    return {};
  }
}

export function writeDraft(box: Box, key: string, scope: string, change: Fields, now = Date.now()): void {
  try {
    const stored: Stored = { scope, at: now, fields: { ...readDraft(box, key, scope, now), ...change } };
    box.setItem(key, JSON.stringify(stored));
  } catch {
    // Storage full or blocked: the screen still works until the page reloads.
  }
}

export function clearDraft(box: Box, key: string): void {
  try {
    box.removeItem(key);
  } catch {
    // Nothing to clear if storage is blocked.
  }
}

export const SETUP_DRAFT = "tt.draft.setup";
export const LIVE_DRAFT = "tt.draft.live";

/** useState that survives a reload. `scope` separates, for example, one match from the next. */
export function useDraft<T>(key: string, name: string, initial: T | (() => T), scope = "") {
  const [value, setValue] = useState<T>(() => {
    const fields = readDraft(localStorage, key, scope);
    if (name in fields) return fields[name] as T;
    return typeof initial === "function" ? (initial as () => T)() : initial;
  });
  useEffect(() => writeDraft(localStorage, key, scope, { [name]: value }), [key, name, scope, value]);
  return [value, setValue] as const;
}
