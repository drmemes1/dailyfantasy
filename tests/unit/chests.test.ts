// The map treasure chests (docs/SURPRISES.md): where they go, when they open, what Juniper says when asked, and the
// shapes drawn in the map. The drawing itself and the sounds are checked in the browser (tests/browser/chests.js).
import { describe, it, expect, vi } from 'vitest';
import { scatter, reachedAlong, reached, approaching, whereIs, side, metres, miles, cfg, DEFAULTS, APPROACH_M, type Place, type Treasure } from '../../src/surprises/treasures';
import { buildRoads, roadside, allowed, throughRoad, type Line } from '../../src/surprises/roadside';
import { chestLayer, chestParts, chestSize, mpp, gemArc } from '../../src/surprises/chest3d';
import { revealBox, REVEAL_MS } from '../../src/surprises/opening';
import { prizeArt } from '../../src/surprises/reveal-art';
import { GAMES, revealName } from '../../src/minigames';
import { createRng } from '../../src/engine/rng';

const at = { lat: 37.8044, lon: -122.2712 };
const places: Place[] = [];
const kinds = ['park', 'playground', 'library', 'museum'];
for (let i = -16; i <= 16; i++) for (let j = -16; j <= 16; j++) places.push({ lat: at.lat + i * 0.0022, lon: at.lon + j * 0.0027, type: kinds[(i * 7 + j * 13 + 400) % 4], name: `Place ${i},${j}` });
const T = (o: Partial<Treasure>): Treasure => ({ id: 'x', lat: at.lat, lon: at.lon, type: 'park', name: null, rarity: 'common', found: false, told: false, ...o });
const north = (m: number, east = 0) => ({ lat: at.lat + m / 110540, lon: at.lon + east / (111320 * Math.cos(at.lat * Math.PI / 180)) });

describe('several chests to spot', () => {
  it('6 to 10, mostly common and close, a rare one or two further off, never more than one golden', () => {
    for (let s = 1; s < 60; s++) {
      const t = scatter({ at, places, have: [], setting: 'everywhere', config: DEFAULTS, rand: createRng(s).next });
      expect(t.length).toBeGreaterThanOrEqual(6); expect(t.length).toBeLessThanOrEqual(10);
      const r = t.filter(x => x.rarity === 'rare'), g = t.filter(x => x.rarity === 'golden'), c = t.filter(x => x.rarity === 'common');
      expect(g.length).toBeLessThanOrEqual(1);
      expect(r.length).toBeGreaterThanOrEqual(1); expect(r.length).toBeLessThanOrEqual(2);
      expect(c.length).toBeGreaterThan(t.length / 2);
      for (const x of c) expect(miles(at, x)).toBeLessThanOrEqual(DEFAULTS.nearMiles + 1e-9);
      for (const x of g) expect(miles(at, x)).toBeGreaterThanOrEqual(DEFAULTS.goldenFrom);
    }
  });
  it('a golden one out already means no second one; topping up keeps the count', () => {
    const rand = createRng(9).next, first = scatter({ at, places, have: [], setting: 'everywhere', config: cfg({ count: [6, 6], goldenChance: 1 }), rand });
    expect(first.filter(x => x.rarity === 'golden').length).toBe(1);
    const more = scatter({ at, places, have: first, setting: 'everywhere', config: cfg({ count: [10, 10], goldenChance: 1 }), rand });
    expect(more.length).toBe(4);
    expect(more.some(x => x.rarity === 'golden')).toBe(false);
  });
  it('chests stay put: what is out is never moved or taken away by a top-up', () => {
    const rand = createRng(2).next, first = scatter({ at, places, have: [], setting: 'everywhere', config: DEFAULTS, rand });
    const copy = JSON.stringify(first);
    scatter({ at: north(900), places, have: first, setting: 'everywhere', config: DEFAULTS, rand });
    expect(JSON.stringify(first)).toBe(copy);
  });
});

