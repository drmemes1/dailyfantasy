// The Studio's Mini-games page (docs/MINIGAMES.md, stage 3): which chest games are on, which chest rarities drop each
// one and how often, and the gems. Saved as the minigames.config setting (versions, notes and rollback like every
// setting; the database checks it), which the build reads with GROO_CONTENT_SOURCE=published. Also shows how much
// content each game has, live and waiting for review, and the Simulator's "Open a chest" panel.
import fileGames from '../../content/minigames.json';
import { can } from './api';
import type { Row } from './api';
import type { Ctx } from './catalog';
import { card, empty, h, succeeded, table, toast } from './ui';

export const KEY = 'minigames.config';
export const RARITIES = ['common', 'rare', 'golden'] as const;
type Rarity = (typeof RARITIES)[number];
export interface MiniConfig {
  enabled?: Record<string, boolean>;
  loot: Record<Rarity, Record<string, number>>;
  gems: Record<Rarity, { all: number; none: number }>;
  duplicateGems?: number;
  setBonus?: number;
}

/** Every game, what it plays and its content type in the Library (null: made by code, or no content). */
export const GAMES: Array<{ id: string; name: string; art: string; size: 'quick' | 'big'; type: string | null; about: string }> = [
  { id: 'dice', name: "Goblin's dice", art: '🎲', size: 'quick', type: null, about: 'Quick maths, numbers made by code. Best of five.' },
  { id: 'riddle', name: 'Locked box', art: '🔒', size: 'quick', type: 'riddle', about: 'A riddle with three hints, each easier.' },
  { id: 'echo', name: 'Echo shell', art: '🐚', size: 'quick', type: 'soundpack', about: 'Repeat a growing sequence of sounds.' },
  { id: 'egg', name: 'Mystery egg', art: '🥚', size: 'big', type: 'egg', about: 'Everyone hums to hatch a creature for a set of five.' },
  { id: 'tune', name: 'Music box', art: '🎶', size: 'big', type: 'tune', about: 'Name a public-domain tune from its first notes.' },
  { id: 'scrap', name: 'Map scrap', art: '🗺️', size: 'quick', type: 'scrap', about: 'Three things for passengers to spot. Three scraps make a map.' },
  { id: 'compass', name: 'Magic compass', art: '🧭', size: 'quick', type: 'spy', about: 'I spy, using real places near the car when the map knows them.' },
  { id: 'story', name: 'Story stone', art: '🪨', size: 'quick', type: 'story', about: 'Juniper starts a story, everyone adds a bit. Nothing is kept.' },
  { id: 'potion', name: 'Potion bottle', art: '🧪', size: 'quick', type: 'potion', about: 'A would-you-rather that changes the car on the map for a mile.' },
  { id: 'hands', name: 'Hand challenge', art: '✌️', size: 'quick', type: null, about: 'Passengers play rock, paper, scissors with Juniper. No microphone.' },
  { id: 'chat', name: 'Family question', art: '💬', size: 'quick', type: null, about: 'A conversation starter and a follow-up. No answers recorded.' },
  { id: 'box', name: "What's in the Box?", art: '📦', size: 'quick', type: null, about: "Three clues, one mystery. Guess together!" },
  { id: 'sound', name: "Guess That Sound", art: '🎧', size: 'quick', type: null, about: "Listen closely. What made that sound?" },
  { id: 'fact', name: "Fact or Fiction?", art: '🔎', size: 'quick', type: null, about: "Vote together. Fact or fiction?" },
  { id: 'teams', name: "Kids vs. Grown-Ups", art: '🏆', size: 'quick', type: null, about: "Two passenger teams, one topic. Help each other out!" },
  { id: 'rather', name: "Would You Rather?", art: '🪐', size: 'quick', type: null, about: "Pick a side and tell us why!" },
  { id: 'bingo', name: "Real-World Bingo", art: '👀', size: 'quick', type: null, about: "Passengers, spot three things together. Call bingo for a full row!" },
  { id: 'alien', name: "Explain It to an Alien", art: '👽', size: 'quick', type: null, about: "Greetings, Earthlings! Please teach me your ways." },
  { id: 'finish', name: "Finish the Story", art: '📖', size: 'quick', type: null, about: "Take turns adding to our story." },
  { id: 'mystery', name: "The Missing Treasure", art: '🧭', size: 'quick', type: null, about: "A make-believe treasure map! Solve one clue each time." },
  { id: 'guardian', name: "Guardian Challenge", art: '🌲', size: 'quick', type: null, about: "Help Moss, the forest guardian, wake a sleeping grove." },
  { id: 'twenty', name: "Twenty Questions", art: '❓', size: 'quick', type: null, about: "Ask yes or no questions about my secret. Ask for a hint anytime." },
  { id: 'invent', name: "Invent Something", art: '⚙️', size: 'quick', type: null, about: "Welcome to the invention workshop! Design together." },
  { id: 'chicken', name: 'Rubber chicken', art: '🐔', size: 'quick', type: null, about: 'A silly noise and one line. No game.' },
];

