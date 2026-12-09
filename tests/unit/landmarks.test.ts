// Landmark art (Stage 2): the finder's choices, and the server that draws a draft (keys only on the server, staff only).
import { describe, expect, test } from 'vitest';
import { excluded, kindOf, pick, type WikiRow } from '../../src/landmarks/pick';
import { checkBrief, handleLandmarks, NIGHT, STYLE, type ImageProvider } from '../../src/server/landmarks';

const row = (name: string, types: string[], links: number, over: Partial<WikiRow> = {}): WikiRow =>
  ({ qid: 'Q' + (1000 + links + name.length), name, lat: 40.75, lon: -73.98, links, types, ...over });
const home = { lat: 40.7549, lon: -73.984 };

describe('finding landmarks', () => {
  test('names the kind from the Wikidata types', () => {
    expect(kindOf(['suspension bridge', 'road bridge'])).toBe('suspension_bridge');
    expect(kindOf(['skyscraper', 'office building'])).toBe('skyscraper');
    expect(kindOf(['nonprofit organization', 'art museum', 'publishing house'])).toBe('museum');
    expect(kindOf(['urban park'])).toBe('park');
  });
  test('leaves out sensitive, private and branded places, and things that are not one place', () => {
    expect(excluded(row('Some Cathedral', ['Catholic cathedral'], 40))).toMatch(/sensitive/);
    expect(excluded(row('Memorial', ['memorial', 'park'], 40))).toMatch(/sensitive/);
    expect(excluded(row('Old Tower', ['destroyed building or structure', 'skyscraper'], 40))).toMatch(/sensitive/);
    expect(excluded(row('Trump Tower', ['skyscraper'], 40))).toMatch(/brand/);
    expect(excluded(row('A Hotel', ['hotel', 'skyscraper'], 40))).toMatch(/sensitive/);
    expect(excluded(row('Somewhere', ['city in New Jersey'], 40))).toMatch(/not a single place/);
    expect(excluded(row('Big Network', ['television network'], 40))).toMatch(/network/);
    expect(excluded(row('A Company', ['public company'], 40))).toMatch(/not a single place/);
    expect(excluded(row('Q123', ['skyscraper'], 40))).toMatch(/English/);
  });
  test('keeps the most notable within the radius, one per spot, scored 0 to 1', () => {
    const rows = [
      row('Statue', ['statue'], 150, { lat: 40.6892, lon: -74.0444 }),
      row('Its Island', ['island'], 60, { lat: 40.69, lon: -74.045 }),
      row('Tall One', ['skyscraper'], 120, { lat: 40.7484, lon: -73.9856 }),
      row('Tall One', ['office building'], 120, { lat: 40.7484, lon: -73.9856 }),   // same item, second type row
      row('Far Bridge', ['suspension bridge'], 140, { lat: 41.2, lon: -73.9 }),
      row('Small Park', ['urban park'], 20, { lat: 40.76, lon: -73.97 }),
    ];
    const { kept, left } = pick(rows, home, 16, 10);
    expect(kept.map(k => k.id)).toEqual(['statue', 'tall-one', 'small-park']);
    expect(kept[0].notability).toBe(1);
    expect(kept[2].notability).toBeGreaterThan(0); expect(kept[2].notability).toBeLessThan(1);
    expect(left.find(l => l.name === 'Its Island')!.why).toMatch(/same spot/);
    expect(left.find(l => l.name === 'Far Bridge')!.why).toBe('too far');
    expect(kept[1].rot).toBeNull();
  });
});

describe('checking a brief', () => {
  test('a picture description passes; links and copying do not', () => {
    expect(checkBrief('A slender silver tower with a stepped crown and a needle spire.').ok).toBe(true);
    expect(checkBrief('Draw it like https://example.com shows').ok).toBe(false);
    expect(checkBrief('Trace the famous photograph of the tower at sunset.').ok).toBe(false);
    expect(checkBrief('short').ok).toBe(false);
  });
});

