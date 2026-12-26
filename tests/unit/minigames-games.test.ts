// Chest mini-games, stages 2 and 4 (docs/MINIGAMES.md): each game against a fake host, with the seed content from
// content/chests.json. Nothing listens or plays for real.
import { describe, expect, test } from 'vitest';
import fs from 'node:fs';
import { DEFAULT_CONFIG, LINES, play, type GameDef, type Heard, type Host, type Item, type MiniSaved, type Nearby, type Player } from '../../src/minigames/engine';
import { GAMES, openChest, configFrom } from '../../src/minigames/index';
import { riddle, riddleOk } from '../../src/minigames/games/riddle';
import { echo, packOk, sequence, MAX_LEN } from '../../src/minigames/games/echo';
import { egg, eggOk, SET_SIZE } from '../../src/minigames/games/egg';
import { tune, tuneOk, stages } from '../../src/minigames/games/tune';
import { scrap, scrapOk } from '../../src/minigames/games/scrap';
import { compass, spyOk } from '../../src/minigames/games/compass';
import { story, storyOk } from '../../src/minigames/games/story';
import { potion, potionOk } from '../../src/minigames/games/potion';
import { chicken, CHICKEN_LINES } from '../../src/minigames/games/chicken';
import { parseNotes, playable } from '../../src/minigames/sfx';
import { PACK_SOUNDS, chestClips } from '../../src/content/chests';

type Row = { id: string; type: string; level: string | null; status: string; origin: string; data: Record<string, any> };
const ROWS: Row[] = JSON.parse(fs.readFileSync('content/chests.json', 'utf8')).items;
const LINE_IDS = new Set(Object.keys(JSON.parse(fs.readFileSync('content/minigames.json', 'utf8')).lines));
/** A row as the game gets it from the bundle (tools/build_content.py chest_item). */
const asItem = (r: Row): Item => ({ id: r.id, type: r.type, text: String(r.data.card ?? ''), answer: r.data.answer ?? null, accept: r.data.accept ?? [], difficulty: r.level, data: r.data });
const ITEMS = ROWS.map(asItem);
const of = (t: string) => ITEMS.filter(i => i.type === t);

function rng(seed = 11) { let x = seed; return () => { x = (x * 1103515245 + 12345) & 0x7fffffff; return x / 0x80000000; }; }
type Opts = { heard?: Heard[]; loud?: (boolean | null)[]; levels?: number[]; players?: Player[]; saved?: MiniSaved; nearby?: Nearby[]; items?: Item[] };
function host(o: Opts = {}) {
  const said: string[] = [], texts: Record<string, string> = {}, sounds: string[] = [], notes: number[] = [], fx: string[] = [], gems: number[] = [], names: string[] = [];
  let store: MiniSaved = o.saved ?? {}, li = 0, lo = 0, t = 0;
  const h: Host = {
    rand: rng(), now: () => (t += 100), players: () => o.players ?? [],
    say: async (id, _more, text) => { said.push(id); if (text != null) texts[id] = text; },
    sayName: async p => { names.push(p.name); }, card: () => {},
    listen: async () => o.heard?.[li++] ?? { outcome: 'silent', reliable: true },
    loud: async (_ms, level) => { level?.(o.levels?.[lo] ?? 0.5); const x = o.loud ? o.loud[lo % o.loud.length] : null; lo++; return x; },
    hold: () => 0, over: () => false, wait: async () => {},
    gems: (_k, n) => { gems.push(n); return true; },
    saved: { get: () => store, set: v => { store = v; } },
    sound: async n => { sounds.push(n); },
    notes: async (_s, n) => { notes.push(n); },
    items: tp => (o.items ?? ITEMS).filter(i => i.type === tp),
    nearby: () => o.nearby ?? [],
    effect: n => { fx.push(n); },
  };
  return { h, said, texts, sounds, notes, fx, gems, names, store: () => store };
}
const R = (outcome: Heard['outcome']): Heard => ({ outcome, reliable: true });
const mia: Player = { id: 'a', name: 'Mia', level: 'easy' }, dad: Player = { id: 'b', name: 'Sam', level: 'hard' };

