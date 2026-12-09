// Story stone (docs/MINIGAMES.md): Juniper starts a story, each rider adds a bit, and she wraps it up. Any sound counts
// as a bit (the words are never needed, kept or sent); when someone is quiet Juniper adds a silly bit herself.
// Nothing is stored. Content: Library type "story" (the opening and the ending).
import type { GameDef, Item, Round } from '../engine';
import { own, pickOne, usable } from './common';

export const STORY_TURNS = 3;
export const storyOk = (it: Item) => !!(it.data.say && it.data.ending);

export const story: GameDef<Item> = {
  id: 'story', size: 'quick', title: 'Story stone', art: '🪨',
  pick: ctx => { const all = usable(ctx, 'story', storyOk); return all.length ? pickOne(ctx.rand, all) : null; },
  from: it => storyOk(it) ? it : null,
  intro: it => ['mg_story_intro', own(it, '', it.data.say)],
  round(_it, player, ctx): Round | null {
    if (ctx.results.length >= STORY_TURNS) return null;
    return {
      level: player?.level ?? 'easy', mode: 'noise', listenMs: 12_000,
      prompt: ctx.results.length ? 'mg_story_next' : 'mg_story_first',
      hints: [], reveal: pickOne(ctx.rand, ['mg_story_bit_1', 'mg_story_bit_2', 'mg_story_bit_3', 'mg_story_bit_4']), plain: true,
      yes: pickOne(ctx.rand, ['mg_story_yes_1', 'mg_story_yes_2', 'mg_story_yes_3']),
    };
  },
  finish: it => ['mg_story_wrap', own(it, '_end', it.data.ending), 'mg_story_end'],
};