/** The same rules the database and the build use: weights 0 to 10, gems whole numbers, a miss always gets a gem. */
export function configProblems(c: MiniConfig): string[] {
  const out: string[] = [];
  for (const r of RARITIES) {
    for (const [g, w] of Object.entries(c.loot[r] ?? {})) if (!(typeof w === 'number' && w >= 0 && w <= 10)) out.push(`${r} chest: ${g} needs a weight from 0 to 10`);
    const gm = c.gems[r];
    if (!gm || !Number.isInteger(gm.all) || !Number.isInteger(gm.none) || gm.none < 1 || gm.none > gm.all || gm.all > 30) out.push(`${r} chest: gems need whole numbers, at least 1 for no right answers, and at most 30`);
    if (!Object.values(c.loot[r] ?? {}).some(w => w > 0)) out.push(`${r} chest: no game can drop, so it gives its usual prize`);
  }
  if (!(Number.isInteger(c.duplicateGems ?? 3) && (c.duplicateGems ?? 3) >= 0 && (c.duplicateGems ?? 3) <= 20)) out.push('a duplicate gives 0 to 20 gems');
  if (!(Number.isInteger(c.setBonus ?? 10) && (c.setBonus ?? 10) >= 0 && (c.setBonus ?? 10) <= 50)) out.push('a finished set gives 0 to 50 gems');
  return out;
}

/** How likely each game is from a chest of this rarity, among the games that are on (as the game picks them). */
export function chances(c: MiniConfig, r: Rarity): Record<string, number> {
  const on = Object.entries(c.loot[r] ?? {}).filter(([g, w]) => w > 0 && c.enabled?.[g] !== false);
  const total = on.reduce((s, [, w]) => s + w, 0);
  return Object.fromEntries(on.map(([g, w]) => [g, total ? w / total : 0]));
}

export async function minigamesPage(ctx: Ctx) {
  const entry = (await ctx.api.config()).find(c => c.key === KEY);
  if (!entry) return h('div', {}, card('Mini-games', empty('This database has no minigames.config setting yet. Apply the migration supabase/migrations/…_minigames.sql.')));
  const manage = can(ctx.perms, 'config.manage');
  const cfg: MiniConfig = structuredClone(entry.value as MiniConfig);
  cfg.enabled ??= {};
  // Match tools/build_content.py for settings saved before these games shipped.
  const defaults: MiniConfig = fileGames.config;
  for(const game of ['hands','chat','box','sound','fact','teams','rather','alien','bingo','mystery','guardian','invent','finish','twenty']){
    if(game in cfg.enabled || RARITIES.some(r=>game in (cfg.loot[r]??{})))continue;
    cfg.enabled[game]=true;
    for(const r of RARITIES)if(defaults.loot[r][game]) (cfg.loot[r]??={})[game]=defaults.loot[r][game];
  }
  const items = await ctx.api.list('content_items', { limit: 5000 }).catch(() => [] as Row[]);
  const count = (type: string | null) => {
    if (!type) return null;
    const of = items.filter(r => r.type === type);
    return { live: of.filter(r => r.status === 'published').length, review: of.filter(r => r.status === 'review' || r.status === 'approved' || r.status === 'draft').length };
  };

  const out = h('div', {});
  const draw = () => {
    const bad = configProblems(cfg);
    const num = (v: number, set: (n: number) => void, max: number, label: string) => {
      const i = h('input', { type: 'number', min: '0', max: String(max), step: '1', value: String(v ?? 0), class: 'num', 'aria-label': label, disabled: !manage });
      i.onchange = () => { set(Number(i.value)); draw(); };
      return i;
    };
    const games = table([
      { label: 'Game', cell: g => h('div', {}, h('strong', {}, `${g.art} ${g.name}`), h('div', { class: 'muted small' }, g.about)) },
      { label: 'On', cell: g => { const b = h('input', { type: 'checkbox', checked: cfg.enabled![g.id] !== false, disabled: !manage, 'aria-label': `${g.name} on` }); b.onchange = () => { cfg.enabled![g.id] = b.checked; draw(); }; return b; } },
      ...RARITIES.map(r => ({ label: `${r[0].toUpperCase()}${r.slice(1)} chest`, cell: (g: (typeof GAMES)[number]) => {
        const p = chances(cfg, r)[g.id];
        return h('div', {}, num(cfg.loot[r]?.[g.id] ?? 0, n => { (cfg.loot[r] ??= {})[g.id] = n; if (!n) delete cfg.loot[r][g.id]; }, 10, `${g.name} weight in a ${r} chest`),
          h('div', { class: 'muted small' }, p ? `${Math.round(p * 100)}%` : 'never'));
      } })),
      { label: 'Content', cell: g => { const n = count(g.type); return n == null ? h('span', { class: 'muted' }, 'made by code') :
        h('a', { href: `#/library/${g.type}` }, `${n.live} live`, n.review ? ` · ${n.review} to review` : '', !n.live ? h('div', { class: 'bad small' }, 'Nothing live: this game is skipped') : null); } },
    ], GAMES);
    const gems = table([
      { label: 'Chest', cell: (r: Rarity) => h('strong', {}, `${r[0].toUpperCase()}${r.slice(1)}`) },
      { label: 'Every answer right', cell: r => num(cfg.gems[r]?.all, n => { cfg.gems[r] = { ...cfg.gems[r], all: n }; }, 30, `${r} gems for all right`) },
      { label: 'No right answers (still a prize)', cell: r => num(cfg.gems[r]?.none, n => { cfg.gems[r] = { ...cfg.gems[r], none: n }; }, 30, `${r} gems for none right`) },
    ], [...RARITIES]);
    const extra = h('div', { class: 'toolbar' },
      h('label', {}, 'A duplicate creature or scrap gives ', num(cfg.duplicateGems ?? 3, n => { cfg.duplicateGems = n; }, 20, 'gems for a duplicate'), ' gems'),
      h('label', {}, 'A finished set gives ', num(cfg.setBonus ?? 10, n => { cfg.setBonus = n; }, 50, 'gems for a finished set'), ' bonus gems'));
    const note = h('input', { placeholder: 'Why (kept in the history)', 'aria-label': 'Note', class: 'grow' });
    const save = h('button', { class: 'primary', disabled: !manage || bad.some(b => !b.includes('usual prize')) }, 'Save');
    save.onclick = async () => {
      if (note.value.trim().length < 5) { toast('Add a short note saying why', true); return; }
      if (await succeeded(() => ctx.api.setConfig(KEY, cfg, note.value.trim()), 'Saved. The next build uses it.')) { note.value = ''; }
    };
    out.replaceChildren(
      h('p', { class: 'intro' }, 'Chest mini-games are played hands-free by passengers, take under two minutes, and nobody can lose. A chest picks a game by these weights, never the same game twice in a row, and skips games with nothing live. Rewards never depend on speed. Changes reach the car with the next build; the chestGames flag turns the games on.'),
      card('Games and chests', games),
      card('Gems', h('p', { class: 'muted' }, 'Shared out by right answers, between the two numbers. A miss still gets the smaller one.'), gems, extra),
      card('Save', bad.length ? h('ul', { class: 'bad' }, ...bad.map(b => h('li', {}, b))) : null,
        manage ? h('div', { class: 'toolbar' }, note, save) : h('p', { class: 'muted' }, 'You can see these settings but not change them.'),
        h('p', { class: 'muted small' }, `Version ${entry.version ?? 'default'}. History and rollback are in Settings, Configuration (${KEY}).`)));
  };
  draw();
  return out;
}

