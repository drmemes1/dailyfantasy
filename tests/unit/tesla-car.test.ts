// The car's own one-tap Tesla link (docs/TESLA.md, "Connecting from the car"), against a fake Tesla and a fake database.
import { beforeEach, describe, expect, test } from 'vitest';
import { _recent, carKey, handleCallback, handleCar, handleLogin, makeState, seal, unseal } from '../../src/server/tesla';
import { carToken, forgetCarLink, takeConnectResult } from '../../src/backend/tesla';

const env = { GROO_TESLA: 'on', TESLA_CLIENT_ID: 'cid', TESLA_CLIENT_SECRET: 's3cret', SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_test', TESLA_SITE: 'https://car-groo.vercel.app' };
const NOW = 1_800_000_000_000, SITE = 'https://car-groo.vercel.app';
const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

function world(o: { full?: boolean } = {}) {
  const links = new Map<string, string>(), calls: string[] = [];
  const f: typeof fetch = async (u, i) => {
    const url = String(u), body = typeof i?.body === 'string' ? i.body : i?.body ? String(i.body) : '';
    calls.push(url);
    if (url.includes('/rest/v1/rpc/')) {
      const fn = url.split('/').pop(), a = JSON.parse(body || '{}');
      const h = new Headers(i?.headers);
      if (fn === 'tesla_car_create') {
        if (h.get('apikey') !== 'sb_secret_test' || h.get('authorization')) return ok({ code: '42501' }, 401);   // only our server, with the secret key
      } else if (h.get('apikey') !== 'pk') return ok({ code: 'PGRST301' }, 401);   // everything else with the browser key
      if (fn === 'tesla_car_create') { if (o.full) return ok({ code: '42501', hint: 'too_many' }, 401); links.set(a.p_token, a.p_sealed); return new Response('', { status: 200 }); }
      if (fn === 'tesla_car_get') return ok(links.get(a.p_token) ?? null);
      if (fn === 'tesla_car_save') { if (!links.has(a.p_token)) return ok({ code: '42501' }, 401); links.set(a.p_token, a.p_sealed); return new Response('', { status: 200 }); }
      if (fn === 'tesla_car_spend') return links.has(a.p_token) ? ok(true) : ok({ code: '42501' }, 401);
      if (fn === 'tesla_car_forget') { links.delete(a.p_token); return new Response('', { status: 200 }); }
    }
    if (url.endsWith('/oauth2/v3/token')) return ok({ access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 28800 });
    if (url.endsWith('/api/1/vehicles')) return ok({ response: [{ vin: '5YJTEST' }] });
    if (url.includes('/vehicle_data')) return ok({ response: { drive_state: { shift_state: 'P', speed: null, latitude: 40.7, longitude: -74 } } });
    return ok({}, 404);
  };
  return { f, links, calls };
}
const get = (url: string, cookie = '') => new Request(SITE + url, { headers: cookie ? { cookie } : {} });
beforeEach(() => _recent.clear());

async function connect(w: ReturnType<typeof world>) {
  const start = await handleLogin(get('/api/tesla/login'), env, { fetch: w.f, now: () => NOW });
  const to = new URL(start.headers.get('location')!), setCookie = start.headers.get('set-cookie')!;
  const cookie = setCookie.split(';')[0];
  return { start, to, setCookie, cookie, back: (c = cookie, code = 'NA_abc') =>
    handleCallback(get('/api/tesla/callback?code=' + code + '&state=' + encodeURIComponent(to.searchParams.get('state')!), c), env, { fetch: w.f, now: () => NOW }) };
}

describe('connecting from the car', () => {
  test('without the server\'s secret key, cars can\'t link themselves: the game is told it is off', async () => {
    const w = world(), { SUPABASE_SERVICE_ROLE_KEY: _, ...noKey } = env;
    const r = await handleLogin(get('/api/tesla/login'), noKey, { fetch: w.f, now: () => NOW });
    expect(r.headers.get('location')).toBe(SITE + '/?tesla=off');
    const c = await connect(w);   // started while the key was there, finished after it was taken away
    const back = await handleCallback(get('/api/tesla/callback?code=NA_x&state=' + encodeURIComponent(c.to.searchParams.get('state')!), c.cookie), noKey, { fetch: w.f, now: () => NOW });
    expect(back.headers.get('location')).toBe(SITE + '/?tesla=off');
    expect(w.links.size).toBe(0);
  });

  test('one tap: Tesla sign-in, then back to the game with a secret only this car holds', async () => {
    const w = world(), c = await connect(w);
    expect(c.start.status).toBe(303);
    expect(c.to.origin + c.to.pathname).toBe('https://auth.tesla.com/oauth2/v3/authorize');
    expect(c.to.searchParams.get('redirect_uri')).toBe(SITE + '/api/tesla/callback');
    expect(c.setCookie).toMatch(/HttpOnly/); expect(c.setCookie).toMatch(/Secure/); expect(c.setCookie).toMatch(/Path=\/api\/tesla/);
    const r = await c.back();
    const loc = r.headers.get('location')!;
    expect(loc).toMatch(/^https:\/\/car-groo\.vercel\.app\/\?tesla=linked#tesla=[A-Za-z0-9_-]{43}$/);
    expect(r.headers.get('set-cookie')).toMatch(/Max-Age=0/);
    const secret = loc.split('#tesla=')[1];
    expect([...w.links.keys()]).toEqual([secret]);
    const blob = w.links.get(secret)!;
    expect(blob).not.toContain('refresh-1');
    expect((await unseal(env, await carKey(secret), blob))?.v).toBe('5YJTEST');
    expect(await unseal(env, await carKey('x'.repeat(43)), blob)).toBeNull();
  });

  test('a sign-in started in another browser can\'t be finished here', async () => {
    const w = world(), c = await connect(w);
    expect((await c.back('groo_tesla_n=someone-else')).headers.get('location')).toBe(SITE + '/?tesla=expired');
    expect((await c.back('')).headers.get('location')).toBe(SITE + '/?tesla=expired');
    expect(w.links.size).toBe(0);
  });

  test('a family\'s state is never taken for a car\'s, and vice versa', async () => {
    const w = world();
    const fam = await makeState(env, '11111111-2222-4333-8444-555555555555', 'p', NOW, 'n1');
    const r = await handleCallback(get('/api/tesla/callback?code=NA_x&state=' + encodeURIComponent(fam), 'groo_tesla_n=n1'), env, { fetch: w.f, now: () => NOW });
    expect(r.headers.get('location')).toMatch(/\/account\?tesla=linked#11111111/);
    expect(w.links.size).toBe(0);
  });

  test('declined, busy and switched off all come back to the game, saying why', async () => {
    const w = world(), c = await connect(w);
    const declined = await handleCallback(get('/api/tesla/callback?error=access_denied&state=' + encodeURIComponent(c.to.searchParams.get('state')!), c.cookie), env, { fetch: w.f, now: () => NOW });
    expect(declined.headers.get('location')).toBe(SITE + '/?tesla=declined');
    const full = world({ full: true }), c2 = await connect(full);
    expect((await c2.back()).headers.get('location')).toBe(SITE + '/?tesla=busy');
    const off = await handleLogin(get('/api/tesla/login'), { ...env, GROO_TESLA: 'off' }, { fetch: w.f });
    expect(off.headers.get('location')).toBe(SITE + '/?tesla=off');
    expect(off.headers.get('set-cookie')).toBeNull();
  });

  test('the car reads its Tesla with "Car <secret>", never seeing its own position', async () => {
    const w = world(), c = await connect(w), secret = (await c.back()).headers.get('location')!.split('#tesla=')[1];
    const r = await handleCar(new Request(SITE + '/api/tesla/car', { method: 'POST', headers: { authorization: 'Car ' + secret }, body: '{}' }), env, { fetch: w.f, now: () => NOW });
    const b = await r.json();
    expect(b).toMatchObject({ state: 'online', gear: 'P', mph: 0 });
    expect(JSON.stringify(b)).not.toContain('40.7');
    const wrong = await handleCar(new Request(SITE + '/api/tesla/car', { method: 'POST', headers: { authorization: 'Car ' + 'y'.repeat(43) }, body: '{}' }), env, { fetch: w.f, now: () => NOW });
    expect(wrong.status).toBe(404);
    const junk = await handleCar(new Request(SITE + '/api/tesla/car', { method: 'POST', headers: { authorization: 'Car short' }, body: '{}' }), env, { fetch: w.f, now: () => NOW });
    expect(junk.status).toBe(401);
  });

  test('refreshed tokens are saved under the same car, and forgetting removes the link', async () => {
    const w = world(), secret = 'z'.repeat(43);
    w.links.set(secret, await seal(env, await carKey(secret), { r: 'refresh-old', a: 'access-old', e: NOW + 1000, region: 'na', v: '5YJTEST' }));
    const r = await handleCar(new Request(SITE + '/api/tesla/car', { method: 'POST', headers: { authorization: 'Car ' + secret }, body: '{}' }), env, { fetch: w.f, now: () => NOW });
    expect(r.status).toBe(200);
    expect((await unseal(env, await carKey(secret), w.links.get(secret)!))?.r).toBe('refresh-1');
    const f = await handleCar(new Request(SITE + '/api/tesla/car', { method: 'POST', headers: { authorization: 'Car ' + secret, 'content-type': 'application/json' }, body: '{"forget":true}' }), env, { fetch: w.f, now: () => NOW });
    expect(f.status).toBe(200);
    expect(w.links.size).toBe(0);
    const dev = await handleCar(new Request(SITE + '/api/tesla/car', { method: 'POST', headers: { authorization: 'Bearer jwt' }, body: '{"forget":true,"family":"11111111-2222-4333-8444-555555555555"}' }), env, { fetch: async () => ok({ id: 'p' }) });
    expect(dev.status).toBe(403);
  });
});

describe('the game\'s side', () => {
  test('takes the secret out of the address and cleans it', () => {
    const seen: string[] = [], hist = { replaceState: (_a: unknown, _b: string, u: string) => { seen.push(u); } };
    const s = 'a'.repeat(43);
    expect(takeConnectResult({ pathname: '/', search: '?tesla=linked', hash: '#tesla=' + s }, hist)).toEqual({ outcome: 'linked', secret: s });
    expect(seen).toEqual(['/']);
    expect(takeConnectResult({ pathname: '/', search: '?sim=sample&tesla=declined', hash: '' }, hist)).toEqual({ outcome: 'declined', secret: null });
    expect(seen[1]).toBe('/?sim=sample');
    expect(takeConnectResult({ pathname: '/', search: '?tesla=linked', hash: '#tesla=short' }, hist)).toEqual({ outcome: 'failed', secret: null });
    expect(takeConnectResult({ pathname: '/', search: '?tesla=whatever', hash: '' }, hist)).toEqual({ outcome: 'failed', secret: null });
    expect(takeConnectResult({ pathname: '/', search: '', hash: '#tesla=' + s }, hist)).toBeNull();
    expect(carToken(s)).toBe('Car ' + s);
    expect(carToken(null)).toBeNull();
  });
  test('forgetting asks our server, never Tesla', async () => {
    const urls: string[] = [];
    expect(await forgetCarLink('a'.repeat(43), async u => { urls.push(String(u)); return ok({ state: 'not_linked' }); })).toBe(true);
    expect(urls).toEqual(['/api/tesla/car']);
  });
});