describe('the seed content', () => {
  test('has what the brief asks for, all waiting for review and written by AI', () => {
    const n = (t: string) => ROWS.filter(r => r.type === t).length;
    expect([n('riddle'), n('soundpack'), n('egg'), n('tune')]).toEqual([30, 4, 3, 25]);
    expect(ROWS.every(r => r.status === 'review' && r.origin === 'ai')).toBe(true);
    for (const e of ROWS.filter(r => r.type === 'egg')) expect(e.data.creatures).toHaveLength(SET_SIZE);
  });
  test('every item can be played by its game', () => {
    const ok: Record<string, (i: Item) => boolean> = { riddle: riddleOk, soundpack: packOk, egg: eggOk, tune: tuneOk, scrap: scrapOk, spy: spyOk, story: storyOk, potion: potionOk };
    for (const i of ITEMS) expect(ok[i.type](i), i.id).toBe(true);
  });
  test('every tune is note data the music box can play, and every pack sound can be made on the device', () => {
    for (const i of of('tune')) expect(parseNotes(i.data.notes)?.length, i.id).toBeGreaterThanOrEqual(6);
    expect(parseNotes('C4 H4')).toBeNull();
    expect(parseNotes('A4')![0].hz).toBeCloseTo(440);
    expect(parseNotes('C5:2')![0]).toMatchObject({ beats: 2 });
    for (const s of PACK_SOUNDS) expect(playable(s), s).toBe(true);
  });
});

describe('Locked Box', () => {
  test('a right answer opens the box', async () => {
    const t = host({ players: [mia], heard: [R('right'), R('right')] });
    const r = await play(t.h, riddle, riddle.pick({ items: (x: string) => of(x), rand: rng() } as any)!, { rarity: 'common', key: 'k' });
    expect(r.results.map(x => x.outcome)).toEqual(['right', 'right']);
    expect(t.said.filter(x => x === 'mg_box_opens')).toHaveLength(2);
  });
  test('three hints, each after a miss; then the answer, and the box opens anyway', async () => {
    const t = host({ players: [mia], heard: Array(10).fill(R('wrong')) });
    const it = of('riddle').find(i => i.id === 'rd-egg')!;
    await play(t.h, riddle, riddle.from!(it, { items: () => of('riddle') } as any), { rarity: 'common', key: 'k' });
    const at = (id: string) => t.said.indexOf(id);
    expect(at('rd-egg')).toBeGreaterThan(-1);
    expect(at('rd-egg_h1')).toBeLessThan(at('rd-egg_h2'));
    expect(at('rd-egg_h2')).toBeLessThan(at('rd-egg_h3'));
    expect(at('rd-egg_a')).toBeGreaterThan(at('rd-egg_h3'));
    expect(t.said[at('rd-egg_a') + 1]).toBe('mg_box_opens_anyway');
    expect(t.texts['rd-egg_a']).toBe('an egg');
  });
  test('an easy rider gets an easy riddle', async () => {
    const t = host({ players: [mia], heard: Array(10).fill(R('right')) });
    await play(t.h, riddle, riddle.pick({ items: () => of('riddle'), rand: rng(3) } as any)!, { rarity: 'common', key: 'k' });
    const asked = t.said.filter(x => /^rd-[a-z-]+$/.test(x)).map(id => of('riddle').find(i => i.id === id)!.difficulty);
    expect(asked).toEqual(['easy', 'easy']);
  });
  test('one riddle on its own (the Studio, nothing published yet) is asked once, not twice', async () => {
    const t = host({ players: [mia], heard: Array(10).fill(R('right')) });
    const it = of('riddle').find(i => i.id === 'rd-egg')!;
    const r = await play(t.h, riddle, riddle.from!(it, { items: () => [] } as any), { rarity: 'common', key: 'k' });
    expect(r.results).toHaveLength(1);
    expect(t.said.filter(x => x === 'rd-egg')).toHaveLength(1);
  });
});

describe('Echo Shell', () => {
  test('starts at two and grows by one each round; a miss plays it once more', async () => {
    const t = host({ players: [mia], heard: [R('right'), R('wrong'), R('right'), R('right'), R('right')] });
    const pack = of('soundpack')[0];
    await play(t.h, echo, pack, { rarity: 'common', key: 'k' });
    const lens = t.said.reduce<number[]>((a, id, i) => { if (id === 'mg_echo_listen') { let n = 0; while (t.said[i + 1 + n]?.startsWith(pack.id + '_')) n++; a.push(n); } return a; }, []);
    expect(lens).toEqual([2, 3, 3, 4, 5]);   // round 2 again after the miss
    expect(t.sounds.length).toBe(2 + 3 + 3 + 4 + 5);
  });
  test('the sequence never goes past five for easy riders or seven for hard ones', () => {
    expect(MAX_LEN).toEqual({ easy: 5, medium: 6, hard: 7 });
    for (let k = 0; k < 50; k++) { const s = sequence(4, 7, rng(k + 1)); expect(s).toHaveLength(7); for (let i = 2; i < 7; i++) expect(s[i] === s[i - 1] && s[i] === s[i - 2]).toBe(false); }
  });
});

