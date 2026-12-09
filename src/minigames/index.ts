// Chest mini-games (docs/MINIGAMES.md): the games there are, and opening a chest. Built into surprises.js, so it loads
// only with the surprises flag, and a chest starts a game only with the chestGames flag on.
import { DEFAULT_CONFIG, pickGame, play, type Config, type GameDef, type Host, type Played, type Rarity } from './engine';
import { dice } from './games/dice';

export * from './engine';
export { sound, OWN_SOUNDS } from './sfx';

/** Every game. A new game is one definition added here plus its content: the engine does not change. */
export const GAMES: GameDef<any>[] = [dice];

/** Reads the config from content (content/minigames.json, or the Studio once it is published), over the defaults. */
export function configFrom(c: Partial<Config> | null | undefined): Config {
  return { ...DEFAULT_CONFIG, ...(c || {}), loot: { ...DEFAULT_CONFIG.loot, ...(c?.loot || {}) }, gems: { ...DEFAULT_CONFIG.gems, ...(c?.gems || {}) } };
}

/**
 * A chest opened: the loot table picks a game (never the last one again), and it is played to the end.
 * null when no game can be played (all off, or nothing to play); the chest then gives its usual prize.
 */
export async function openChest(h: Host, o: { rarity: Rarity; key: string; cfg?: Config; game?: string; item?: unknown }): Promise<Played | null> {
  const cfg = o.cfg ?? DEFAULT_CONFIG, saved = h.saved.get();
  const probe = (g: GameDef<any>) => g.pick({ rarity: o.rarity, rand: () => h.rand(), results: [], saved, sound: async () => {} }) != null;
  const game = o.game ? GAMES.find(g => g.id === o.game) ?? null : pickGame(o.rarity, GAMES, cfg, saved.last, () => h.rand(), probe);
  if (!game) return null;
  const item = o.item ?? game.pick({ rarity: o.rarity, rand: () => h.rand(), results: [], saved, sound: async () => {} });
  if (item == null) return null;
  return play(h, game, item, { rarity: o.rarity, key: o.key, cfg });
}