describe('collecting a chest', () => {
  it('about 30 m forgives GPS drift', () => {
    expect(DEFAULTS.collectMetres).toBe(30);
    const c = T({ ...north(25) });
    expect(reached(at, [c], DEFAULTS.collectMetres)).toBe(c);
    expect(reached(at, [T({ ...north(45) })], DEFAULTS.collectMetres)).toBeNull();
  });
  it('works at any speed: the whole stretch driven since the last fix counts', () => {
    // at 70 mph with a fix every 2 seconds the car moves about 63 m between fixes, so a chest 20 m off the road,
    // half way between two fixes, is never within 30 m of a fix itself
    const c = T({ ...north(31, 20) }), a = at, b = north(63);
    expect(reached(a, [c], 30)).toBeNull(); expect(reached(b, [c], 30)).toBeNull();
    expect(reachedAlong(a, b, [c], 30)).toBe(c);
    expect(reachedAlong(a, b, [T({ ...north(31, 45) })], 30)).toBeNull();
    c.found = true; expect(reachedAlong(a, b, [c], 30)).toBeNull();   // never twice
  });
  it('a jump (a lost fix) only counts where the car is now', () => {
    expect(reachedAlong(at, north(5000), [T({ ...north(2500) })], 30)).toBeNull();
  });
  it('the approach starts at about 300 m, once, only while getting closer', () => {
    const c = T({ ...north(APPROACH_M - 20) });
    expect(approaching(north(-50), north(-80), [c])).toBeNull();            // still too far
    expect(approaching(at, north(-30), [c])).toBe(c);                        // closing in
    expect(approaching(north(APPROACH_M + 100), north(APPROACH_M + 40), [T({ ...north(APPROACH_M - 20) })])).toBeNull();   // driving away
    c.near = true; expect(approaching(at, north(-30), [c])).toBeNull();
  });
});

describe('"Where\'s the golden one?"', () => {
  const list = [T({ id: 'g', ...north(1200, -900), rarity: 'golden', name: 'Maple Park' }), T({ id: 'c', ...north(150, 40), type: 'playground' })];
  it('answers with the place name and a rough side, never turn-by-turn', () => {
    const a = whereIs('where is the golden one', at, 0, list)!;
    expect(a.text).toMatch(/Maple Park/); expect(a.text).toMatch(/to our left/);
    const n = whereIs("Where's the nearest chest?", at, 0, list)!;
    expect(n.text).toMatch(/playground/); expect(n.text).toMatch(/just ahead of us|a little to our right/);
    for (const x of [a, n]) expect(x.text).not.toMatch(/\bturn\b|\bthen\b|street|road|minute|second|hurry|\d/i);
  });
  it('says so kindly when there is none, with a recorded line', () => {
    expect(whereIs('where is the golden one', at, 0, [list[1]])!.clip).toBe('chest_where_none_golden');
    expect(whereIs('where is the nearest treasure', at, 0, [])!.clip).toBe('chest_where_none');
  });
  it('other questions are not this one', () => {
    expect(whereIs('why is the sky blue', at, 0, list)).toBeNull();
    expect(whereIs('what is a chest of drawers', at, 0, list)).toBeNull();
    expect(whereIs('why does Mia see a blue sky', at, 0, list)).toBeNull();
    expect(whereIs('where do blue whales live', at, 0, list)).toBeNull();
    expect(whereIs('which one is the rare chest', at, 0, list)).not.toBeNull();
  });
  it('sides', () => {
    expect(side(at, 0, north(300))).toBe('just ahead of us');
    expect(side(at, 0, north(300, 300))).toBe('a little to our right');
    expect(side(at, 0, north(0, -300))).toBe('over to our left');
    expect(side(at, 0, north(-300))).toBe('behind us');
    expect(side(at, null, north(300))).toBe('somewhere near us');
  });
});

