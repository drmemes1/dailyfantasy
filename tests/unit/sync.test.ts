// The outbox and sync engine with a fake server: ordering, retries, lost replies, refusals and backoff.
import { describe, expect, it } from 'vitest';
import { MemoryOutboxStore, purchaseKey } from '../../src/backend/outbox';
import { SyncEngine, type CallOutcome, type Transport } from '../../src/backend/sync';
import { backendConfig } from '../../src/backend/config';
import { classify, oauthProviders } from '../../src/backend/client';

class FakeServer implements Transport {
  calls: Array<{ op: string; args: Record<string, unknown> }> = [];
  script: CallOutcome[] = [];
  async call(op: any, args: Record<string, unknown>): Promise<CallOutcome> {
    this.calls.push({ op, args });
    return this.script.shift() ?? { kind: 'ok', data: { ok: true } };
  }
}

function setup() {
  let t = 1000;
  const server = new FakeServer();
  const engine = new SyncEngine(new MemoryOutboxStore(), server, () => t++);
  return { server, engine };
}

describe('outbox', () => {
  it('keeps one operation per key', async () => {
    const { engine } = setup();
    await engine.enqueue('discover_collectible', 'p1', 'session:1:encounter:1', { p_collectible: 'red_fox' });
    await engine.enqueue('discover_collectible', 'p1', 'session:1:encounter:1', { p_collectible: 'red_fox' });
    expect(await engine.pending()).toHaveLength(1);
  });

  it('keeps queue order even when operations share a timestamp', async () => {
    const engine = new SyncEngine(new MemoryOutboxStore(), new FakeServer(), () => 5);
    await engine.enqueue('discover_collectible', 'p1', 'z-earn', {});
    await engine.enqueue('purchase_item', 'p1', 'a-buy', {});
    expect((await engine.pending()).map(o => o.key)).toEqual(['z-earn', 'a-buy']);
  });

  it('makes purchase keys unique per attempt', () => {
    expect(purchaseKey('p1')).not.toBe(purchaseKey('p1'));
    expect(purchaseKey('p1')).toMatch(/^purchase:p1:[0-9a-f-]{36}$/);
  });
});

