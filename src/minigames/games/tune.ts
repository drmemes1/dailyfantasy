// Music Box (docs/MINIGAMES.md): it plays the first few notes of a tune, then more on each miss, up to three more.
// Tunes are public-domain nursery rhymes and folk songs, played as simple notes made in the browser from note data:
// no recordings and no copyrighted songs. Content: Library type "tune" (title, accepted titles, notes, level).
import type { GameDef, Item, Round } from '../engine';
import { parseNotes } from '../sfx';
import { forLevel, list, own, pickOne, usable } from './common';

export const TUNES_PER_GAME = 2;
/** How many notes each listen plays: a few, then more on each miss (three more reveals), the last the whole tune. */
export const stages = (n: number) => [Math.min(4, n), Math.min(7, n), Math.min(11, n), n];
export const tuneOk = (it: Item) => !!it.data.say && (parseNotes(String(it.data.notes ?? ''))?.length ?? 0) >= 6;

export const tune: GameDef<{ all: Item[]; used: Set<string>; first?: string }> = {
  id: 'tune', size: 'big', title: 'Music box', art: '🎶',
  pick: ctx => { const all = usable(ctx, 'tune', tuneOk); return all.length ? { all, used: new Set<string>() } : null; },
  from: (it, ctx) => ({ all: [it, ...ctx.items(it.type).filter(x => x.id !== it.id)], used: new Set<string>(), first: it.id }),
  intro: () => 'mg_tune_intro',
  round({ all, used, first }, player, ctx): Round | null {
    if (ctx.results.length >= TUNES_PER_GAME) return null;
    const level = player?.level ?? 'easy';
    const it = (first && !used.has(first) ? all.find(i => i.id === first) : null) ?? forLevel(all.filter(i => !used.has(i.id)), level, ctx.rand);   // never the same one twice: fewer rounds instead
    if (!it) return null;
    used.add(it.id);
    const seq = String(it.data.notes), n = parseNotes(seq)!.length, upTo = stages(n), bpm = Number(it.data.bpm) || 110;
    let stage = 0;
    const others = all.filter(o => o.id !== it.id), decoy = others.length ? pickOne(ctx.rand, others) : null;
    const title = own(it, '', it.data.say);
    return {
      level, mode: 'answer', listenMs: 7000,
      before: () => ctx.notes(seq, upTo[stage], bpm),
      prompt: 'mg_tune_what',
      expect: { answer: String(it.text), accept: list(it.accept) },
      hints: ['mg_tune_more', 'mg_tune_more_2', 'mg_tune_last'],
      afterHint: async step => { stage = Math.min(step, upTo.length - 1); await ctx.notes(seq, upTo[stage], bpm); },
      reveal: title,
      choices: decoy ? { right: title, other: own(decoy, '', decoy.data.say) } : undefined,
      yes: ['mg_tune_yes', title],
    };
  },
  finish: () => 'mg_tune_end',
};