describe('POST /api/landmarks', () => {
  const env = { GROO_ART: 'on', SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', OPENAI_API_KEY: 'sk-test', GROO_VERCEL: 'ak-test' };
  const body = { id: 'chrysler-building', name: 'Chrysler Building', kind: 'skyscraper', facts: { height: 252, year: 1930 } };
  const req = (b: unknown = body, auth = 'Bearer staff-session') => new Request('https://x/api/landmarks', { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(b) });
  function fakeDb(perms: string[] = ['content.read', 'assets.manage']) {
    const calls: { url: string; auth: string | null; body?: string }[] = [];
    const f = (async (u: string, i: RequestInit = {}) => {
      const h = new Headers(i.headers), url = String(u);
      calls.push({ url, auth: h.get('authorization'), body: typeof i.body === 'string' ? i.body : undefined });
      if (url.endsWith('/auth/v1/user')) return new Response(JSON.stringify({ id: 'u1' }));
      if (url.endsWith('/rpc/my_admin_permissions')) return new Response(JSON.stringify(perms));
      return new Response('{}');
    }) as unknown as typeof fetch;
    return { f, calls };
  }
  const prompts: string[] = [];
  const images: ImageProvider = { name: 'fake', async draw(p) { prompts.push(p); return new Uint8Array([1, 2, 3]); }, async restyle(_i, p) { prompts.push(p); return new Uint8Array([4, 5]); } };

  test('staff with assets.manage: Claude writes the brief, the provider draws day and night, both kept as a draft', async () => {
    const { f, calls } = fakeDb(); prompts.length = 0;
    const r = await handleLandmarks(req(), env, { fetch: f, images, brief: async () => 'A tall white tower with a stepped steel crown of arches.', now: () => 36 ** 3 });
    expect(r.status).toBe(200);
    const out = await r.json();
    expect(out).toEqual({ brief: 'A tall white tower with a stepped steel crown of arches.', provider: 'fake',
      day: 'landmarks/chrysler-building/1000-day.png', night: 'landmarks/chrysler-building/1000-night.png' });
    expect(prompts[0].startsWith(STYLE)).toBe(true); expect(prompts[0]).toContain('stepped steel crown'); expect(prompts[1]).toBe(NIGHT);
    const uploads = calls.filter(c => c.url.includes('/storage/v1/object/generated-temp/landmarks/chrysler-building/'));
    expect(uploads).toHaveLength(2);
    expect(uploads.every(u => u.auth === 'Bearer staff-session')).toBe(true);   // the caller's own session, never a service key
    const rec = calls.find(c => c.url.endsWith('/rpc/admin_landmark_drafted'))!;
    expect(JSON.parse(rec.body!)).toMatchObject({ p_id: 'chrysler-building', p_provider: 'fake', p_day_bytes: 3, p_night_bytes: 2 });
  });

  test('an edited brief is drawn as written, without asking Claude', async () => {
    const { f } = fakeDb(); let asked = false;
    const r = await handleLandmarks(req({ ...body, brief: 'A silver art deco tower with a crown of seven arches.' }), env, { fetch: f, images, brief: async () => { asked = true; return 'x'; } });
    expect(r.status).toBe(200); expect(asked).toBe(false);
  });

  test('refuses cars, non-staff, a switched-off service and bad input', async () => {
    const { f } = fakeDb(['content.read']);
    expect((await handleLandmarks(req(body, 'Device ' + 'a'.repeat(40)), env, { fetch: f, images })).status).toBe(401);
    expect((await handleLandmarks(req(), env, { fetch: f, images })).status).toBe(403);
    expect((await handleLandmarks(req(), { ...env, GROO_ART: '' }, { fetch: fakeDb().f, images })).status).toBe(503);
    expect((await handleLandmarks(req({ ...body, id: '../etc' }), env, { fetch: fakeDb().f, images })).status).toBe(400);
  });

  test('a brief with a link is dropped before anything is drawn', async () => {
    let drew = false;
    const r = await handleLandmarks(req(), env, { fetch: fakeDb().f, brief: async () => 'See www.example.com for the tall tower shape.', images: { ...images, async draw() { drew = true; return new Uint8Array(1); } } });
    expect(r.status).toBe(422); expect(drew).toBe(false);
  });
});

import { inView, tierFor, type Pack } from '../../src/mapstyle/landmarks';

describe('choosing the art tier in the game', () => {
  const lm = (id: string, name: string, lat: number, lon: number, notability = 0.5) =>
    ({ id, name, kind: 'skyscraper', lat, lon, rot: null, notability, anchor: [0.5, 0.86], day: `art/landmarks/${id}-day.png`, night: `art/landmarks/${id}-night.png` });
  const pack: Pack = { places: [lm('chrysler-building', 'Chrysler Building', 40.75143, -73.97572, 0.75), lm('empire-state-building', 'Empire State Building', 40.74833, -73.98556, 0.83)],
    kinds: [{ kind: 'museum', art: { day: 'art/kinds/museum-day.png', night: 'art/kinds/museum-night.png' } }] };
  test('A: a published landmark, by name nearby or by position', () => {
    expect(tierFor({ name: 'Chrysler Building', lat: 40.7525, lon: -73.977 }, pack)).toMatchObject({ tier: 'A', place: { id: 'chrysler-building' } });
    expect(tierFor({ lat: 40.75145, lon: -73.97575 }, pack)).toMatchObject({ tier: 'A', place: { id: 'chrysler-building' } });
  });
  test('B: the kind illustration with the real name; C: nothing added', () => {
    expect(tierFor({ name: 'The Morgan Library', kind: 'museum', lat: 40.7488, lon: -73.9815 }, pack)).toMatchObject({ tier: 'B', name: 'The Morgan Library' });
    expect(tierFor({ name: 'A Bakery', kind: 'bakery', lat: 40.7, lon: -73.9 }, pack)).toEqual({ tier: 'C' });
    expect(tierFor({ kind: 'museum', lat: 40.7, lon: -73.9 }, pack)).toEqual({ tier: 'C' });   // no name, nothing to show with it
  });
  test('the most notable landmarks within reach come first', () => {
    expect(inView(pack, { lat: 40.75, lon: -73.98 }, 2000).map(l => l.id)).toEqual(['empire-state-building', 'chrysler-building']);
    expect(inView(pack, { lat: 40.6, lon: -74.2 }, 2000)).toEqual([]);
  });
});

import { attachLandmarks, near } from '../../src/mapstyle/landmarks';
import landmarksDoc from '../../content/landmarks.json';

describe('discovering a landmark by driving past it', () => {
  test('the nearest landmark on the map within 500 m, none further away', () => {
    const map = { on: () => {}, isStyleLoaded: () => false, getSource: () => null };
    const l = (id: string, lat: number, lon: number) => ({ id, name: id, kind: 'statue', lat, lon, rot: null, notability: 1, anchor: [0.5, 0.86], day: '', night: '' });
    const realSetInterval = globalThis.setInterval;
    (globalThis as any).setInterval = () => 0;
    attachLandmarks(map, { mode: () => 'day', pack: { places: [l('a', 40.7, -74), l('b', 40.703, -74)], kinds: [] } });
    globalThis.setInterval = realSetInterval;
    expect(near(40.7001, -74)?.id).toBe('a');
    expect(near(40.7028, -74)?.id).toBe('b');
    expect(near(40.72, -74)).toBeNull();
  });
  test('every landmark has a short fact and a discovered line for Juniper', () => {
    for (const p of (landmarksDoc as any).places) {
      expect(p.kid.fact.length, p.id).toBeGreaterThan(30);
      expect(p.kid.fact.length, p.id).toBeLessThan(220);
      expect(p.kid.spot.length, p.id).toBeLessThan(90);
      expect(/\b(drive|go) to\b/i.test(p.kid.fact + p.kid.spot), p.id).toBe(false);   // never where to drive
    }
  });
});