describe('beside a public road, somewhere to pull in', () => {
  // world units of 1 metre, in tile 0,0 (4096 wide): roads as lines
  const L = (cls: string, pts: [number, number][], props: Record<string, unknown> = {}): Line => ({ pts, props: { class: cls, ...props }, tile: [0, 0] });
  const lines = [
    L('secondary', [[-50, 1000], [500, 1000], [1500, 1000], [4200, 1000]]),   // a through road, off both edges of the tile: junctions at 500 and 1500
    L('minor', [[500, 1000], [500, 2000]]), L('minor', [[1500, 1000], [1500, 2000]]), L('minor', [[500, 2000], [1000, 2000], [1500, 2000]]),   // a loop of streets
    L('minor', [[1000, 2000], [1000, 2600]]),                    // a dead end off the loop
    L('motorway', [[3000, 0], [3000, 3000]]),
    L('minor', [[2500, 500], [2500, 1500]], { access: 'private' }),
  ];
  const r = buildRoads(lines, 1);
  it('which roads may have a chest beside them', () => {
    expect(allowed({ class: 'minor' })).toBe(true);
    for (const p of [{ class: 'motorway' }, { class: 'trunk' }, { class: 'service' }, { class: 'track' }, { class: 'path' }, { class: 'minor', access: 'private' }, { class: 'primary', ramp: 1 }, { class: 'minor', brunnel: 'tunnel' }]) expect(allowed(p)).toBe(false);
  });
  it('a place by a street of the loop gets a chest beside it, on its side, square to the road', () => {
    const s = roadside(r, 1020, 1960)!;
    expect(s).not.toBeNull();
    expect(Math.abs(s.y - 1991)).toBeLessThan(1.5);   // 9 m off the street's middle, towards the place
    expect(s.angle === 90 || s.angle === 270).toBe(true);
  });
  it('never at a dead end, a motorway or a private road', () => {
    expect(throughRoad(r, lines[4], 0)).toBe(false);
    expect(roadside(r, 1030, 2500)).toBeNull();          // only the dead end is close
    expect(roadside(r, 2950, 2600)).toBeNull();          // only the motorway is close
    expect(roadside(r, 2550, 1200)).toBeNull();          // only the private road is close
  });
});

describe('the chest in the map', () => {
  const t = { lat: at.lat, lon: at.lon, rarity: 'golden' as const, angle: 30 };
  it('is anchored to its spot, with a ground shadow under it', () => {
    const parts = chestParts(t, 20), body = parts.find(p => p.part === 'body')!, shadow = parts.find(p => p.part === 'shadow')!;
    const centre = (ring: [number, number][]) => ring.slice(0, -1).reduce((a, p) => [a[0] + p[0] / (ring.length - 1), a[1] + p[1] / (ring.length - 1)], [0, 0]);
    const [lon, lat] = centre(body.ring);
    expect(metres({ lat, lon }, at)).toBeLessThan(0.01);
    expect(shadow.height).toBe(0); expect(body.base).toBe(0);
    expect(parts.some(p => p.part === 'beam')).toBe(true);           // golden: a soft beam of light
    expect(chestParts({ ...t, rarity: 'common' }, 20).some(p => p.part === 'beam')).toBe(false);
  });
  it('turns with the road it sits beside, and wobbles about its own spot', () => {
    const a = chestParts(t, 20).find(p => p.part === 'body')!.ring, b = chestParts({ ...t, angle: 120 }, 20).find(p => p.part === 'body')!.ring;
    expect(metres({ lat: a[0][1], lon: a[0][0] }, { lat: b[0][1], lon: b[0][0] })).toBeGreaterThan(5);
    const w = chestParts(t, 20, { wobble: 7 }).find(p => p.part === 'body')!.ring;
    expect(metres({ lat: w[0][1], lon: w[0][0] }, { lat: a[0][1], lon: a[0][0] })).toBeLessThan(3);
  });
  it('opens: the lid flies up and off; the body bounces', () => {
    const lid = (o: number) => chestParts(t, 20, { open: o }).find(p => p.part === 'lid');
    expect(lid(0.5)!.base).toBeGreaterThan(lid(0)!.base);
    expect(lid(1)).toBeUndefined();
    expect(chestParts(t, 20, { bounce: 1.2 }).find(p => p.part === 'body')!.height).toBeCloseTo(12);
  });
  it('three looks by rarity', () => {
    const body = (r: 'common' | 'rare' | 'golden') => chestParts({ ...t, rarity: r }, 20).filter(p => p.part.includes('band'))[0].color;
    expect(new Set([body('common'), body('rare'), body('golden')]).size).toBe(3);
  });
  it('stays at least about 76 px across when the map zooms out, and is world-sized up close', () => {
    expect(chestSize(at.lat, 18)).toBe(24);
    for (const z of [14, 15, 16]) expect(chestSize(at.lat, z) / mpp(at.lat, z)).toBeGreaterThanOrEqual(75.9);
  });
  it('gems arc up and land around the car', () => {
    const to = north(20);
    expect(gemArc(at, to, 0, 20, 16).base).toBe(16);
    expect(gemArc(at, to, 0.5, 20, 16).base).toBeGreaterThan(16);
    const end = gemArc(at, to, 1, 20, 16);
    expect(end.base).toBe(0); expect(metres(end, to)).toBeLessThan(0.01);
  });
});