describe('Mystery Egg', () => {
  test('everyone hums together, the meter fills, and a creature hatches into the set', async () => {
    const t = host({ players: [mia, dad], loud: [true], levels: [0.9] });
    const r = await play(t.h, egg, egg.pick({ items: () => of('egg'), rand: rng(), saved: {} } as any)!, { rarity: 'golden', key: 'k' });
    expect(t.names).toEqual([]);   // together: no turns
    expect(t.said).toContain(LINES.everyone);
    expect(t.said).toContain('mg_egg_crack');
    expect(r.prize?.kind).toBe('piece');
    expect(t.store().sets?.[r.prize!.set]).toEqual([r.prize!.id]);
  });
  test('a duplicate turns into gems; the fifth creature finishes the set with a bonus', async () => {
    const e = of('egg')[0], ids = [1, 2, 3, 4, 5].map(i => `${e.id}-${i}`);
    const dup = host({ loud: [null], saved: { sets: { [e.id]: ids.slice(0, 1) } } });
    const r1 = await play(dup.h, egg, { it: e, c: { id: ids[0], art: '🐉', name: 'Ember', hatch: { clip: e.id + '_c1', text: '' } } }, { rarity: 'golden', key: 'k' });
    expect(r1.duplicate).toBe(true);
    expect(dup.said).toContain(LINES.duplicate);
    expect(r1.gems).toBe(DEFAULT_CONFIG.gems.golden.all + DEFAULT_CONFIG.duplicateGems);
    const fin = host({ loud: [null], saved: { sets: { [e.id]: ids.slice(0, 4) } } });
    const r2 = await play(fin.h, egg, { it: e, c: { id: ids[4], art: '✨', name: 'Sparkle', hatch: { clip: e.id + '_c5', text: '' } } }, { rarity: 'golden', key: 'k' });
    expect(r2.complete).toBe(true);
    expect(fin.said).toContain(LINES.setDone);
    expect(r2.gems).toBe(DEFAULT_CONFIG.gems.golden.all + DEFAULT_CONFIG.setBonus!);
  });
});

describe('Music Box', () => {
  test('plays a few notes, then more after each miss, up to three more', async () => {
    const t = host({ players: [mia], heard: Array(10).fill(R('wrong')) });
    const it = of('tune').find(i => i.id === 'tn-twinkle')!;
    await play(t.h, tune, tune.from!(it, { items: () => of('tune') } as any), { rarity: 'rare', key: 'k' });
    const n = parseNotes(it.data.notes)!.length, s = stages(n);
    expect(t.notes.slice(0, 4)).toEqual([s[0], s[1], s[2], s[3]]);
    expect(t.said).toContain('tn-twinkle');   // the title, revealed with praise
  });
});

