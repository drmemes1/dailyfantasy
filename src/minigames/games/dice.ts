// Goblin's Dice (docs/MINIGAMES.md): Juniper rolls dice out loud, riders call the total before the goblin finishes
// counting on his fingers (about 6 seconds, no countdown on screen). Best of five. Numbers are made by code from the
// seeded generator, so a drive can be replayed; answers are accepted as words or digits (the on-device matcher spells
// digits out). The goblin is a good loser and a silly winner. Nobody loses: a miss is the goblin's silly win.
import type { GameDef, Level, Round } from '../engine';
import { numberWords } from '../../engine/voice/understand';

export type Roll = { dice: number[]; op: 'add' | 'sub' | 'mul'; total: number };
const n = (x: number) => 'mg_n_' + x;
const pick = <T,>(r: () => number, a: readonly T[]) => a[Math.floor(r() * a.length) % a.length];

/** Easy: two dice, add. Medium: three dice added, or two subtracted (big take away small). Hard: two dice multiplied. */
export function roll(level: Level, rand: () => number): Roll {
  const d = () => 1 + Math.floor(rand() * 6) % 6;
  if (level === 'easy') { const dice = [d(), d()]; return { dice, op: 'add', total: dice[0] + dice[1] }; }
  if (level === 'hard') { const dice = [d(), d()]; return { dice, op: 'mul', total: dice[0] * dice[1] }; }
  if (rand() < 0.5) { const dice = [d(), d(), d()]; return { dice, op: 'add', total: dice[0] + dice[1] + dice[2] }; }
  const a = d(), b = d(), dice = [Math.max(a, b), Math.min(a, b)];
  return { dice, op: 'sub', total: dice[0] - dice[1] };
}

/** A near miss for the two-choice fallback: one or two away, never below zero, never the total. */
export function decoy(total: number, rand: () => number): number {
  const step = rand() < 0.5 ? 1 : 2, up = total + step, down = total - step;
  return down >= 0 && rand() < 0.5 ? down : up;
}

export const ROUNDS = 5;

export const dice: GameDef<{ rounds: number }> = {
  id: 'dice', size: 'quick', title: "Goblin's dice", art: '🎲',
  pick: () => ({ rounds: ROUNDS }),
  intro: () => 'mg_dice_intro',
  round(item, player, ctx): Round | null {
    if (ctx.results.length >= item.rounds) return null;
    const level = player?.level ?? 'easy', r = roll(level, ctx.rand);
    const said: string[] = ['mg_dice_roll'];
    r.dice.forEach((x, i) => { if (i) said.push('mg_and'); said.push(n(x)); });
    said.push(r.op === 'add' ? 'mg_dice_add' : r.op === 'sub' ? 'mg_dice_sub' : 'mg_dice_mul');
    const other = decoy(r.total, ctx.rand);
    return {
      level, mode: 'answer', listenMs: 6000, quiet: 'reveal',   // quiet: the goblin finished counting and says it
      prompt: said,
      expect: { answer: numberWords(r.total), accept: [String(r.total)] },
      hints: [r.op === 'add' ? 'mg_dice_hint_add' : r.op === 'sub' ? 'mg_dice_hint_sub' : 'mg_dice_hint_mul'],
      reveal: ['mg_goblin_counts', n(r.total)],
      choices: { right: n(r.total), other: n(other) },
      yes: pick(ctx.rand, ['mg_goblin_lose_1', 'mg_goblin_lose_2', 'mg_goblin_lose_3']),
      no: pick(ctx.rand, ['mg_goblin_win_1', 'mg_goblin_win_2']),
      before: () => ctx.sound('rattle'),
    };
  },
  finish(_item, ctx) {
    const right = ctx.results.filter(r => r.outcome === 'right').length;
    return right * 2 >= ctx.results.length ? 'mg_goblin_end_you' : 'mg_goblin_end_him';
  },
};
