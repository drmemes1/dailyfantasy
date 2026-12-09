// Rubber chicken (docs/MINIGAMES.md): the joke item. A silly noise and one line. No game, and still a small prize.
import type { GameDef } from '../engine';
import { pickOne } from './common';

export const CHICKEN_LINES = ['mg_chicken_1', 'mg_chicken_2', 'mg_chicken_3', 'mg_chicken_4', 'mg_chicken_5', 'mg_chicken_6'];

export const chicken: GameDef<{ line: string }> = {
  id: 'chicken', size: 'quick', title: 'Rubber chicken', art: '🐔',
  pick: ctx => ({ line: pickOne(ctx.rand, CHICKEN_LINES) }),
  intro: () => [{ sound: 'squeak' }, 'mg_chicken_intro'],
  round: () => null,
  finish: x => [{ sound: 'honk' }, x.line],
};
