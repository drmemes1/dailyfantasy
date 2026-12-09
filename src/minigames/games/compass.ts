// Magic compass (docs/MINIGAMES.md): "I spy something to the left that starts with B". A real place near the car when
// the map knows one (a park, a cafe…, and which side it is on), otherwise something you can see on most drives (a
// tree, a cloud). Spotting is for passengers. Content: Library type "spy" (the thing, how Juniper says it, a hint, and
// the kind of map place it matches, if any).
import type { Ctx, GameDef, Item, Level, Line, Nearby, Round } from '../engine';
import { list, own, pickOne, usable } from './common';

export const SPIES_PER_GAME = 3;
export const spyOk = (it: Item) => !!(it.data.say && it.data.hint && /^[a-z]/i.test(String(it.text)));
const side = (s?: string): Line => s === 'left' ? 'mg_side_left' : s === 'right' ? 'mg_side_right' : s === 'ahead' ? 'mg_side_ahead' : 'mg_side_outside';
export const letterLine = (word: string): Line => 'mg_letter_' + String(word).trim()[0].toLowerCase();

export const compass: GameDef<{ all: Item[]; used: Set<string>; first?: string }> = {
  id: 'compass', size: 'quick', title: 'Magic compass', art: '🧭',
  pick: ctx => { const all = usable(ctx, 'spy', spyOk); return all.length ? { all, used: new Set<string>() } : null; },
  from: (it, ctx) => ({ all: [it, ...ctx.items('spy').filter(x => x.id !== it.id)], used: new Set<string>(), first: it.id }),
  intro: () => ['mg_compass_intro', 'mg_spot_passengers'],
  round({ all, used, first }, player, ctx): Round | null {
    if (ctx.results.length >= SPIES_PER_GAME) return null;
    // a real place nearby first (never one already used), else something you see on most drives
    if (first && !used.has(first)) { const f = all.find(i => i.id === first); if (f) return spyRound(f, all, used, null, player?.level ?? 'easy', ctx); }
    const near = ctx.nearby().filter(n => all.some(i => i.data.kind === n.kind && !used.has(i.id)));
    const place = near.length ? pickOne(ctx.rand, near) : null;
    const pool = place ? all.filter(i => i.data.kind === place.kind && !used.has(i.id)) : all.filter(i => !i.data.kind && !used.has(i.id));
    if (!pool.length) return null;
    return spyRound(pickOne(ctx.rand, pool), all, used, place, player?.level ?? 'easy', ctx);
  },
  finish: () => 'mg_compass_end',
};

function spyRound(it: Item, all: Item[], used: Set<string>, place: Nearby | null, level: Level, ctx: Ctx): Round {
  used.add(it.id);
  const others = all.filter(o => o.id !== it.id && String(o.text)[0]?.toLowerCase() !== String(it.text)[0]?.toLowerCase());
  const decoy = others.length ? pickOne(ctx.rand, others) : null, said = own(it, '', it.data.say);
  return {
    level, mode: 'answer', listenMs: 9000,
    prompt: ['mg_compass_spy', side(place?.side), 'mg_compass_starts', letterLine(String(it.text))],
    expect: { answer: String(it.text), accept: list(it.accept) },
    hints: [own(it, '_h', it.data.hint)],
    reveal: said,
    choices: decoy ? { right: said, other: own(decoy, '', decoy.data.say) } : undefined,
  };
}
