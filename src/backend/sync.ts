// The sync engine sends pending outbox operations to the server, oldest first, and settles them.
//
// Rules (docs/DATABASE.md, "Sync"):
//   * Order is kept per device: an earning is confirmed before a later purchase that spends it.
//   * A network failure, a timeout or a server error stops the run and leaves the operation pending; the next run
//     sends the same key again. If the server had already applied it (the reply was lost), it returns the stored
//     result marked replayed, so nothing is counted twice.
//   * A refusal that will not change (not found, not claimable, already imported) settles the operation as rejected,
//     and listeners undo the local provisional change. "Insufficient funds" is also final for that attempt.
//   * Signed out or not allowed: the run stops and everything stays pending until the parent signs in again.
//   * The game never waits for this. Gameplay continues with provisional local state.
import type { Operation, OperationName, OutboxStore } from './outbox';

export type CallOutcome =
  | { kind: 'ok'; data: Record<string, unknown> }
  | { kind: 'network'; error: string }   // try again later
  | { kind: 'auth'; error: string }      // needs signing in (or not allowed): stop, keep pending
  | { kind: 'error'; error: string };    // the server refused the request itself: final

export interface Transport {
  call(op: OperationName, args: Record<string, unknown>): Promise<CallOutcome>;
}

export type SettledListener = (op: Operation) => void;

export interface FlushReport { sent: number; confirmed: number; rejected: number; stoppedBy?: 'network' | 'auth' }

// Server answers with ok:false that mean "done": the outcome the operation wanted already holds.
const SETTLED_AS_CONFIRMED = new Set(['already_owned']);

export class SyncEngine {
  private listeners = new Set<SettledListener>();
  private running: Promise<FlushReport> | null = null;
  private failures = 0;

  constructor(private store: OutboxStore, private transport: Transport, private now: () => number = Date.now) {}

  onSettled(fn: SettledListener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  // Adds an operation unless one with the same key exists (the game may emit a reward twice; it counts once).
  async enqueue(op: OperationName, profileId: string, key: string, args: Record<string, unknown>): Promise<Operation> {
    const existing = await this.store.get(key);
    if (existing) return existing;
    const seq = (await this.store.all()).reduce((m, x) => Math.max(m, x.seq), 0) + 1;
    const o: Operation = { key, op, profileId, args, createdAt: this.now(), seq, state: 'pending', attempts: 0 };
    await this.store.put(o);
    return o;
  }

  async pending(): Promise<Operation[]> {
    return (await this.store.all()).filter(o => o.state === 'pending').sort((a, b) => a.seq - b.seq);
  }

  // Milliseconds to wait before the next automatic run: 0 after success, then 5 s, 10 s, 20 s ... up to 5 minutes.
  nextDelay(): number {
    return this.failures === 0 ? 0 : Math.min(300_000, 5_000 * 2 ** (this.failures - 1));
  }

  // One run at a time; a second caller gets the run in progress.
  flush(): Promise<FlushReport> {
    if (!this.running) this.running = this.run().finally(() => { this.running = null; });
    return this.running;
  }

  private async run(): Promise<FlushReport> {
    const report: FlushReport = { sent: 0, confirmed: 0, rejected: 0 };
    for (const o of await this.pending()) {
      report.sent++;
      o.attempts++;
      let out: CallOutcome;
      try {
        out = await this.transport.call(o.op, { p_profile: o.profileId, p_key: o.key, ...o.args });
      } catch (e) {
        out = { kind: 'network', error: String((e as Error)?.message ?? e) };
      }
      if (out.kind === 'network' || out.kind === 'auth') {
        o.lastError = out.error;
        await this.store.put(o);
        this.failures++;
        report.stoppedBy = out.kind;
        return report;
      }
      if (out.kind === 'error') {
        o.state = 'rejected';
        o.lastError = out.error;
      } else if (out.data.ok === false && !SETTLED_AS_CONFIRMED.has(String(out.data.error))) {
        o.state = 'rejected';
        o.result = out.data;
        o.lastError = String(out.data.error);
      } else {
        o.state = 'confirmed';
        o.result = out.data;
        delete o.lastError;
      }
      await this.store.put(o);
      if (o.state === 'confirmed') report.confirmed++; else report.rejected++;
      for (const fn of this.listeners) fn(o);
    }
    this.failures = 0;
    return report;
  }

  // Settled operations older than maxAgeMs are no longer needed on the device.
  async prune(maxAgeMs = 30 * 24 * 3600_000): Promise<number> {
    let n = 0;
    for (const o of await this.store.all()) {
      if (o.state !== 'pending' && this.now() - o.createdAt > maxAgeMs) { await this.store.remove(o.key); n++; }
    }
    return n;
  }
}
