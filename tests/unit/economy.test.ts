// The economy engine (F4b): the balance always equals the ledger, and a reward key never adds gems twice.
import { describe, expect, test } from 'vitest';
import { createBus, createSaved, createWallet, earnGems, earnStars, GEMS, STARS, type GameEvent } from '../../src/engine';
import { createShop } from '../../src/engine/economy/shop';
import { convertOldScore } from '../../src/engine/economy/convert';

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

describe('stars', () => {
  test('a right answer earns one star, once; a calm leg earns the driver one', () => {
    const { bus, wallet } = make();
    earnStars(bus, wallet);
    bus.emit({ type: 'ANSWER_RIGHT', rewardKey: 'answer:e1', questionId: '12', at: 1 });
    bus.emit({ type: 'ANSWER_RIGHT', rewardKey: 'answer:e1', questionId: '12', at: 1 });
    bus.emit({ type: 'CALM_LEG', rewardKey: 'calm:e1', at: 1 });
    expect(wallet.balance()).toBe(STARS.answer + STARS.calm);
    expect(wallet.history().map(t => [t.reason, t.ref])).toEqual([['answer', '12'], ['calm', 'calm']]);
  });

  test('stars and gems are the same currency (the old names still work)', () => {
    expect(GEMS).toBe(STARS);
    expect(earnGems).toBe(earnStars);
  });
});

describe('the star shop', () => {
  const items = () => [
    { id: 'sedan', kind: 'ride' as const, name: 'Sedan', price: 0 },
    { id: 'atv', kind: 'ride' as const, name: 'ATV', price: 5 },
    { id: 'horn', kind: 'upgrade' as const, name: 'Silly horn', price: 3 },
    { id: 'sticker', kind: 'prize' as const, name: 'Sticker', price: 2, status: 'soon' as const },
  ];
  test('buys once with the reward key buy:<kind>:<id>, and owning is what the ledger says', () => {
    const { wallet } = make();
    const shop = createShop({ wallet, items });
    wallet.apply({ rewardKey: 'a', amount: 6, reason: 'answer', ref: 'q1' });
    expect(shop.owns('ride', 'sedan')).toBe(true);   // free
    expect(shop.owns('ride', 'atv')).toBe(false);
    expect(shop.buy('ride', 'atv').ok).toBe(true);
    expect(shop.buy('ride', 'atv')).toMatchObject({ ok: false, why: 'already' });
    expect(shop.owns('ride', 'atv')).toBe(true);
    expect(wallet.history().slice(-1)[0]).toMatchObject({ rewardKey: 'buy:ride:atv', amount: -5, reason: 'purchase', ref: 'ride:atv' });
    expect(shop.canAfford('upgrade', 'horn')).toBe(false);
    expect(shop.buy('upgrade', 'horn')).toMatchObject({ ok: false, why: 'not_enough', balance: 1 });
    expect(shop.items('upgrade').map(i => i.id)).toEqual(['horn']);
  });
  test('an unknown item or one that is coming soon cannot be bought', () => {
    const { wallet } = make();
    const shop = createShop({ wallet, items });
    wallet.apply({ rewardKey: 'a', amount: 9, reason: 'answer', ref: 'q1' });
    expect(shop.buy('prize', 'sticker')).toMatchObject({ ok: false, why: 'soon' });
    expect(shop.buy('prize', 'nope')).toMatchObject({ ok: false, why: 'unknown' });
    expect(wallet.balance()).toBe(9);
  });
});

describe('the move from hearts to stars (convert.js)', () => {
  test('old hearts and calm points become stars once, and the old counts are cleared', () => {
    const { wallet, saved } = make();
    saved.set('score', { calm: 4, hearts: 2, spots: 9 });
    expect(convertOldScore(wallet, saved)).toBe(10);
    expect(wallet.history().map(t => [t.rewardKey, t.amount, t.reason])).toEqual([['convert:hearts', 6, 'kindness'], ['convert:calm', 4, 'calm']]);
    expect(saved.get('score')).toEqual({ calm: 0, hearts: 0, spots: 9 });
    saved.set('score', { calm: 4, hearts: 2, spots: 9 });   // even if the counts came back, the reward keys stop a second count
    expect(convertOldScore(wallet, saved)).toBe(0);
    expect(wallet.balance()).toBe(10);
  });
});