describe('the next four', () => {
  test('map scrap: three clues for everyone, spotting for passengers, and three scraps make a map', async () => {
    const t = host({ players: [mia, dad], loud: [true], saved: { sets: { map: ['ms-sky', 'ms-road'] } } });
    const r = await play(t.h, scrap, of('scrap').find(i => i.id === 'ms-red')!, { rarity: 'common', key: 'k' });
    expect(t.said).toContain('mg_scrap_passengers');
    expect(t.names).toEqual([]);
    expect(['ms-red_1', 'ms-red_2', 'ms-red_3'].every(c => t.said.includes(c))).toBe(true);
    expect(r.complete).toBe(true);
  });
  test('magic compass: a real place near the car, on its side, by its first letter', async () => {
    const t = host({ players: [mia], heard: [R('right'), R('right'), R('right')], nearby: [{ kind: 'park', side: 'left' }] });
    await play(t.h, compass, compass.pick({ items: () => of('spy'), rand: rng() } as any)!, { rarity: 'common', key: 'k' });
    const i = t.said.indexOf('mg_compass_spy');
    expect(t.said.slice(i, i + 4)).toEqual(['mg_compass_spy', 'mg_side_left', 'mg_compass_starts', 'mg_letter_p']);
    expect(t.said).toContain('mg_spot_passengers');
  });
  test('story stone: everyone adds a bit (any sound), a quiet turn gets a silly bit from Juniper, and the ending', async () => {
    const t = host({ players: [mia, dad], loud: [true, false, true] });
    const r = await play(t.h, story, of('story')[0], { rarity: 'common', key: 'k' });
    expect(r.results.map(x => x.outcome)).toEqual(['right', 'revealed', 'right']);
    expect(t.said.some(x => /^mg_story_bit_/.test(x))).toBe(true);
    expect(t.said).toContain(of('story')[0].id + '_end');
    expect(t.said.some(x => LINES.reveal.includes(x as any))).toBe(false);   // plain: no "the answer was"
  });
  test('potion bottle: the louder cheer picks, and the car changes', async () => {
    const t = host({ loud: [true, true], levels: [0.2, 0.9] });
    const it = of('potion').find(i => i.id === 'pt-tiny-bouncy')!;
    const r = await play(t.h, potion, it, { rarity: 'common', key: 'k' });
    expect(r.results[0].picked).toBe('b');
    expect(t.fx).toEqual(['bouncy']);
    expect(t.said).toContain('mg_fx_bouncy_now');
  });
  test('rubber chicken: a silly noise and one line, no game, still a small prize', async () => {
    const t = host();
    const r = await play(t.h, chicken, { line: 'mg_chicken_2' }, { rarity: 'common', key: 'k' });
    expect(r.results).toEqual([]);
    expect(t.sounds).toEqual(['squeak', 'honk']);
    expect(t.said).toContain('mg_chicken_2');
    expect(r.gems).toBe(DEFAULT_CONFIG.gems.common.none);
  });
});

describe('every game', () => {
  test('opens from a chest with only published content (none: another game, or the chest\'s usual prize)', async () => {
    const t = host({ players: [mia], items: [] });
    for (let i = 0; i < 10; i++) {
      const r = await openChest(t.h, { rarity: 'golden', key: 'k' + i, cfg: configFrom(null) });
      expect(r).toBeNull();   // golden drops egg, tune, echo and scrap: none have published content here
    }
    const c = await openChest(host({ players: [mia], items: [] }).h, { rarity: 'common', key: 'k', cfg: configFrom(null) });
    expect(['dice', 'chicken']).toContain(c!.game);
  });
  test('the Studio can open any game with any item, even one in review', async () => {
    for (const [game, type] of [['riddle', 'riddle'], ['echo', 'soundpack'], ['egg', 'egg'], ['tune', 'tune'], ['scrap', 'scrap'], ['compass', 'spy'], ['story', 'story'], ['potion', 'potion']]) {
      const it = of(type)[0], t = host({ players: [mia], heard: Array(30).fill(R('right')), loud: [true] });
      const r = await openChest(t.h, { rarity: 'rare', key: 'k', game, content: it });
      expect(r?.game, game).toBe(game);
      // the item itself is played: its own lines, or for the compass the letter it starts with
      expect(t.said.some(x => x === it.id || x.startsWith(it.id + '_') || (game === 'compass' && x === 'mg_letter_' + it.text[0])), game).toBe(true);
    }
  });
  test('says only lines that exist, and an item\'s own lines by the names the build records them under', async () => {
    const clips = new Set(ROWS.flatMap(r => chestClips(r.id, r.type, r.data).map(([c]) => c)));
    for (const g of GAMES) for (let k = 0; k < 6; k++) {
      const t = host({ players: [mia, dad], heard: Array(40).fill(k % 2 ? R('wrong') : R('right')), loud: [true, k % 3 === 0], nearby: k % 2 ? [{ kind: 'bridge', side: 'right' }] : [] });
      t.h.rand = rng(k + 5);
      const ctx = { items: (x: string) => of(x), rand: rng(k + 9), saved: {}, results: [], nearby: () => [] } as any;
      const item = g.pick(ctx);
      if (item == null) continue;
      await play(t.h, g as GameDef<any>, item, { rarity: 'rare', key: 'k' });
      for (const id of t.said) expect(LINE_IDS.has(id) || clips.has(id), `${g.id}: ${id}`).toBe(true);
    }
    for (const id of CHICKEN_LINES) expect(LINE_IDS.has(id)).toBe(true);
  });
  test('the loot tables in content name only games that exist', () => {
    const cfg = JSON.parse(fs.readFileSync('content/minigames.json', 'utf8')).config;
    const ids = GAMES.map(g => g.id);
    for (const table of Object.values(cfg.loot) as Record<string, number>[]) for (const g of Object.keys(table)) expect(ids).toContain(g);
    expect(Object.keys(cfg.enabled).sort()).toEqual(ids.slice().sort());
  });
});

