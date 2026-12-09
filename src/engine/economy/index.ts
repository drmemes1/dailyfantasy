// The economy engine: Stars, Groo's one currency, in an append-only ledger shaped like the future server ledger.
// (Stars were called Groo Gems before December 2026; the saved key and the event names still say "gems".)
//
// - The balance is always the sum of the ledger. Nothing stores a balance that a screen could change.
// - Every transaction has a reward key, and a key is applied once only: replaying a find, a reload or a double tap adds nothing.
// - Stars come from right answers, calm driving, discovery, duplicates, kindness and missions. Never from speed or
//   distance (RULES.md section 0). Wrong answers still get praise, never a star taken away.
// - Spending (prizes, garage upgrades, rides: shop.ts) never takes the balance below zero.
// Locally the ledger is in the saved-data store. With cloud sync (Phase 3, D2) a server function applies each transaction
// with the reward key unique per profile, and the browser only reflects it.
import type { EventBus } from '../events';
import type { Saved, SavedValue } from '../saved';

export type Tx = SavedValue<'gems'>[number];
export type Reason = Tx['reason'];
export type Result = { ok: true; tx: Tx; balance: number } | { ok: false; why: 'already' | 'not_enough' | 'bad'; balance: number };

/** How many stars each thing earns. Right answers, calm, kind and curious things only. */
export const STARS = { answer: 1, calm: 1, discovery: 5, duplicate: 2, kindness: 3 } as const;
/** @deprecated The old name, kept for code written before stars. */
export const GEMS = STARS;
const EARN: Reason[] = ['answer', 'calm', 'discovery', 'duplicate', 'mission', 'kindness'];

export interface Wallet {
  balance(profileId?: string): number;
  history(profileId?: string): Tx[];
  has(rewardKey: string): boolean;
  apply(t: { rewardKey: string; amount: number; reason: Reason; ref: string; profileId?: string }): Result;
  /** Things bought (refs of purchases), like 'ride:plane'. */
  bought(profileId?: string): string[];
}

export function createWallet(o: { bus: EventBus; saved: Saved; now: () => number }): Wallet {
  const ledger = () => o.saved.get('gems');
  const mine = (p: string) => ledger().filter(t => t.profileId === p);
  const balance = (p = 'family') => mine(p).reduce((s, t) => s + t.amount, 0);
  return {
    balance,
    history: (p = 'family') => mine(p),
    has: key => ledger().some(t => t.rewardKey === key),
    bought: (p = 'family') => mine(p).filter(t => t.reason === 'purchase').map(t => t.ref),
    apply({ rewardKey, amount, reason, ref, profileId = 'family' }) {
      const l = ledger(), now = balance(profileId);
      if (!rewardKey || !Number.isInteger(amount) || amount === 0) return { ok: false, why: 'bad', balance: now };
      if (EARN.includes(reason) ? amount < 0 : amount > 0) return { ok: false, why: 'bad', balance: now };
      if (l.some(t => t.rewardKey === rewardKey && t.profileId === profileId)) return { ok: false, why: 'already', balance: now };
      if (now + amount < 0) return { ok: false, why: 'not_enough', balance: now };
      const tx: Tx = { id: `tx${l.length + 1}`, rewardKey, profileId, amount, reason, ref, at: o.now() };
      if (!o.saved.set('gems', [...l, tx])) return { ok: false, why: 'bad', balance: now };
      o.bus.emit({ type: 'GEMS_CHANGED', rewardKey, amount, reason, balance: now + amount, at: tx.at });
      return { ok: true, tx, balance: now + amount };
    },
  };
}

/**
 * The earning rules: a star for a right answer and for a calm leg of the drive, stars for a new card, a card found
 * again and a kindness mission done. Returns a function that stops them.
 */
export function earnStars(bus: EventBus, wallet: Wallet): () => void {
  const a = bus.on('COLLECTIBLE_DISCOVERED', e => {
    wallet.apply({ rewardKey: 'gems:' + e.rewardKey, amount: e.duplicate ? STARS.duplicate : STARS.discovery, reason: e.duplicate ? 'duplicate' : 'discovery', ref: e.collectibleId });
  });
  const b = bus.on('KINDNESS_DONE', e => { wallet.apply({ rewardKey: 'gems:' + e.rewardKey, amount: STARS.kindness, reason: 'kindness', ref: 'kindness' }); });
  const c = bus.on('ANSWER_RIGHT', e => { wallet.apply({ rewardKey: 'star:' + e.rewardKey, amount: STARS.answer, reason: 'answer', ref: e.questionId }); });
  const d = bus.on('CALM_LEG', e => { wallet.apply({ rewardKey: 'star:' + e.rewardKey, amount: STARS.calm, reason: 'calm', ref: 'calm' }); });
  return () => { a(); b(); c(); d(); };
}
/** @deprecated The old name. */
export const earnGems = earnStars;
