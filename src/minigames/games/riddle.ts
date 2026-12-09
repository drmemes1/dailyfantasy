// Locked Box (docs/MINIGAMES.md): Juniper reads a riddle. After each miss a hint makes it easier, and the third
// nearly gives it away. The box opens either way. Content: Library type "riddle" (riddle, answer, accepted answers,
// three hints, level).
import type { GameDef, Item, Round } from '../engine';
import { forLevel, list, own, pickOne, usable } from './common';

export const RIDDLES_PER_GAME = 2;
export const riddleOk = (it: Item) => !!(it.data.say && it.answer && list(it.data.hints).length === 3);

export const riddle: GameDef<{ all: Item[]; used: Set<string>; first?: string }> = {
  id: 'riddle', size: 'quick', title: 'Locked box', art: '🔒',
  pick: ctx => { const all = usable(ctx, 'riddle', riddleOk); return all.length ? { all, used: new Set<string>() } : null; },
  from: (it, ctx) => ({ all: [it, ...ctx.items(it.type).filter(x => x.id !== it.id)], used: new Set<string>(), first: it.id }),
  intro: () => 'mg_riddle_intro',
  round({ all, used, first }, player, ctx): Round | null {
    if (ctx.results.length >= RIDDLES_PER_GAME) return null;
    const level = player?.level ?? 'easy';
    const it = (first && !used.has(first) ? all.find(i => i.id === first) : null) ?? forLevel(all.filter(i => !used.has(i.id)), level, ctx.rand);   // never the same one twice: fewer rounds instead
    if (!it) return null;
    used.add(it.id);
    const others = all.filter(o => o.id !== it.id && String(o.answer).toLowerCase() !== String(it.answer).toLowerCase());
    const decoy = others.length ? pickOne(ctx.rand, others) : null;
    const answer = own(it, '_a', it.answer);
    return {
      level, mode: 'answer', listenMs: 8000,
      prompt: own(it, '', it.data.say),
      expect: { answer: String(it.answer), accept: list(it.accept) },
      hints: list(it.data.hints).map((h, i) => own(it, `_h${i + 1}`, h)),
      reveal: answer,
      choices: decoy ? { right: answer, other: own(decoy, '_a', decoy.answer) } : undefined,
      yes: [pickOne(ctx.rand, ['mg_right_1', 'mg_right_2', 'mg_right_3']), 'mg_box_opens'],
      no: 'mg_box_opens_anyway',
    };
  },
  finish: () => 'mg_riddle_end',
};