describe('passenger games',()=>{
  for(const [id,n] of Object.entries({box:6,sound:6,fact:9,teams:3,rather:4,bingo:3,alien:4})){
    test(id+' runs every variation without opening a microphone',async()=>{
      const g=GAMES.find(g=>g.id===id)!;
      for(let i=1;i<=n;i++){
        const t=host();
        t.h.listen=async()=>{throw Error('mic')};
        t.h.loud=async()=>{throw Error('mic')};
        const result=await play(t.h,g,i,{rarity:'common',key:'test'+i});
        expect(result.ended).toBe('finished');
        for(const line of t.said) expect(LINE_IDS.has(line),line).toBe(true);
        expect(t.said.filter(x=>x.startsWith('mg_'+id+'_'+i))).toHaveLength(id==='box'?4:id==='teams'?3:2);
        if(id==='sound')expect(t.sounds.length===1&&playable(t.sounds[0])).toBe(true);
      }
    });
  }
  test('the mystery shelf fills before duplicates and survives new hosts',async()=>{
    let saved:MiniSaved={};
    for(let i=0;i<7;i++){
      const t=host({saved});
      const result=await openChest(t.h,{rarity:'rare',key:'box'+i,game:'box'});
      expect(result?.duplicate).toBe(i===6);
      expect(result?.complete).toBe(i===5);
      saved=t.store();
    }
    expect(saved.sets?.box).toHaveLength(6);
  });
});

import {investigate} from '../../src/minigames/games/adventures';
import {initialPlan,modeCommand,scheduled} from '../../src/minigames/modes';

describe('ride modes and adventures',()=>{
  test('voice switches are explicit and disabled games stay out of mode rotations',()=>{
    expect(modeCommand('Switch to Mystery mode!')).toBe('mystery');
    expect(modeCommand('mystery')).toBeUndefined();
    expect(scheduled({...initialPlan(),mode:'show'},0,id=>id!=='teams')).toBe('sound');
    expect(scheduled({...initialPlan(),mode:'cruise'},0,()=>true)).toBeUndefined();
  });
  test('yes and no answers depend only on the chosen secret',()=>{
    expect(investigate('duck','Can it fly?')).toBe('yes');
    expect(investigate('bus','Can it fly?')).toBe('no');
    expect(investigate('whale','Can it swim?')).toBe('yes');
    expect(investigate('duck','Does it sing opera?')).toBe('unknown');
    expect(investigate('whale','Is it a whale?')).toBe('right');
  });
  test('a local hint advances the box and a guess reveals the right object',async()=>{
    const t=host(),phases:string[]=[];
    t.h.phase=p=>phases.push(p);
    const words=['another clue','a key'];
    t.h.localWords=async()=>words.shift()??'';
    await play(t.h,GAMES.find(g=>g.id==='box')!,1,{rarity:'common',key:'box'});
    expect(t.said).toContain('mg_box_1b');
    expect(t.said).not.toContain('mg_box_1c');
    expect(t.said).toContain('mg_box_1d');
    expect(new Set(phases).size).toBe(7);
  });
  test('virtual mystery pieces persist without travel or location',async()=>{
    let saved:MiniSaved={};
    for(let i=0;i<3;i++){
      const t=host({saved});
      const r=await openChest(t.h,{rarity:'common',game:'mystery',key:'case'+i});
      expect(r?.complete).toBe(i===2);
      saved=t.store();
    }
    expect(saved.sets?.mystery).toEqual(['compass','fossil','crystal']);
  });
  test.each(['guardian','twenty','finish','invent','mystery'])('%s uses available lines and keeps private words out of saved state',async game=>{
    const t=host({players:[mia,dad]});
    t.h.localWords=async()=>'a private sandwich';
    const r=await openChest(t.h,{rarity:'common',game,key:'first'});
    expect(r?.ended).toBe('finished');
    for(const line of t.said)expect(LINE_IDS.has(line),line).toBe(true);
    expect(JSON.stringify(t.store())).not.toContain('sandwich');
    expect(r?.results.length).toBeLessThanOrEqual(20);
    if(game==='finish')expect(t.said).toContain('mg_finish_food');
    if(game==='guardian')expect(t.store().sets?.guardians).toEqual(['guardian']);
  });
});

