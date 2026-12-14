// Chest mini-games (docs/MINIGAMES.md): the games there are, and opening a chest. Built into surprises.js, so it loads
// only with the surprises flag, and a chest starts a game only with the chestGames flag on.
import { ctxOf, DEFAULT_CONFIG, pickGame, play, type Config, type GameDef, type Host, type Item, type Played, type Rarity } from './engine';
import { dice } from './games/dice';
import { riddle } from './games/riddle';
import { echo } from './games/echo';
import { egg } from './games/egg';
import { tune } from './games/tune';
import { scrap } from './games/scrap';
import { compass } from './games/compass';
import { story } from './games/story';
import { potion } from './games/potion';
import { hands, chat } from './games/family';
import { adventures } from './games/adventures';
import { passengerGames } from './games/passengers';
import { chicken } from './games/chicken';

export * from './engine';
export { sound, notes, OWN_SOUNDS, parseNotes } from './sfx';

/** Every game. A new game is one definition added here plus its content: the engine does not change. */
export const GAMES: GameDef<any>[] = [dice, riddle, echo, egg, tune, scrap, compass, story, potion, chicken, hands, chat, ...passengerGames,...adventures];

/** Reads the config from content (content/minigames.json, or the Studio once it is published), over the defaults. */
export function configFrom(c: Partial<Config> | null | undefined): Config {
  return { ...DEFAULT_CONFIG, ...(c || {}), loot: { ...DEFAULT_CONFIG.loot, ...(c?.loot || {}) }, gems: { ...DEFAULT_CONFIG.gems, ...(c?.gems || {}) } };
}

/**
 * A chest opened: the loot table picks a game (never the last one again), and it is played to the end.
 * null when no game can be played (all off, or nothing to play); the chest then gives its usual prize.
 */
export async function openChest(h: Host, o: { rarity: Rarity; key: string; cfg?: Config; game?: string; item?: unknown; content?: Item }): Promise<Played | null> {
  const c = chooseChest(h, o);
  return c ? playChosen(h, c, o) : null;
}

/** What is in a chest: the game and its content, picked before the chest opens so the reveal can name it. */
export interface Chosen { game: GameDef<any>; item: unknown; name: string; art: string }
export function chooseChest(h: Host, o: { rarity: Rarity; cfg?: Config; game?: string; item?: unknown; content?: Item }): Chosen | null {
  const cfg = o.cfg ?? DEFAULT_CONFIG, saved = h.saved.get();
  const probe = (g: GameDef<any>) => g.pick(ctxOf(h, o.rarity, [], saved)) != null;
  const game = o.game ? GAMES.find(g => g.id === o.game) ?? null : pickGame(o.rarity, GAMES, cfg, saved.last, () => h.rand(), probe);
  if (!game) return null;
  const ctx = ctxOf(h, o.rarity, [], saved);
  const item = o.item ?? (o.content && game.from ? game.from(o.content, ctx) : null) ?? game.pick(ctx);
  if (item == null) return null;
  return { game, item, name: (passengerGames.includes(game)||adventures.some(g=>g.id===game.id)) ? game.title : revealName(game.title), art: game.art };
}
export function playChosen(h: Host, c: Chosen, o: { rarity: Rarity; key: string; cfg?: Config }): Promise<Played> {
  return play(h, c.game, c.item, { rarity: o.rarity, key: o.key, cfg: o.cfg ?? DEFAULT_CONFIG });
}
/** How the chest's reveal names what is inside: "Mystery egg" becomes "A Mystery Egg!", "Goblin's dice" "Goblin's Dice!". */
export function revealName(title: string): string {
  const t = title.trim().replace(/(^|\s)\w/g, ch => ch.toUpperCase());
  const article = /^[A-Z][a-z]*'s\b/.test(t) ? '' : /^[AEIOU]/.test(t) ? 'An ' : 'A ';
  return article + t + '!';
}
