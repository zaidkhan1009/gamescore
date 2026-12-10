import { describe, expect, it } from "vitest";
import { createOutbox, retryDelay, type Row, type SendError, type SyncStatus } from "./outbox";

function setup(results: (SendError | null | "throw")[], storageFull = false) {
  const data = new Map<string, string>();
  const sent: string[] = [];
  const delays: number[] = [];
  let status: SyncStatus = { state: "saved", waiting: 0, failed: 0 };
  const box = createOutbox({
    tables: [
      { name: "matches", key: "m" },
      { name: "games", key: "g" },
    ],
    failedKey: "f",
    storage: {
      getItem: (k) => data.get(k) ?? null,
      setItem: (k, v) => {
        if (storageFull) throw new Error("full");
        data.set(k, v);
      },
    },
    send: async (table, row) => {
      sent.push(`${table}:${row.id}:${row.updated_at}`);
      const result = results.shift() ?? null;
      if (result === "throw") throw new Error("offline");
      return result;
    },
    schedule: (_run, ms) => delays.push(ms),
    cancel: () => {},
    random: () => 0.5,
  });
  box.onStatus((s) => (status = s));
  return { box, sent, delays, data, status: () => status };
}
const row = (id: string, updated_at = "1"): Row => ({ id, updated_at });

describe("save queue", () => {
  it("sends matches before games", async () => {
    const t = setup([]);
    t.box.enqueue("games", row("g1"));
    t.box.enqueue("matches", row("m1"));
    await t.box.flush();
    expect(t.sent).toEqual(["matches:m1:1", "games:g1:1"]);
    expect(t.status()).toEqual({ state: "saved", waiting: 0, failed: 0 });
  });

  it("keeps rows and backs off while the network is down", async () => {
    const t = setup(["throw", { message: "timeout" }, null]);
    t.box.enqueue("games", row("g1"));
    await t.box.flush();
    await t.box.flush();
    expect(t.delays).toEqual([1000, 2000]);
    expect(t.status()).toEqual({ state: "retrying", waiting: 1, failed: 0 });
    await t.box.flush();
    expect(t.status().waiting).toBe(0);
  });

  it("sends only the newest version of a row", async () => {
    const t = setup([]);
    t.box.enqueue("games", row("g1", "1"));
    t.box.enqueue("games", row("g1", "2"));
    await t.box.flush();
    expect(t.sent).toEqual(["games:g1:2"]);
  });

  it("sets aside a rejected row so others still save, and can retry it", async () => {
    const t = setup([{ code: "23514", message: "bad" }]);
    t.box.enqueue("games", row("g1"));
    t.box.enqueue("games", row("g2"));
    await t.box.flush();
    expect(t.status()).toEqual({ state: "saved", waiting: 0, failed: 1 });
    await t.box.retryFailed();
    expect(t.status().failed).toBe(0);
    expect(t.sent.at(-1)).toBe("games:g1:1");
  });

  it("still sends when browser storage is full", async () => {
    const t = setup([], true);
    t.box.enqueue("games", row("g1"));
    await t.box.flush();
    expect(t.sent).toEqual(["games:g1:1"]);
  });

  it("caps the wait at about half a minute", () => {
    expect(retryDelay(20, () => 0.5)).toBe(30000);
  });
});
