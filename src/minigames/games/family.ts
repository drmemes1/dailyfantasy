import type { GameDef } from '../engine';
import { pickOne } from './common';

// Passengers play together. No microphone, winner detection, screen input or recorded answers.
export const hands: GameDef<string> = {
  id:'hands', size:'quick', title:'Hand challenge', art:'✌️',
  pick: ctx => pickOne(ctx.rand, ['rock','paper','scissors']),
  intro: () => 'mg_hands_intro',
  round: (move, _, ctx) => ctx.results.length ? null : {
    level:'easy', together:true, mode:'family', prompt:'mg_hands_pick', listenMs:3500,
    hints:[], reveal:'mg_hands_' + move,
  },
  finish: () => 'mg_hands_finish',
};

export const chat: GameDef<number> = {
  id:'chat', size:'quick', title:'Family question', art:'💬',
  pick: ctx => pickOne(ctx.rand,[1,2,3,4,5,6]),
  intro: () => 'mg_chat_intro',
  round: (n, _, ctx) => ctx.results.length ? null : {
    level:'easy', together:true, mode:'family', prompt:'mg_chat_q' + n, listenMs:15000,
    react:()=>({}), followUpMs:11000, hints:[], reveal:'mg_chat_more' + n,
  },
  finish: () => 'mg_chat_finish',
};
