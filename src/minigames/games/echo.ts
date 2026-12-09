// Echo Shell (docs/MINIGAMES.md): Juniper plays a few sounds and names them; the rider says them back in order. It
// starts at two and grows by one each round, up to five for easy riders, six for medium and seven for hard. A miss
// plays it once more. Content: Library type "soundpack" (a themed pack: each sound and its name, "moo=cow").
import type { GameDef, Item, Level, Line, Round } from '../engine';
import { PACK_SOUNDS } from '../../content/chests';
import { own, pickOne, usable, list } from './common';

export const MAX_LEN: Record<Level, number> = { easy: 5, medium: 6, hard: 7 };
export const ECHO_ROUNDS = 4;
/** A pack's sounds: [sound, name] pairs ("moo=cow"), only sounds the device can make. */
export const packSounds = (it: Item) => list(it.data.sounds).map((x, i) => { const [sound, name] = x.split('=').map(y => y.trim()); return { sound, name, clip: `_${i + 1}` }; })
  .filter(s => s.name && (PACK_SOUNDS as readonly string[]).includes(s.sound));
export const packOk = (it: Item) => !!it.data.say && packSounds(it).length >= 3;

/** The sequence for a round: `len` sounds from the pack, never the same one three times in a row. */
export function sequence(n: number, len: number, rand: () => number): number[] {
  const out: number[] = [];
  while (out.length < len) {
    const i = Math.floor(rand() * n) % n;
    if (out.length >= 2 && out[out.length - 1] === i && out[out.length - 2] === i) continue;
    out.push(i);
  }
  return out;
}
/** The two-choice fallback's other choice: the same sounds with two neighbours swapped (or one changed). */
export function shuffled(seq: number[], n: number, rand: () => number): number[] {
  const out = seq.slice();
  for (let k = 0; k < 6; k++) {
    const i = Math.floor(rand() * (out.length - 1));
    if (out[i] !== out[i + 1]) { [out[i], out[i + 1]] = [out[i + 1], out[i]]; return out; }
  }
  out[out.length - 1] = (out[out.length - 1] + 1) % n;
  return out;
}

export const echo: GameDef<Item> = {
  id: 'echo', size: 'quick', title: 'Echo shell', art: '🐚',
  pick: ctx => { const all = usable(ctx, 'soundpack', packOk); return all.length ? pickOne(ctx.rand, all) : null; },
  from: it => packOk(it) ? it : null,
  intro: it => ['mg_echo_intro', own(it, '', it.data.say)],
  round(it, player, ctx): Round | null {
    if (ctx.results.length >= ECHO_ROUNDS) return null;
    const level = player?.level ?? 'easy', sounds = packSounds(it);
    const len = Math.min(MAX_LEN[level], 2 + ctx.results.length);
    const seq = sequence(sounds.length, len, ctx.rand);
    const name = (i: number): Line => own(it, sounds[i].clip, sounds[i].name);
    const names = seq.map(name);
    return {
      level, mode: 'answer', listenMs: 4000 + len * 1200, retry: 'replay',
      before: async () => { for (const i of seq) { await ctx.sound(sounds[i].sound); } },
      prompt: ['mg_echo_listen', ...names, 'mg_echo_your_go'],
      expect: { answer: seq.map(i => sounds[i].name).join(' '), accept: [seq.map(i => sounds[i].name).join(' then '), seq.map(i => sounds[i].name).join(' and ')] },
      hints: [['mg_echo_first', names[0]]],
      reveal: names,
      choices: { right: names, other: shuffled(seq, sounds.length, ctx.rand).map(name) },
    };
  },
  finish: () => 'mg_echo_end',
};