describe('sync engine', () => {
  it('sends oldest first with the profile and key, and settles each', async () => {
    const { server, engine } = setup();
    await engine.enqueue('discover_collectible', 'p1', 'k-earn', { p_collectible: 'red_fox' });
    await engine.enqueue('purchase_item', 'p1', 'k-buy', { p_item_type: 'vehicle', p_item_id: 'rocket' });
    const settled: string[] = [];
    engine.onSettled(o => settled.push(`${o.key}:${o.state}`));
    expect(await engine.flush()).toEqual({ sent: 2, confirmed: 2, rejected: 0 });
    expect(server.calls.map(c => c.op)).toEqual(['discover_collectible', 'purchase_item']);
    expect(server.calls[0].args).toEqual({ p_profile: 'p1', p_key: 'k-earn', p_collectible: 'red_fox' });
    expect(settled).toEqual(['k-earn:confirmed', 'k-buy:confirmed']);
    expect(await engine.pending()).toEqual([]);
  });

  it('stops at a network failure, keeps order, and resends the same key later', async () => {
    const { server, engine } = setup();
    await engine.enqueue('discover_collectible', 'p1', 'k1', {});
    await engine.enqueue('discover_collectible', 'p1', 'k2', {});
    server.script = [{ kind: 'network', error: 'Failed to fetch' }];
    expect(await engine.flush()).toEqual({ sent: 1, confirmed: 0, rejected: 0, stoppedBy: 'network' });
    expect((await engine.pending()).map(o => [o.key, o.attempts])).toEqual([['k1', 1], ['k2', 0]]);
    expect(engine.nextDelay()).toBe(5000);
    // The server applied k1 but the reply was lost; the retry gets the stored result back.
    server.script = [{ kind: 'ok', data: { ok: true, gems_awarded: 10, replayed: true } }];
    expect(await engine.flush()).toMatchObject({ confirmed: 2 });
    expect(server.calls.map(c => c.args.p_key)).toEqual(['k1', 'k1', 'k2']);
    expect(engine.nextDelay()).toBe(0);
  });

  it('backs off up to five minutes', async () => {
    const { server, engine } = setup();
    await engine.enqueue('claim_reward', 'p1', 'k1', {});
    const delays: number[] = [];
    for (let i = 0; i < 9; i++) { server.script = [{ kind: 'network', error: 'x' }]; await engine.flush(); delays.push(engine.nextDelay()); }
    expect(delays).toEqual([5000, 10000, 20000, 40000, 80000, 160000, 300000, 300000, 300000]);
  });

  it('rejects for good on a final refusal, and treats already-owned as done', async () => {
    const { server, engine } = setup();
    await engine.enqueue('purchase_item', 'p1', 'k1', {});
    await engine.enqueue('purchase_item', 'p1', 'k2', {});
    await engine.enqueue('discover_collectible', 'p1', 'k3', {});
    server.script = [
      { kind: 'ok', data: { ok: false, error: 'insufficient_funds' } },
      { kind: 'ok', data: { ok: false, error: 'already_owned' } },
      { kind: 'error', error: 'idempotency key already used' },
    ];
    const settled: string[] = [];
    engine.onSettled(o => settled.push(`${o.key}:${o.state}`));
    expect(await engine.flush()).toEqual({ sent: 3, confirmed: 1, rejected: 2 });
    expect(settled).toEqual(['k1:rejected', 'k2:confirmed', 'k3:rejected']);
  });

  it('stops without losing anything when signed out', async () => {
    const { server, engine } = setup();
    await engine.enqueue('claim_reward', 'p1', 'k1', {});
    server.script = [{ kind: 'auth', error: 'JWT expired' }];
    expect(await engine.flush()).toMatchObject({ stoppedBy: 'auth' });
    expect(await engine.pending()).toHaveLength(1);
  });

  it('treats a thrown transport error as a network failure', async () => {
    const engine = new SyncEngine(new MemoryOutboxStore(), { call: async () => { throw new TypeError('Failed to fetch'); } });
    await engine.enqueue('claim_reward', 'p1', 'k1', {});
    expect(await engine.flush()).toMatchObject({ stoppedBy: 'network' });
  });

  it('runs one flush at a time', async () => {
    const { server, engine } = setup();
    await engine.enqueue('claim_reward', 'p1', 'k1', {});
    const [a, b] = await Promise.all([engine.flush(), engine.flush()]);
    expect(a).toBe(b);
    expect(server.calls).toHaveLength(1);
  });

  it('prunes settled operations after a month, never pending ones', async () => {
    let t = 0;
    const engine = new SyncEngine(new MemoryOutboxStore(), new FakeServer(), () => t);
    await engine.enqueue('claim_reward', 'p1', 'done', {});
    await engine.flush();
    await engine.enqueue('claim_reward', 'p1', 'waiting', {});
    t = 31 * 24 * 3600_000;
    expect(await engine.prune()).toBe(1);
    expect((await engine.pending()).map(o => o.key)).toEqual(['waiting']);
  });
});

describe('configuration', () => {
  it('is off without a URL and key, so the game stays guest-only', () => {
    expect(backendConfig({})).toBeNull();
    expect(backendConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co' })).toBeNull();
    expect(backendConfig({ VITE_SUPABASE_URL: 'https://evil.example.com', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' })).toBeNull();
    expect(backendConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' }))
      .toEqual({ url: 'https://abc.supabase.co', publishableKey: 'sb_publishable_x' });
  });

  it('refuses a secret key in the browser', () => {
    const payload = btoa(JSON.stringify({ role: 'service_role' })).replace(/=+$/, '');
    expect(() => backendConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: `x.${payload}.y` })).toThrow(/secret/);
    expect(() => backendConfig({ VITE_SUPABASE_URL: 'https://abc.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_abc' })).toThrow(/secret/);
  });

  it('offers Google and Apple only when switched on', () => {
    expect(oauthProviders({})).toEqual([]);
    expect(oauthProviders({ VITE_AUTH_PROVIDERS: 'google, apple, myspace' })).toEqual(['google', 'apple']);
  });
});

describe('error classification', () => {
  it('sorts server answers into retry, sign in, or final', () => {
    expect(classify(null, { ok: true })).toEqual({ kind: 'ok', data: { ok: true } });
    expect(classify({ code: '42501', message: 'not a member' }, null).kind).toBe('auth');
    expect(classify({ code: 'PGRST301', message: 'JWT expired' }, null).kind).toBe('auth');
    expect(classify({ code: '23505', message: 'idempotency key reused' }, null).kind).toBe('error');
    expect(classify({ code: '57014', message: 'statement timeout' }, null).kind).toBe('network');
    expect(classify({ code: '', message: 'TypeError: Failed to fetch' }, null).kind).toBe('network');
    expect(classify({ message: 'AbortError' }, null).kind).toBe('network');
  });
});
