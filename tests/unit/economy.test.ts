// The economy engine (F4b): the balance always equals the ledger, and a reward key never adds gems twice.
import { describe, expect, test } from 'vitest';
import { createBus, createSaved, createWallet, earnGems, GEMS, type GameEvent } from '../../src/engine';

function make(local: Storage | null = null) {
  const bus = createBus(), events: GameEvent[] = [];
  bus.onAny(e => events.push(e));
  const saved = createSaved({ idb: null, local });
  const wallet = createWallet({ bus, saved, now: () => 1000 });
  return { bus, saved, wallet, events };
}
const sum = (w: ReturnType<typeof make>['wallet']) => w.history().reduce((s, t) => s + t.amount, 0);

describe('the ledger', () => {
  test('the balance is the sum of the ledger', () => {
    const { wallet } = make();
    wallet.apply({ rewardKey: 'a', amount: 5, reason: 'discovery', ref: 'c-cow' });
    wallet.apply({ rewardKey: 'b', amount: 2, reason: 'duplicate', ref: 'c-cow' });
    wallet.apply({ rewardKey: 'c', amount: -4, reason: 'purchase', ref: 'ride:plane' });
    expect(wallet.balance()).toBe(3);
    expect(wallet.balance()).toBe(sum(wallet));
    expect(wallet.bought()).toEqual(['ride:plane']);
  });

  test('replaying a reward key never adds gems twice', () => {
    const { wallet, events } = make();
    expect(wallet.apply({ rewardKey: 'gems:card:s1:encounter:3', amount: 5, reason: 'discovery', ref: 'c-cow' }).ok).toBe(true);
    const again = wallet.apply({ rewardKey: 'gems:card:s1:encounter:3', amount: 5, reason: 'discovery', ref: 'c-cow' });
    expect(again).toMatchObject({ ok: false, why: 'already', balance: 5 });
    expect(events.filter(e => e.type === 'GEMS_CHANGED')).toHaveLength(1);
  });

  test('spending never goes below zero, and buying the same thing twice is refused', () => {
    const { wallet } = make();
    wallet.apply({ rewardKey: 'a', amount: 5, reason: 'discovery', ref: 'x' });
    expect(wallet.apply({ rewardKey: 'buy:ride:plane', amount: -20, reason: 'purchase', ref: 'ride:plane' })).toMatchObject({ ok: false, why: 'not_enough' });
    expect(wallet.apply({ rewardKey: 'buy:ride:atv', amount: -5, reason: 'purchase', ref: 'ride:atv' }).ok).toBe(true);
    wallet.apply({ rewardKey: 'b', amount: 5, reason: 'discovery', ref: 'y' });
    expect(wallet.apply({ rewardKey: 'buy:ride:atv', amount: -5, reason: 'purchase', ref: 'ride:atv' })).toMatchObject({ ok: false, why: 'already' });
    expect(wallet.balance()).toBe(5);
  });

  test('earning must add and spending must take away; no fractions, no zero', () => {
    const { wallet } = make();
    for (const t of [{ amount: -5, reason: 'discovery' }, { amount: 5, reason: 'purchase' }, { amount: 0, reason: 'kindness' }, { amount: 1.5, reason: 'kindness' }] as const)
      expect(wallet.apply({ rewardKey: 'k' + t.amount + t.reason, ref: 'r', ...t }).ok).toBe(false);
    expect(wallet.apply({ rewardKey: '', amount: 3, reason: 'kindness', ref: 'r' }).ok).toBe(false);
    expect(wallet.history()).toEqual([]);
  });

  test('a ledger that has been tampered with is dropped as a whole, not trusted', () => {
    const m = new Map<string, string>([['groo_gems', JSON.stringify([{ id: 'tx1', rewardKey: 'a', profileId: 'family', amount: 9999.5, reason: 'gift', ref: '', at: 0 }])]]);
    const local = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } } as unknown as Storage;
    expect(make(local).wallet.balance()).toBe(0);
  });

  test('each profile has its own balance', () => {
    const { wallet } = make();
    wallet.apply({ rewardKey: 'a', amount: 5, reason: 'discovery', ref: 'x', profileId: 'p1' });
    wallet.apply({ rewardKey: 'a', amount: 5, reason: 'discovery', ref: 'x', profileId: 'p2' });
    expect([wallet.balance('p1'), wallet.balance('p2'), wallet.balance()]).toEqual([5, 5, 0]);
  });
});

describe('earning', () => {
  test('gems for a new card, a card found again and kindness; each event once', () => {
    const { bus, wallet } = make();
    earnGems(bus, wallet);
    const card = (k: string, duplicate: boolean) => bus.emit({ type: 'COLLECTIBLE_DISCOVERED', collectibleId: 'c-cow', profileIds: [], rewardKey: k, duplicate, at: 1 });
    card('card:1', false); card('card:2', true); card('card:2', true);
    bus.emit({ type: 'KINDNESS_DONE', rewardKey: 'kind:1', at: 1 });
    bus.emit({ type: 'KINDNESS_DONE', rewardKey: 'kind:1', at: 1 });
    expect(wallet.balance()).toBe(GEMS.discovery + GEMS.duplicate + GEMS.kindness);
    expect(wallet.history().map(t => t.reason)).toEqual(['discovery', 'duplicate', 'kindness']);
  });

  test('nothing earns gems for driving: moving, stopping or finishing a treasure adds nothing', () => {
    const { bus, wallet } = make();
    earnGems(bus, wallet);
    bus.emit({ type: 'MOTION_CHANGED', state: 'moving', at: 1 });
    bus.emit({ type: 'LOCATION_UPDATED', usable: true, fix: null, moved: 3, hardStop: false, at: 1 });
    bus.emit({ type: 'CHALLENGE_COMPLETED', encounterId: 'e', kind: 'treasure', outcome: 'answered', at: 1 });
    expect(wallet.history()).toEqual([]);
  });
});