/** The Simulator's "Open a chest" panel: any game with any Library item (even one in review), and how the riders answer. */
export function chestPanel(ctx: Ctx, open: (o: { rarity: Rarity; game: string; item?: Row; answers: string; pool?: Row[] }) => boolean) {
  const game = h('select', { 'aria-label': 'Game' }, ...GAMES.map(g => h('option', { value: g.id }, `${g.art} ${g.name}`)));
  const item = h('select', { 'aria-label': 'Item' });
  const rarity = h('select', { 'aria-label': 'Chest' }, ...RARITIES.map(r => h('option', { value: r }, `${r} chest`)));
  const answers = h('select', { 'aria-label': 'Riders' },
    h('option', { value: 'right' }, 'Riders answer right'), h('option', { value: 'wrong' }, 'Riders answer wrong'),
    h('option', { value: 'quiet' }, 'Riders stay quiet'), h('option', { value: 'fallback' }, 'Words can\'t be understood (two choices)'));
  let rows: Row[] = [];
  const fill = () => {
    const g = GAMES.find(x => x.id === game.value)!;
    const of = g.type ? rows.filter(r => r.type === g.type && r.status !== 'archived') : [];
    item.replaceChildren(...(g.type ? of.map(r => h('option', { value: r.id }, `${String(r.data?.card ?? r.id).slice(0, 60)}${r.status === 'published' ? '' : ` (${r.status})`}`)) : [h('option', { value: '' }, 'Made by code')]));
    item.disabled = !g.type;
  };
  game.onchange = fill;
  void ctx.api.list('content_items', { limit: 5000 }).then(r => { rows = r; fill(); }).catch(() => fill());
  const go = h('button', { class: 'primary' }, 'Open a chest');
  go.onclick = () => {
    const it = rows.find(r => r.id === item.value);
    const type = GAMES.find(x => x.id === game.value)?.type;
    const pool = type ? rows.filter(r => r.type === type && r.status !== 'archived') : [];
    if (!open({ rarity: rarity.value as Rarity, game: game.value, item: it, answers: answers.value, pool })) toast('Tick Chest games, load the game and start the trip first', true);
  };
  return card('Open a chest',
    h('p', { class: 'muted' }, 'Starts a chest game in the running drive: any game with any item, including items still in review. The game gets the other items of that type too, for its later rounds and its two choices. The frame has no microphone, so choose how the riders answer.'),
    h('div', { class: 'toolbar sim' }, game, item, rarity, answers, go));
}
