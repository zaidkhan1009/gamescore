import { describe, expect, it } from "vitest";
import { clearDraft, DRAFT_HOURS, readDraft, writeDraft } from "./draft";

function box() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  };
}
const blocked = () => {
  throw new Error("blocked");
};
const HOUR = 3_600_000;

describe("drafts", () => {
  it("gives back everything written, field by field", () => {
    const b = box();
    writeDraft(b, "k", "", { format: "doubles" }, 0);
    writeDraft(b, "k", "", { slots: ["p1", "", "p2", ""] }, 1);
    expect(readDraft(b, "k", "", 2)).toEqual({ format: "doubles", slots: ["p1", "", "p2", ""] });
  });

  it("is forgotten after some hours without a change", () => {
    const b = box();
    writeDraft(b, "k", "", { day: "2026-12-10" }, 0);
    expect(readDraft(b, "k", "", DRAFT_HOURS * HOUR - 1)).toEqual({ day: "2026-12-10" });
    expect(readDraft(b, "k", "", DRAFT_HOURS * HOUR)).toEqual({});
  });

  it("does not carry from one match to another", () => {
    const b = box();
    writeDraft(b, "k", "match-1", { swapped: true }, 0);
    expect(readDraft(b, "k", "match-2", 1)).toEqual({});
    writeDraft(b, "k", "match-2", { picked: null }, 1);
    expect(readDraft(b, "k", "match-2", 2)).toEqual({ picked: null });
  });

  it("can be cleared, and copes with damaged or blocked storage", () => {
    const b = box();
    writeDraft(b, "k", "", { format: "doubles" }, 0);
    clearDraft(b, "k");
    expect(readDraft(b, "k", "", 1)).toEqual({});
    b.setItem("k", "not json");
    expect(readDraft(b, "k", "", 1)).toEqual({});
    const dead = { getItem: blocked, setItem: blocked, removeItem: blocked };
    expect(() => writeDraft(dead, "k", "", { a: 1 })).not.toThrow();
    expect(() => clearDraft(dead, "k")).not.toThrow();
    expect(readDraft(dead, "k", "")).toEqual({});
  });
});