describe('the reveal', () => {
  it('names what is inside, large and plain', () => {
    expect(revealName('Mystery egg')).toBe('A Mystery Egg!');
    expect(revealName('Echo shell')).toBe('An Echo Shell!');
    expect(revealName("Goblin's dice")).toBe("Goblin's Dice!");
  });
  it('uses a distinct drawing for every game and never interpolates library text into SVG', () => {
    const drawings = GAMES.map(game => prizeArt(game.id));
    expect(new Set(drawings).size).toBe(GAMES.length);
    expect(drawings).not.toContain(prizeArt());
    expect(prizeArt('<script>')).toBe(prizeArt());
  });
  it('sits above the car, never over it', () => {
    for (const [w, hgt, carTop] of [[1280, 800, 520], [390, 844, 560], [844, 390, 245], [667, 375, 240], [1920, 1200, 800]]) {
      const b = revealBox({ width: w, height: hgt }, { top: carTop });
      expect(b.top + b.height).toBeLessThanOrEqual(carTop - 20 + 1e-9);
      expect(b.width + 16).toBeLessThan(w / 2);
      expect(b.height).toBeGreaterThan(70);
    }
  });
  it('is about 2 seconds, so the game begins within 4', () => {
    expect(REVEAL_MS).toBeGreaterThanOrEqual(1800); expect(REVEAL_MS).toBeLessThanOrEqual(2200);
  });
});

describe('the chest lines are in this month\'s recording plan', () => {
  it('every chest_ line in content/juniper.txt is a final line (step 1 of the plan)', async () => {
    const { readFileSync } = await import('node:fs');
    const { isFinal } = await import('../../src/voice/plan');
    const rules = JSON.parse(readFileSync('content/recording.json', 'utf8'));
    const keys = [...readFileSync('content/juniper.txt', 'utf8').matchAll(/^id:\s*(chest_[a-z0-9_]+)\s*$/gm)].map(m => m[1]);
    expect(keys.length).toBe(15);
    for (const key of keys) expect(isFinal({ key, kind: 'line' }, rules), key).toBe(true);
  });
});

it('finishes opening even when the browser suspends drawing frames',async()=>{
  vi.useFakeTimers();
  vi.stubGlobal('requestAnimationFrame',()=>1);
  try{
    const layer=chestLayer({map:()=>({getSource:()=>({}),isStyleLoaded:()=>true}),light:()=>false,car:()=>at});
    const done=layer.burst({...at,id:'test',rarity:'common',type:'park'} as Treasure);
    await vi.advanceTimersByTimeAsync(2200);
    await done;
  }finally{vi.useRealTimers();vi.unstubAllGlobals();}
});
