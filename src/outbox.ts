// Rows waiting to reach the database. They are kept in browser storage and retried until they arrive.

export type Row = { id: string; updated_at: string };
export type SendError = { code?: string; message: string };
export type SyncStatus = { state: "saved" | "saving" | "retrying"; waiting: number; failed: number };

type Failed = { table: string; row: Row; message: string };
type Options = {
  /** Tables in the order they must be written. */
  tables: { name: string; key: string }[];
  failedKey: string;
  storage: Pick<Storage, "getItem" | "setItem">;
  send: (table: string, row: Row) => Promise<SendError | null>;
  schedule?: (run: () => void, ms: number) => unknown;
  cancel?: (timer: never) => void;
  random?: () => number;
};

/** 1s, 2s, 4s… up to 30s, with some spread so many devices do not retry together. */
export const retryDelay = (attempt: number, random = Math.random) =>
  Math.round(Math.min(30_000, 1000 * 2 ** (attempt - 1)) * (0.75 + random() * 0.5));

/** The database rejected the data itself (bad value or broken rule), so sending it again cannot help. */
export const isPermanent = (error: SendError) => /^(22|23)/.test(error.code ?? "");

export function createOutbox(options: Options) {
  const { tables, failedKey, storage, send, random } = options;
  const schedule = options.schedule ?? ((run: () => void, ms: number) => setTimeout(run, ms));
  const cancel = options.cancel ?? ((t: never) => clearTimeout(t));

  // Used only when browser storage is full or blocked, so nothing is dropped while the page is open.
  const memory = new Map<string, string>();
  const load = <T>(key: string, fallback: T): T => {
    try {
      const text = memory.get(key) ?? storage.getItem(key);
      return text ? (JSON.parse(text) as T) : fallback;
    } catch {
      return fallback;
    }
  };
  const save = (key: string, value: unknown) => {
    const text = JSON.stringify(value);
    try {
      storage.setItem(key, text);
      memory.delete(key);
    } catch {
      memory.set(key, text);
    }
  };

  const queued = (key: string) => load<Record<string, Row>>(key, {});
  const failed = () => load<Failed[]>(failedKey, []);
  const waiting = () => tables.reduce((n, t) => n + Object.keys(queued(t.key)).length, 0);

  let listener: (s: SyncStatus) => void = () => {};
  const report = (state: SyncStatus["state"]) => listener({ state, waiting: waiting(), failed: failed().length });

  let running: Promise<void> | null = null;
  let timer: unknown;
  let attempt = 0;

  function enqueue(table: string, row: Row) {
    const { key } = tables.find((t) => t.name === table)!;
    save(key, { ...queued(key), [row.id]: row });
  }

  function remove(key: string, row: Row) {
    const pending = queued(key);
    // Keep it if a newer version arrived while this one was being sent.
    if (pending[row.id]?.updated_at !== row.updated_at) return;
    delete pending[row.id];
    save(key, pending);
  }

  function retryLater() {
    report("retrying");
    timer = schedule(() => void flush(), retryDelay(++attempt, random));
  }

  async function drain() {
    for (;;) {
      const table = tables.find((t) => Object.keys(queued(t.key)).length);
      if (!table) break;
      const row = Object.values(queued(table.key))[0];
      report("saving");
      let error: SendError | null;
      try {
        error = await send(table.name, row);
      } catch (e) {
        error = { message: e instanceof Error ? e.message : "No connection" };
      }
      if (error && !isPermanent(error)) {
        console.warn("Save failed, will retry:", error.message);
        return retryLater();
      }
      if (error) {
        // Set it aside so it cannot block everything behind it.
        console.warn("Save rejected:", error.message);
        save(failedKey, [...failed().filter((f) => f.row.id !== row.id), { table: table.name, row, message: error.message }]);
      }
      attempt = 0;
      remove(table.key, row);
    }
    report("saved");
  }

  /** Sends what is waiting. Callers arriving during a run share it, so writes stay in order. */
  function flush(): Promise<void> {
    cancel(timer as never);
    running ??= drain().finally(() => {
      running = null;
    });
    return running;
  }

  /** Puts rejected rows back in the queue, for another try. */
  function retryFailed(): Promise<void> {
    for (const f of failed()) enqueue(f.table, f.row);
    save(failedKey, []);
    return flush();
  }

  return {
    enqueue,
    flush,
    retryFailed,
    waiting,
    onStatus(fn: (s: SyncStatus) => void) {
      listener = fn;
      report(waiting() ? "retrying" : "saved");
    },
  };
}