import {encounter} from '../../src/minigames/world';
test('encounter selection respects expedition, Studio, time and recent games',()=>{
  const plan={...initialPlan(),mode:'expedition' as const,theme:'Space'};
  const pick=(enabled:boolean)=>encounter(plan,'',{last:'alien'},new Date(2026,10,12,21),()=>0,()=>enabled);
  expect(pick(false)).toBeUndefined();
  expect(['rather','invent']).toContain(pick(true)?.game);
  expect(pick(true)?.night).toBe(true);
});

test('bingo accumulates spoken finds without counting a bird twice',async()=>{
  const t=host(),answers=['a bird','another bird and a triangle','a yellow car'],captions:string[]=[];
  t.h.localWords=async()=>answers.shift()??'';
  t.h.caption=v=>captions.push(v);
  await play(t.h,GAMES.find(g=>g.id==='bingo')!,1,{rarity:'common',key:'row'});
  expect(captions.map(c=>c.split(' ')[0])).toEqual(['1','2','Bingo!']);
});
test('both teams earn a cooperative bonus and only recognized answers add individual points',async()=>{
  const t=host(),answers=['triceratops','not sure','elephant','nose and lip'],captions:string[]=[];
  t.h.localWords=async()=>answers.shift()??'';
  t.h.caption=v=>captions.push(v);
  await play(t.h,GAMES.find(g=>g.id==='teams')!,1,{rarity:'common',key:'board'});
  expect(captions[captions.length-1]).toBe('Team bonus! Comet 3 • Orbit 2');
});

test('a second storyteller can change the ending without their words entering saved data',async()=>{
  const t=host(),answers=['our puppy','I gave it wings','we raced home','Captain Waffles'];
  t.h.localWords=async()=>answers.shift()??'';
  await play(t.h,GAMES.find(g=>g.id==='finish')!,{opening:'sea'},{rarity:'common',key:'story'});
  expect(answers).toEqual([]);
  expect(t.said.filter(l=>l.startsWith('mg_finish_'))).toEqual([
    'mg_finish_intro','mg_finish_sea','mg_finish_friend','mg_finish_next','mg_finish_fly','mg_finish_finish']);
  expect(JSON.stringify(t.store())).not.toMatch(/puppy|wings|raced|Waffles/i);
});

test('a family can skip at the follow-up, and a broken recognizer still plays a complete story',async()=>{
  const t=host(),answers=['a sandwich','please skip'];
  t.h.localWords=async()=>answers.shift()??'';
  const story=GAMES.find(g=>g.id==='finish')!;
  expect((await play(t.h,story,{opening:'roof'},{rarity:'common',key:'skip'})).ended).toBe('stopped');
  expect(t.said).not.toContain('mg_finish_next');
  const quiet=host();
  quiet.h.localWords=async()=>{throw Error('unavailable')};
  expect((await play(quiet.h,story,{opening:'sky'},{rarity:'common',key:'offline'})).ended).toBe('finished');
  expect(quiet.said).toContain('mg_finish_magicend');
});

test('Groo learns nine distinct Earth pages, and remembers only the page IDs',async()=>{
  let saved:MiniSaved={};
  for(let i=0;i<10;i++){
    const t=host({saved});
    const titles:string[]=[];
    t.h.announce=async id=>{titles.push(id)};
    t.h.localWords=async()=>'classified family words';
    const result=await openChest(t.h,{rarity:'common',game:'alien',key:'page'+i});
    expect(titles).toEqual(['alien']);
    expect(t.said).not.toContain(LINES.everyone);
    expect(t.said.includes('mg_alien_captain')).toBe(i===0);
    expect(result?.duplicate).toBe(i===9);
    expect(result?.complete).toBe(i===8);
    saved=t.store();
    expect(JSON.stringify(saved)).not.toContain('classified');
  }
  expect(saved.sets?.earth?.sort()).toEqual(['birthday','dogs','pillows','pizza','shoes','socks','teeth','umbrella','wave']);
});
test('the breakfast choice gets a related next turn, never the old hairbrush line',async()=>{
  const t=host();
  await play(t.h,GAMES.find(g=>g.id==='rather')!,5,{rarity:'common',key:'breakfast'});
  expect(t.said.filter(id=>id.startsWith('mg_rather'))).toEqual(['mg_rather_intro','mg_rather_5a','mg_rather_finish']);
});

