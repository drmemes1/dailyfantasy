// The collection engine (step F4a): which cards can turn up here and now, which one does, and the family's card book.
//
// Cards are content (content/collectibles.json). Rarity is earned, never random odds:
//   common    turns up at one of its places (no places means anywhere);
//   uncommon  the same, once the family has 3 cards of that category;
//   rare      needs its unlock as well: night, every common card of its category, or a number of its category found.
// Which of the cards that can turn up is chosen with the seeded generator, so the same seed finds the same cards.
// A card found again is a duplicate: the book keeps one copy and counts the finds (gems for duplicates come in F4b).
// Every find has a reward key, so replaying one never counts it twice.
import type { EventBus } from '../events';
import type { Rng } from '../rng';
import type { Saved } from '../saved';

export type Category = 'wildlife' | 'fossil' | 'landmark';
export interface Card {
  id: string;
  category: Category;
  name: string;
  rarity: 'common' | 'uncommon' | 'rare' | 'legendary';
  /** Kinds of place it turns up at; empty means anywhere. */
  places: string[];
  /** Places where it turns up more often (still never at a place outside `places`). */
  often: string[];
  unlock: { night?: boolean; allCommon?: boolean; found?: number };
  icon: string;
  hint: string;
}
/** What is around the car now: the kinds of place (the area and any landmarks close by), and whether it is night. */
export interface Where { places: string[]; night: boolean }
export interface Find { card: Card; duplicate: boolean; finds: number; rewardKey: string }

export const UNCOMMON_AFTER = 3;

export interface Collection {
  cards(): Card[];
  owned(): Record<string, { first: string; finds: number }>;
  has(id: string): boolean;
  /** Can this card turn up at all yet (rarity and unlocks), wherever the car is? */
  unlocked(card: Card, night: boolean): boolean;
  /** Every card that can turn up here and now. */
  eligible(where: Where): Card[];
  /** Picks one of the eligible cards with the seeded generator, new ones more often. Null when none can turn up. */
  choose(where: Where): Card | null;
  /** Puts the card in the book. Null if this reward key was already counted, or the card is unknown. */
  discover(cardId: string, rewardKey: string, profileIds?: string[]): Find | null;
  /** Cards owned and in all, per category. */
  progress(): Record<Category, { owned: number; total: number }>;
}

/** Night is from 7 in the evening to 6 in the morning, on the device's clock. */
export const isNight = (at: number) => { const h = new Date(at).getHours(); return h >= 19 || h < 6; };

export function createCollection(o: { bus: EventBus; saved: Saved; rng: Rng; cards: Card[]; now: () => number }): Collection {
  const all = o.cards.slice();
  let latest = "";
  const byId = new Map(all.map(c => [c.id, c]));
  const book = () => o.saved.get('collection');
  const ownedIn = (cat: Category) => { const b = book().owned; return all.filter(c => c.category === cat && b[c.id]).length; };

  function unlocked(c: Card, night: boolean) {
    if (c.rarity !== 'common' && ownedIn(c.category) < UNCOMMON_AFTER) return false;
    const u = c.unlock || {};
    if (u.night && !night) return false;
    if (u.found && ownedIn(c.category) < u.found) return false;
    if (u.allCommon) {
      const b = book().owned;
      if (!all.every(x => x.category !== c.category || x.rarity !== 'common' || b[x.id])) return false;
    }
    return true;
  }
  const at = (c: Card, w: Where) => !c.places.length || c.places.some(p => w.places.includes(p));
  const eligible = (w: Where) => all.filter(c => at(c, w) && unlocked(c, w.night));

  return {
    cards: () => all.slice(),
    owned: () => book().owned,
    has: id => !!book().owned[id],
    unlocked,
    eligible,
    choose(w) {
      const pool = eligible(w);
      if (!pool.length) return null;
      // First complete the local set. On return visits rotate through the
      // least-seen cards, without immediately repeating the last discovery.
      const b = book().owned;
      const choices = pool.length>1 ? pool.filter(c=>c.id!==latest) : pool;
      const least = Math.min(...choices.map(c=>b[c.id]?.finds??0));
      const list = choices.filter(c=>(b[c.id]?.finds??0)===least);
      const weight = (c: Card) => c.often.some(p => w.places.includes(p)) ? 2 : 1;
      let r = o.rng.next() * list.reduce((s, c) => s + weight(c), 0);
      for (const c of list) { r -= weight(c); if (r < 0) return c; }
      return list[list.length - 1];
    },
    discover(cardId, rewardKey, profileIds = []) {
      const card = byId.get(cardId), b = book();
      if (!card || b.keys.includes(rewardKey)) return null;
      const prev = b.owned[cardId];
      const finds = (prev?.finds || 0) + 1;
      b.owned[cardId] = { first: prev?.first || new Date(o.now()).toISOString().slice(0, 10), finds };
      b.keys = [...b.keys, rewardKey].slice(-1000);
      o.saved.set('collection', b);
      latest=cardId;
      o.bus.emit({ type: 'COLLECTIBLE_DISCOVERED', collectibleId: cardId, profileIds, rewardKey, duplicate: !!prev, at: o.now() });
      return { card, duplicate: !!prev, finds, rewardKey };
    },
    progress() {
      const out = {} as Record<Category, { owned: number; total: number }>;
      for (const c of all) {
        const p = out[c.category] || (out[c.category] = { owned: 0, total: 0 });
        p.total++; if (book().owned[c.id]) p.owned++;
      }
      return out;
    },
  };
}

/** Turns collectible content items (from the content bundle) into cards. */
export function cardsFrom(items: { id: string; type: string; text: string; rarity: string | null; data: Record<string, unknown> }[]): Card[] {
  return items.filter(i => i.type === 'collectible').map(i => {
    const d = i.data as { category: Category; places?: string[]; often?: string[]; unlock?: Card['unlock']; icon?: string; hint?: string };
    return { id: i.id, category: d.category, name: i.text, rarity: (i.rarity || 'common') as Card['rarity'], places: d.places || [],
      often: d.often || [], unlock: d.unlock || {}, icon: d.icon || '', hint: d.hint || '' };
  });
}
