// The Tesla link's server (src/server/tesla.ts), against a fake Tesla and a fake database. Nothing leaves the test.
import { beforeEach, describe, expect, test } from 'vitest';
import { _recent, carState, handleCallback, handleCar, handleLogin, handleRegister, makeState, readState, seal, unseal } from '../../src/server/tesla';

const FAM = '11111111-2222-4333-8444-555555555555', OTHER = '99999999-2222-4333-8444-555555555555';
const env = { GROO_TESLA: 'on', TESLA_CLIENT_ID: 'cid', TESLA_CLIENT_SECRET: 's3cret', SUPABASE_URL: 'https://db.test', SUPABASE_PUBLISHABLE_KEY: 'pk', TESLA_SITE: 'https://car-groo.vercel.app' };
const NOW = 1_800_000_000_000;
const post = (url: string, body: unknown, auth = 'Bearer jwt') => new Request('https://car-groo.vercel.app' + url, { method: 'POST', headers: { authorization: auth, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const ok = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

// One fake world: our database (rpc and auth) and Tesla (token and fleet). It records every call.
function world(o: { blob?: string | null; spend?: boolean; fleetStatus?: number; drive?: Record<string, unknown>; perms?: string[]; manager?: boolean } = {}) {
  const calls: { url: string; body: string; auth: string | null }[] = [];
  let blob = o.blob ?? null;
  const f: typeof fetch = async (u, i) => {
    const url = String(u), body = typeof i?.body === 'string' ? i.body : i?.body ? String(i.body) : '', auth = new Headers(i?.headers).get('authorization');
    calls.push({ url, body, auth });
    if (url.endsWith('/auth/v1/user')) return auth === 'Bearer jwt' ? ok({ id: 'parent-1' }) : ok({}, 401);
    if (url.includes('/rest/v1/rpc/')) {
      const fn = url.split('/').pop(), a = JSON.parse(body || '{}');
      if (fn === 'device_call' && a.p_op === 'whoami') return a.p_token === 'car-secret-0123456789' ? ok({ family: FAM, device: 'd1' }) : ok({ code: '42501' }, 400);
      if (fn === 'tesla_link_status') return o.manager === false ? ok({ code: '42501' }, 403) : ok({ linked: !!blob });
      if (fn === 'tesla_link_get' || (fn === 'device_call' && a.p_op === 'tesla_get')) return ok(blob);
      if (fn === 'tesla_link_save') { blob = a.p_sealed; return new Response('', { status: 200 }); }
      if (fn === 'device_call' && a.p_op === 'tesla_save') { blob = a.p_args.p_sealed; return ok(null); }
      if (fn === 'tesla_spend' || (fn === 'device_call' && a.p_op === 'tesla_spend')) return ok(o.spend ?? true);
      if (fn === 'my_admin_permissions') return ok(o.perms ?? []);
    }
    if (url.endsWith('/oauth2/v3/token')) {
      const p = new URLSearchParams(body);
      return ok({ access_token: 'access-' + p.get('grant_type'), refresh_token: p.get('grant_type') === 'client_credentials' ? undefined : 'refresh-new', expires_in: 28800 });
    }
    if (url.endsWith('/api/1/vehicles')) return ok({ response: [{ vin: '5YJTEST', id_s: '123' }] });
    if (url.includes('/vehicle_data')) return o.fleetStatus && o.fleetStatus !== 200 ? ok({}, o.fleetStatus) : ok({ response: { drive_state: o.drive ?? { shift_state: 'D', speed: 41, heading: 90, latitude: 40.7, longitude: -74, active_route_destination: 'Grandma', active_route_minutes_to_arrival: 23.5, active_route_miles_to_arrival: 18.2, active_route_traffic_minutes_delay: 2, active_route_latitude: 41, active_route_longitude: -73 } } });
    if (url.includes('/partner_accounts')) return ok({ response: {} });
    return ok({}, 404);
  };
  return { f, calls, blob: () => blob };
}
const fresh = (e = NOW + 3600_000) => seal(env, FAM, { r: 'refresh-old', a: 'access-old', e, region: 'na', v: '5YJTEST' });
beforeEach(() => _recent.clear());

describe('sealing', () => {
  test('a blob opens only with the same secret and the same family', async () => {
    const b = await fresh();
    expect(b).not.toContain('refresh-old');
    expect((await unseal(env, FAM, b))?.r).toBe('refresh-old');
    expect(await unseal(env, OTHER, b)).toBeNull();
    expect(await unseal({ ...env, TESLA_CLIENT_SECRET: 'other' }, FAM, b)).toBeNull();
    expect(await unseal(env, FAM, b.slice(0, -4) + 'AAAA')).toBeNull();
  });
  test('the sign-in state is signed and expires', async () => {
    const s = await makeState(env, FAM, 'parent-1', NOW);
    expect(await readState(env, s, NOW + 1000)).toMatchObject({ f: FAM, u: 'parent-1' });
    expect(await readState(env, s, NOW + 11 * 60_000)).toBeNull();
    const [body] = s.split('.');
    const forged = Buffer.from(JSON.stringify({ f: OTHER, u: 'x', x: NOW + 60000, n: 'a' })).toString('base64url');
    expect(await readState(env, forged + '.' + s.split('.')[1], NOW)).toBeNull();
    expect(await readState(env, body, NOW)).toBeNull();
  });
});

describe('linking', () => {
  test('off until GROO_TESLA=on and both keys are set', async () => {
    const w = world();
    expect((await handleLogin(post('/api/tesla/login', { family: FAM }), { ...env, GROO_TESLA: undefined }, { fetch: w.f })).status).toBe(503);
    expect((await handleLogin(post('/api/tesla/login', { family: FAM }), { ...env, TESLA_CLIENT_SECRET: undefined }, { fetch: w.f })).status).toBe(503);
    expect(w.calls).toHaveLength(0);
  });
  test('a parent gets Tesla\'s sign-in page with read-only scopes and our redirect', async () => {
    const r = await handleLogin(post('/api/tesla/login', { family: FAM }), env, { fetch: world().f, now: () => NOW });
    const u = new URL((await r.json()).url);
    expect(u.origin + u.pathname).toBe('https://auth.tesla.com/oauth2/v3/authorize');
    expect(u.searchParams.get('redirect_uri')).toBe('https://car-groo.vercel.app/api/tesla/callback');
    expect(u.searchParams.get('scope')).toBe('openid offline_access vehicle_device_data vehicle_location');
    expect(u.searchParams.get('scope')).not.toMatch(/cmds/);
    expect(await readState(env, u.searchParams.get('state')!, NOW)).toMatchObject({ f: FAM, u: 'parent-1' });
  });
  test('only a parent of that family, never a car or a stranger', async () => {
    expect((await handleLogin(post('/api/tesla/login', { family: FAM }), env, { fetch: world({ manager: false }).f })).status).toBe(403);
    expect((await handleLogin(post('/api/tesla/login', { family: FAM }, 'Device car-secret-0123456789'), env, { fetch: world().f })).status).toBe(403);
    expect((await handleLogin(post('/api/tesla/login', { family: FAM }, 'Bearer nope'), env, { fetch: world().f })).status).toBe(401);
    expect((await handleLogin(post('/api/tesla/login', { family: 'x' }), env, { fetch: world().f })).status).toBe(400);
  });
  test('the callback swaps the code, finds the car and hands back a sealed blob in the fragment', async () => {
    const w = world(), state = await makeState(env, FAM, 'parent-1', NOW);
    const r = await handleCallback(new Request('https://car-groo.vercel.app/api/tesla/callback?code=NA_abc&state=' + state), env, { fetch: w.f, now: () => NOW });
    expect(r.status).toBe(303);
    const loc = r.headers.get('location')!;
    expect(loc.startsWith('https://car-groo.vercel.app/account?tesla=linked#' + FAM + '.v1.')).toBe(true);
    expect(loc).not.toMatch(/refresh|access/);
    const opened = await unseal(env, FAM, loc.split('#')[1].slice(FAM.length + 1));
    expect(opened).toMatchObject({ r: 'refresh-new', region: 'na', v: '5YJTEST' });
    const tok = new URLSearchParams(w.calls.find(c => c.url.endsWith('/token'))!.body);
    expect(tok.get('grant_type')).toBe('authorization_code');
    expect(tok.get('audience')).toBe('https://fleet-api.prd.na.vn.cloud.tesla.com');
    expect(tok.get('redirect_uri')).toBe('https://car-groo.vercel.app/api/tesla/callback');
  });
  test('a forged or old state, or a refusal, links nothing', async () => {
    const w = world();
    const go = async (q: string) => (await handleCallback(new Request('https://car-groo.vercel.app/api/tesla/callback?' + q), env, { fetch: w.f, now: () => NOW })).headers.get('location');
    expect(await go('code=NA_abc&state=bad.sig')).toMatch(/tesla=expired$/);
    expect(await go('error=access_denied&state=x')).toMatch(/tesla=declined$/);
    expect(await go('code=NA_abc&state=' + await makeState(env, FAM, 'p', NOW - 11 * 60_000))).toMatch(/tesla=expired$/);
    expect(w.calls).toHaveLength(0);
  });
});

describe('reading the car', () => {
  test('a linked car gets gear, speed and route, never the car\'s own position, and it costs one request', async () => {
    const w = world({ blob: await fresh() });
    const r = await handleCar(post('/api/tesla/car', {}, 'Device car-secret-0123456789'), env, { fetch: w.f, now: () => NOW });
    const out = await r.json();
    expect(out).toEqual({ state: 'online', gear: 'D', mph: 41, heading: 90, route: { destination: 'Grandma', minutes: 23.5, miles: 18.2, trafficMinutes: 2, lat: 41, lon: -73 } });
    expect(JSON.stringify(out)).not.toContain('40.7');
    expect(w.calls.filter(c => c.url.includes('vehicle_data'))).toHaveLength(1);
    expect(w.calls.find(c => c.url.includes('vehicle_data'))!.url).toContain('endpoints=drive_state%3Blocation_data');
    expect(w.calls.some(c => c.url.includes('wake_up'))).toBe(false);
  });
  test('asks Tesla once for screens that ask together', async () => {
    const w = world({ blob: await fresh() });
    for (let i = 0; i < 3; i++) await handleCar(post('/api/tesla/car', {}, 'Device car-secret-0123456789'), env, { fetch: w.f, now: () => NOW + i * 1000 });
    expect(w.calls.filter(c => c.url.includes('vehicle_data'))).toHaveLength(1);
  });
  test('an asleep car stays asleep', async () => {
    const w = world({ blob: await fresh(), fleetStatus: 408 });
    expect(await (await handleCar(post('/api/tesla/car', { family: FAM }), env, { fetch: w.f, now: () => NOW })).json()).toEqual({ state: 'asleep' });
    expect(w.calls.some(c => c.url.includes('wake'))).toBe(false);
  });
  test('stops at the daily budget without asking Tesla', async () => {
    const w = world({ blob: await fresh(), spend: false });
    const r = await handleCar(post('/api/tesla/car', { family: FAM }), env, { fetch: w.f, now: () => NOW });
    expect(r.status).toBe(429);
    expect(w.calls.some(c => c.url.includes('vehicle_data'))).toBe(false);
  });
  test('refreshes an expiring token first and saves the rotated pair, sealed', async () => {
    const w = world({ blob: await fresh(NOW + 10_000) });
    await handleCar(post('/api/tesla/car', {}, 'Device car-secret-0123456789'), env, { fetch: w.f, now: () => NOW });
    const saved = await unseal(env, FAM, w.blob()!);
    expect(saved).toMatchObject({ r: 'refresh-new', a: 'access-refresh_token' });
    expect(w.blob()).not.toContain('refresh-new');
  });
  test('no Tesla linked, a stranger, or a blob from another family', async () => {
    expect((await handleCar(post('/api/tesla/car', { family: FAM }), env, { fetch: world().f })).status).toBe(404);
    expect((await handleCar(post('/api/tesla/car', {}, 'Device wrong-secret-0123456'), env, { fetch: world().f })).status).toBe(401);
    const stolen = await seal(env, OTHER, { r: 'x', a: 'y', e: NOW + 3600_000, region: 'na', v: 'V' });
    expect((await handleCar(post('/api/tesla/car', { family: FAM }), env, { fetch: world({ blob: stolen }).f, now: () => NOW })).status).toBe(404);
  });
  test('reads the gear from drive_state, and nothing it should not', () => {
    expect(carState({ drive_state: { shift_state: null, speed: null } })).toEqual({ state: 'online', gear: null, mph: null, heading: null, route: null });
    expect(carState({ drive_state: { shift_state: 'P' } })).toMatchObject({ gear: 'P', mph: 0 });
    expect(carState({ drive_state: { shift_state: 'X' } })).toMatchObject({ gear: null });
  });
});

describe('registering with Tesla', () => {
  test('needs config.manage', async () => {
    expect((await handleRegister(post('/api/tesla/register', {}), env, { fetch: world({ perms: ['content.read'] }).f })).status).toBe(403);
  });
  test('gets a partner token and registers the bare domain', async () => {
    const w = world({ perms: ['config.manage'] });
    const r = await handleRegister(post('/api/tesla/register', {}), env, { fetch: w.f });
    expect(await r.json()).toMatchObject({ region: 'na', domain: 'car-groo.vercel.app', registered: true, key_on_file: true });
    const reg = w.calls.find(c => c.url.endsWith('/api/1/partner_accounts'))!;
    expect(JSON.parse(reg.body)).toEqual({ domain: 'car-groo.vercel.app' });
    expect(new URLSearchParams(w.calls.find(c => c.url.endsWith('/token'))!.body).get('grant_type')).toBe('client_credentials');
  });
});

describe('the game\'s client', async () => {
  const { teslaCar } = await import('../../src/backend/tesla');
  const reply = (b: unknown, status = 200): typeof fetch => async () => new Response(JSON.stringify(b), { status });
  test('asks the server, not Tesla, and reuses a fresh reading', async () => {
    let n = 0, url = '';
    const f: typeof fetch = async u => { n++; url = String(u); return new Response(JSON.stringify({ state: 'online', gear: 'P', mph: 0, heading: null, route: { destination: 'Park', minutes: 5, miles: 2, trafficMinutes: 0, lat: 1, lon: 2 } })); };
    let t = 0; const car = teslaCar({ token: () => 'Device x', fetch: f, now: () => t });
    expect(await car.gear()).toBe('P');
    expect((await car.route())?.destination).toBe('Park');
    t = 10000; await car.gear();
    expect(n).toBe(1);
    expect(url).toBe('/api/tesla/car');
    t = 20000; await car.gear();
    expect(n).toBe(2);
  });
  test('no token, no ask; not linked stops asking', async () => {
    let n = 0; const f: typeof fetch = async () => { n++; return new Response(JSON.stringify({ state: 'not_linked' }), { status: 404 }); };
    expect(await teslaCar({ token: () => null, fetch: f }).gear()).toBeNull();
    expect(n).toBe(0);
    let t = 0; const car = teslaCar({ token: () => 'Device x', fetch: f, now: () => t });
    await car.gear(); t = 60000; await car.gear();
    expect(n).toBe(1);
    expect(car.stopped()).toBe(true);
  });
  test('asleep or over budget means "can\'t say", never Park', async () => {
    expect(await teslaCar({ token: () => 'Device x', fetch: reply({ state: 'asleep' }) }).gear()).toBeNull();
    expect(await teslaCar({ token: () => 'Device x', fetch: reply({ state: 'budget' }, 429) }).gear()).toBeNull();
  });
});