test('a Groo hint on the fourth Bingo board preserves finds and gives the family another turn',async()=>{
  const t=host(),answers=['yellow','Groo, tell me more!','circle','truck'],captions:string[]=[];
  t.h.localWords=async()=>answers.shift()??'';
  t.h.caption=v=>captions.push(v);
  await play(t.h,GAMES.find(g=>g.id==='bingo')!,4,{rarity:'common',key:'hint'});
  expect(t.said.filter(x=>x==='mg_bingo_tip4')).toHaveLength(1);
  expect(captions[captions.length-1]).toContain('Bingo!');
  expect(answers).toHaveLength(0);
});

test('Bingo can finish from one family observation with a numeric vehicle name',async()=>{
  const t=host(),captions:string[]=[];
  t.h.localWords=async()=>"A yellow 18-wheeler and a round sign!";
  t.h.caption=v=>captions.push(v);
  await play(t.h,GAMES.find(g=>g.id==='bingo')!,4,{rarity:'common',key:'combined'});
  expect(captions).toContain('Bingo! All three!');
});

test('a family can fill the Skyline patch without a mic, retaining collectables and no duplicate stamps',async()=>{
  const t=host({players:[mia],saved:{sets:{orbit:['pilot']}}});
  for(const [i,id] of ['alien','bingo','rather','box','guardian','bingo'].entries()){
    const r=await play(t.h,GAMES.find(g=>g.id===id)!,id==='guardian'?0:1,{rarity:'common',key:'family'+i});
    expect(r.ended).toBe('finished');
  }
  expect(t.store().sets).toMatchObject({orbit:['pilot'],crew:['alien','bingo','rather','box','guardian'],earth:['pizza'],box:['key'],guardians:['guardian']});
});

test('Groo skips the extra captain question when no words came through',async()=>{
  const t=host();
  t.h.localWords=async()=>'';
  const result=await openChest(t.h,{rarity:'common',game:'alien',key:'short-earth'});
  expect(result?.ended).toBe('finished');
  expect(result?.results).toHaveLength(1);
  expect(t.said).not.toContain('mg_alien_reply');
  expect(result?.prize?.set).toBe('earth');
});

test.each(['tell me more', "I don't know", 'help me'])('Groo uses a matching Earth note for %s, without repeating the question',async request=>{
  const t=host();
  t.h.localWords=async()=>request;
  await play(t.h,GAMES.find(g=>g.id==='alien')!,5,{rarity:'common',key:'learn-dogs'});
  expect(t.said.filter(id=>id==='mg_alien_5a')).toHaveLength(1);
  expect(t.said).toContain('mg_alien_note5');
  expect(t.said).not.toContain('mg_alien_reply');
  expect(t.said).not.toContain('mg_alien_captain');
});
test('a request during the captain follow-up answers once and closes the conversation',async()=>{
  const t=host(),answers=['they are greeting us','Groo, tell me more!'];
  t.h.localWords=async()=>answers.shift()??'';
  await play(t.h,GAMES.find(g=>g.id==='alien')!,5,{rarity:'common',key:'captain'});
  expect(t.said.filter(id=>id==='mg_alien_reply')).toHaveLength(1);
  expect(t.said.filter(id=>id==='mg_alien_note5')).toHaveLength(1);
  expect(t.said).not.toContain('mg_alien_captain');
});
test.each(['alien','bingo'])('skipping %s gives no stars, stamp or notebook page',async game=>{
  const t=host();
  t.h.localWords=async()=>'skip';
  const result=await play(t.h,GAMES.find(g=>g.id===game)!,1,{rarity:'common',key:'pass-'+game});
  expect(result).toMatchObject({ended:'stopped',gems:0,prize:null});
  expect(t.store().sets?.earth).toBeUndefined();
  expect(t.store().sets?.crew).toBeUndefined();
});
