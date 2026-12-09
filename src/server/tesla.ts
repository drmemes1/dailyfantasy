// The family's Tesla, read live through Tesla's Fleet API (docs/TESLA.md). Behind the teslaLink flag; the server
// answers only with GROO_TESLA=on. Keys live only in Vercel: TESLA_CLIENT_ID and TESLA_CLIENT_SECRET.
// Groo only reads: no commands, and it never wakes the car, so it needs no private key (docs/TESLA.md).
//
//   POST /api/tesla/login     a parent (Bearer) asks for Tesla's sign-in page for one family
//   GET  /api/tesla/login     the car itself, parked, opens Tesla's sign-in page (one tap, no account: "Connecting
//                             from the car" in docs/TESLA.md)
//   GET  /api/tesla/callback  Tesla sends the grown-up back; the tokens are sealed and saved for the family, or for the car
//   POST /api/tesla/car       the game ("Car <secret>", "Device <secret>", or a parent) asks for gear, speed and route;
//                             {forget:true} with "Car <secret>" removes that car's link
//   POST /api/tesla/register  once, by an admin with config.manage: registers our domain with Tesla
//
// Tokens are sealed with AES-GCM under a key derived from TESLA_CLIENT_SECRET, bound to the family's id, so the
// database and the browser only ever hold a blob that nothing but this server can open. Location, speed, gear and
// route are used for the answer and forgotten: nothing about where the car is or goes is logged or stored.
import { json, metric, type Env } from './guard.js';

export const REDIRECT_PATH = '/api/tesla/callback';
export const SCOPES = ['openid', 'offline_access', 'vehicle_device_data', 'vehicle_location'];
export const FLEET: Record<string, string> = {
  na: 'https://fleet-api.prd.na.vn.cloud.tesla.com',
  eu: 'https://fleet-api.prd.eu.vn.cloud.tesla.com',
};
export const TOKEN_URL = 'https://fleet-auth.prd.vn.cloud.tesla.com/oauth2/v3/token';
export const AUTHORIZE_URL = 'https://auth.tesla.com/oauth2/v3/authorize';
const CACHE_MS = 20000, STATE_MS = 10 * 60 * 1000, UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Deps = { fetch?: typeof fetch; now?: () => number };
export type Sealed = { r: string; a: string; e: number; region: string; v: string };
export type CarState =
  | { state: 'online'; gear: 'P' | 'R' | 'N' | 'D' | null; mph: number | null; heading: number | null;
      route: null | { destination: string | null; minutes: number | null; miles: number | null; trafficMinutes: number | null; lat: number | null; lon: number | null } }
  | { state: 'asleep' };

const site = (env: Env) => (env.TESLA_SITE || 'https://car-groo.vercel.app').replace(/\/$/, '');
const redirect = (env: Env) => site(env) + REDIRECT_PATH;
const enc = new TextEncoder(), dec = new TextDecoder();
const b64u = (b: Uint8Array) => Buffer.from(b).toString('base64url');
const unb64u = (s: string) => new Uint8Array(Buffer.from(s, 'base64url'));

// ---------------------------------------------------------------------------------------------------- sealing
async function keys(env: Env) {
  const secret = env.TESLA_CLIENT_SECRET;
  if (!secret) throw new Error('no secret');
  const base = await crypto.subtle.importKey('raw', enc.encode(secret), 'HKDF', false, ['deriveKey']);
  const derive = (info: string, alg: AesKeyGenParams | HmacImportParams, use: KeyUsage[]) =>
    crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('groo-tesla'), info: enc.encode(info) }, base, alg, false, use);
  return {
    box: await derive('tokens-v1', { name: 'AES-GCM', length: 256 }, ['encrypt', 'decrypt']),
    mac: await derive('state-v1', { name: 'HMAC', hash: 'SHA-256', length: 256 }, ['sign', 'verify']),
  };
}
export async function seal(env: Env, family: string, s: Sealed): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(family) }, (await keys(env)).box, enc.encode(JSON.stringify(s))));
  return 'v1.' + b64u(iv) + '.' + b64u(ct);
}
export async function unseal(env: Env, family: string, blob: string): Promise<Sealed | null> {
  const [v, iv, ct] = String(blob || '').split('.');
  if (v !== 'v1' || !iv || !ct) return null;
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv), additionalData: enc.encode(family) }, (await keys(env)).box, unb64u(ct));
    return JSON.parse(dec.decode(pt)) as Sealed;
  } catch { return null; }
}
// The OAuth state: which family and parent asked (or 'car' for a car linking itself), until when, and a one-time
// value, signed so Tesla's redirect can't be forged. For a car, the one-time value is also in a cookie on that browser,
// so a sign-in started anywhere else can't be finished in this car.
export async function makeState(env: Env, family: string, user: string, now: number, nonce = b64u(crypto.getRandomValues(new Uint8Array(9)))) {
  const body = b64u(enc.encode(JSON.stringify({ f: family, u: user, x: now + STATE_MS, n: nonce })));
  return body + '.' + b64u(new Uint8Array(await crypto.subtle.sign('HMAC', (await keys(env)).mac, enc.encode(body))));
}
export async function readState(env: Env, state: string, now: number): Promise<{ f: string; u: string; n: string } | null> {
  const [body, sig] = String(state || '').split('.');
  if (!body || !sig) return null;
  try {
    if (!await crypto.subtle.verify('HMAC', (await keys(env)).mac, unb64u(sig), enc.encode(body))) return null;
    const s = JSON.parse(dec.decode(unb64u(body)));
    return s.x > now && (UUID.test(s.f) || s.f === 'car') ? { f: s.f, u: s.u, n: String(s.n || '') } : null;
  } catch { return null; }
}
/** A car's own link is sealed and cached under 'car:' and the hash of its secret, never the secret itself. */
export async function carKey(token: string) {
  return 'car:' + b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)))).slice(0, 32);
}
const NONCE_COOKIE = 'groo_tesla_n';
const cookie = (req: Request, name: string) => (req.headers.get('cookie') || '').split(/;\s*/).map(c => c.split('=')).find(([k]) => k === name)?.[1] || '';

// ---------------------------------------------------------------------------------------------------- our database
// 'car': a car paired to a family; 'own': a car with its own one-tap link (family is then its carKey).
type Caller = { kind: 'parent'; jwt: string; user: string; family: string } | { kind: 'car'; token: string; family: string } | { kind: 'own'; token: string; family: string };
function db(env: Env, d: Deps) {
  const url = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || '').replace(/\/$/, ''), key = env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
  // The server-only secret key (docs/SECURITY.md), for the one step nobody else may take: creating a car's own link.
  // A legacy JWT-style key also goes in Authorization; a new sb_secret_ key goes in apikey alone.
  const secret = env.SUPABASE_SERVICE_ROLE_KEY || '';
  const call = async (fn: string, args: unknown, jwt?: string, asServer = false) => {
    const headers: Record<string, string> = asServer
      ? { apikey: secret, 'content-type': 'application/json', ...(secret.startsWith('sb_secret_') ? {} : { authorization: 'Bearer ' + secret }) }
      : { apikey: key, 'content-type': 'application/json', ...(jwt ? { authorization: 'Bearer ' + jwt } : {}) };
    const r = await (d.fetch ?? fetch)(url + '/rest/v1/rpc/' + fn, { method: 'POST', headers, body: JSON.stringify(args) });
    if (!r.ok) throw Object.assign(new Error('db ' + r.status), { status: r.status });
    const t = await r.text(); return t ? JSON.parse(t) : null;
  };
  const viaCar = (c: Extract<Caller, { kind: 'car' }>, op: string, a: Record<string, unknown> = {}) => call('device_call', { p_token: c.token, p_op: op, p_args: a });
  return {
    ready: !!url && !!key,
    /** Cars can link themselves only where the server holds the secret key. */
    canCreate: !!url && !!key && !!secret,
    whoami: (token: string) => call('device_call', { p_token: token, p_op: 'whoami', p_args: {} }) as Promise<{ family?: string }>,
    user: async (jwt: string) => { const r = await (d.fetch ?? fetch)(url + '/auth/v1/user', { headers: { apikey: key, authorization: 'Bearer ' + jwt } }); return r.ok ? ((await r.json()) as { id?: string }).id || null : null; },
    status: (jwt: string, family: string) => call('tesla_link_status', { p_family: family }, jwt),
    permissions: (jwt: string) => call('my_admin_permissions', {}, jwt) as Promise<string[]>,
    get: (c: Caller) => (c.kind === 'own' ? call('tesla_car_get', { p_token: c.token }) : c.kind === 'car' ? viaCar(c, 'tesla_get') : call('tesla_link_get', { p_family: c.family }, c.jwt)) as Promise<string | null>,
    save: (c: Caller, blob: string) => c.kind === 'own' ? call('tesla_car_save', { p_token: c.token, p_sealed: blob }) : c.kind === 'car' ? viaCar(c, 'tesla_save', { p_sealed: blob }) : call('tesla_link_save', { p_family: c.family, p_sealed: blob }, c.jwt),
    spend: (c: Caller, n = 1) => (c.kind === 'own' ? call('tesla_car_spend', { p_token: c.token, p_n: n }) : c.kind === 'car' ? viaCar(c, 'tesla_spend', { p_n: n }) : call('tesla_spend', { p_family: c.family, p_n: n }, c.jwt)) as Promise<boolean>,
    create: (token: string, blob: string) => call('tesla_car_create', { p_token: token, p_sealed: blob }, undefined, true),
    forget: (token: string) => call('tesla_car_forget', { p_token: token }),
  };
}

const TOKEN = /^[A-Za-z0-9_-]{40,200}$/;
/** Who is calling: a car with its own link ("Car <secret>"), a paired car ("Device <secret>") or a signed-in parent ("Bearer <session>") naming a family. */
async function caller(req: Request, env: Env, d: Deps, family?: string): Promise<Caller | Response> {
  const auth = req.headers.get('authorization') || '', D = db(env, d);
  if (!D.ready) return json(503, { error: 'accounts are not set up' });
  try {
    if (auth.startsWith('Car ')) {
      const token = auth.slice(4).trim();
      return TOKEN.test(token) ? { kind: 'own', token, family: await carKey(token) } : json(401, { error: 'connect the Tesla again', state: 'not_linked' });
    }
    if (auth.startsWith('Device ')) {
      const token = auth.slice(7).trim();
      if (!/^[A-Za-z0-9_-]{16,200}$/.test(token)) return json(401, { error: 'link this car again' });
      const w = await D.whoami(token).catch(() => null);
      return w && w.family ? { kind: 'car', token, family: w.family } : json(401, { error: 'link this car again' });
    }
    if (auth.startsWith('Bearer ')) {
      const jwt = auth.slice(7).trim(), user = await D.user(jwt);
      if (!user) return json(401, { error: 'sign in again' });
      if (!family || !UUID.test(family)) return json(400, { error: 'which family?' });
      return { kind: 'parent', jwt, user, family };
    }
  } catch { return json(502, { error: 'could not check the sign-in' }); }
  return json(401, { error: 'sign in first' });
}
const off = (env: Env) => env.GROO_TESLA !== 'on' || !env.TESLA_CLIENT_ID || !env.TESLA_CLIENT_SECRET;
async function body(req: Request): Promise<Record<string, unknown>> {
  if (Number(req.headers.get('content-length') || 0) > 2048) return {};
  try { const b = await req.json(); return b && typeof b === 'object' ? b as Record<string, unknown> : {}; } catch { return {}; }
}

// ---------------------------------------------------------------------------------------------------- Tesla
async function token(env: Env, d: Deps, form: Record<string, string>) {
  const r = await (d.fetch ?? fetch)(TOKEN_URL, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form) });
  if (!r.ok) throw Object.assign(new Error('tesla token ' + r.status), { status: r.status });
  return await r.json() as { access_token: string; refresh_token?: string; expires_in: number };
}
async function fleet(d: Deps, region: string, path: string, access: string, init: RequestInit = {}) {
  return (d.fetch ?? fetch)((FLEET[region] || FLEET.na) + path, { ...init, headers: { authorization: 'Bearer ' + access, 'content-type': 'application/json', ...(init.headers || {}) } });
}
const regionOf = (code: string) => { const r = code.split('_')[0].toLowerCase(); return FLEET[r] ? r : 'na'; };

const signIn = async (env: Env, family: string, user: string, now: number, nonce?: string) => AUTHORIZE_URL + '?' + new URLSearchParams({
  response_type: 'code', client_id: env.TESLA_CLIENT_ID!, redirect_uri: redirect(env), scope: SCOPES.join(' '),
  state: await makeState(env, family, user, now, nonce), prompt_missing_scopes: 'true' });
const toGame = (env: Env, q: string, frag = '', clear = false) => new Response(null, { status: 303, headers: {
  location: site(env) + '/?tesla=' + q + frag, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
  ...(clear ? { 'set-cookie': NONCE_COOKIE + '=; Path=/api/tesla; Max-Age=0; HttpOnly; Secure; SameSite=Lax' } : {}) } });

// GET /api/tesla/login: the car itself, parked, opens this address (a plain link, no account). It goes straight to
// Tesla's sign-in page, with a one-time value in a cookie that only this browser holds.
export async function handleCarLogin(_req: Request, env: Env, d: Deps = {}): Promise<Response> {
  if (off(env)) return toGame(env, 'off');
  if (!db(env, d).canCreate) return toGame(env, 'off');
  const nonce = b64u(crypto.getRandomValues(new Uint8Array(18)));
  return new Response(null, { status: 303, headers: { location: await signIn(env, 'car', '', (d.now ?? Date.now)(), nonce), 'cache-control': 'no-store',
    'referrer-policy': 'no-referrer', 'set-cookie': NONCE_COOKIE + '=' + nonce + '; Path=/api/tesla; Max-Age=600; HttpOnly; Secure; SameSite=Lax' } });
}

// POST /api/tesla/login {family}: the address of Tesla's sign-in page, for a parent of that family.
export async function handleLogin(req: Request, env: Env, d: Deps = {}): Promise<Response> {
  if (req.method === 'GET') return handleCarLogin(req, env, d);
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (off(env)) return json(503, { error: 'not switched on' });
  const b = await body(req), c = await caller(req, env, d, String(b.family || ''));
  if (c instanceof Response) return c;
  if (c.kind !== 'parent') return json(403, { error: 'a parent links the Tesla' });
  try { await db(env, d).status(c.jwt, c.family); } catch { return json(403, { error: 'only a parent or guardian of this family can link a Tesla' }); }
  return json(200, { url: await signIn(env, c.family, c.user, (d.now ?? Date.now)()) });
}

// GET /api/tesla/callback?code&state: swap the code for tokens, find the car, seal both.
//   * a family's link: the blob goes to the account page in the address's fragment (never sent to any server), which
//     saves it with the parent's own session;
//   * a car's own link: a new random secret for this car, the blob saved under its hash, and the secret handed to the
//     game in the fragment, where it is kept on this device only.
export async function handleCallback(req: Request, env: Env, d: Deps = {}): Promise<Response> {
  const u = new URL(req.url), st = await readState(env, u.searchParams.get('state') || '', (d.now ?? Date.now)()), code = u.searchParams.get('code') || '';
  const own = st?.f === 'car';
  const back = (q: string, frag = '') => own ? toGame(env, q, frag, true)
    : new Response(null, { status: 303, headers: { location: site(env) + '/account?tesla=' + q + frag, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  if (off(env)) return back('off');
  if (u.searchParams.get('error')) return back('declined');
  if (!st || !code) return back('expired');
  if (own && (!st.n || cookie(req, NONCE_COOKIE) !== st.n)) return back('expired');
  if (own && !db(env, d).canCreate) return back('off');
  const region = regionOf(code), t0 = Date.now();
  try {
    const t = await token(env, d, { grant_type: 'authorization_code', client_id: env.TESLA_CLIENT_ID!, client_secret: env.TESLA_CLIENT_SECRET!, code, audience: FLEET[region], redirect_uri: redirect(env) });
    if (!t.refresh_token) return back('failed');
    const r = await fleet(d, region, '/api/1/vehicles', t.access_token);
    const cars = r.ok ? ((await r.json()) as { response?: { vin?: string; id_s?: string }[] }).response || [] : [];
    metric({ service: 'tesla', provider: 'link', ok: r.ok, ms: Date.now() - t0, units: cars.length });
    const car = cars[0];
    if (!car || !(car.vin || car.id_s)) return back('nocar');
    const s: Sealed = { r: t.refresh_token, a: t.access_token, e: (d.now ?? Date.now)() + t.expires_in * 1000, region, v: String(car.vin || car.id_s) };
    if (own) {
      const secret = b64u(crypto.getRandomValues(new Uint8Array(32)));
      try { await db(env, d).create(secret, await seal(env, await carKey(secret), s)); } catch { return back('busy'); }
      return back('linked', '#tesla=' + secret);
    }
    const blob = await seal(env, st.f, s);
    return back('linked', '#' + st.f + '.' + blob);
  } catch { metric({ service: 'tesla', provider: 'link', ok: false, ms: Date.now() - t0 }); return back('failed'); }
}

// A short memory per family, so several screens asking at once make one paid request. Holds no location.
const recent = new Map<string, { at: number; out: CarState }>();
export const _recent = recent;   // for tests

/** What the game may know, from Tesla's drive_state: gear, speed, heading and the active route. Never the car's own position. */
export function carState(v: Record<string, any>): CarState {
  const ds = (v && v.drive_state) || {}, n = (x: unknown) => typeof x === 'number' && isFinite(x) ? x : null;
  const gear = ['P', 'R', 'N', 'D'].includes(ds.shift_state) ? ds.shift_state : null;
  const dest = typeof ds.active_route_destination === 'string' ? ds.active_route_destination.slice(0, 80) : null;
  const hasRoute = dest != null || n(ds.active_route_minutes_to_arrival) != null;
  return { state: 'online', gear, mph: n(ds.speed) ?? (gear === 'P' ? 0 : null), heading: n(ds.heading),
    route: hasRoute ? { destination: dest, minutes: n(ds.active_route_minutes_to_arrival), miles: n(ds.active_route_miles_to_arrival),
      trafficMinutes: n(ds.active_route_traffic_minutes_delay), lat: n(ds.active_route_latitude), lon: n(ds.active_route_longitude) } : null };
}

// POST /api/tesla/car [{family}]: the car's gear, speed and route right now, or "asleep". One paid request at most.
export async function handleCar(req: Request, env: Env, d: Deps = {}): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (off(env)) return json(503, { error: 'not switched on' });
  const b = await body(req), c = await caller(req, env, d, String(b.family || ''));
  if (c instanceof Response) return c;
  if (b.forget === true) {
    if (c.kind !== 'own') return json(403, { error: 'unlink the Tesla on the account page' });
    recent.delete(c.family);
    try { await db(env, d).forget(c.token); return json(200, { state: 'not_linked' }); } catch { return json(502, { error: 'could not forget the link' }); }
  }
  const now = (d.now ?? Date.now)(), hit = recent.get(c.family);
  if (hit && now - hit.at < CACHE_MS) return json(200, hit.out);
  const D = db(env, d), t0 = Date.now();
  try {
    const blob = await D.get(c).catch(e => { if (e.status === 400 || e.status === 403) return null; throw e; });
    const s = blob ? await unseal(env, c.family, blob) : null;
    if (!s) return json(404, { error: 'no Tesla linked', state: 'not_linked' });
    if (s.e - now < 60000) {   // refresh first; Tesla's refresh tokens rotate, so the new pair is saved at once
      const t = await token(env, d, { grant_type: 'refresh_token', client_id: env.TESLA_CLIENT_ID!, refresh_token: s.r });
      Object.assign(s, { a: t.access_token, r: t.refresh_token || s.r, e: now + t.expires_in * 1000 });
      await D.save(c, await seal(env, c.family, s));
    }
    if (!await D.spend(c, 1)) { metric({ service: 'tesla', provider: 'budget', ok: false, ms: 0 }); return json(429, { error: 'today\'s Tesla budget is used up', state: 'budget' }); }
    const r = await fleet(d, s.region, '/api/1/vehicles/' + encodeURIComponent(s.v) + '/vehicle_data?endpoints=' + encodeURIComponent('drive_state;location_data'), s.a);
    let out: CarState;
    if (r.status === 408) out = { state: 'asleep' };   // never woken: Groo waits for the family to drive
    else if (r.status === 401) return json(401, { error: 'link the Tesla again', state: 'relink' });
    else if (!r.ok) { metric({ service: 'tesla', provider: 'fleet', ok: false, ms: Date.now() - t0, why: String(r.status) }); return json(502, { error: 'Tesla did not answer' }); }
    else out = carState(((await r.json()) as { response?: Record<string, unknown> }).response || {});
    metric({ service: 'tesla', provider: 'fleet', ok: true, ms: Date.now() - t0, why: out.state });
    recent.set(c.family, { at: now, out });
    return json(200, out);
  } catch (e) {
    const st = (e as { status?: number }).status;
    metric({ service: 'tesla', provider: 'fleet', ok: false, ms: Date.now() - t0, why: st ? String(st) : 'error' });
    return st === 400 || st === 401 ? json(401, { error: 'link the Tesla again', state: 'relink' }) : json(502, { error: 'Tesla did not answer' });
  }
}

// POST /api/tesla/register {region?}: once per region, by an admin. Tesla checks our public key at
// https://<site>/.well-known/appspecific/com.tesla.3p.public-key.pem before it accepts the domain.
export async function handleRegister(req: Request, env: Env, d: Deps = {}): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (off(env)) return json(503, { error: 'not switched on' });
  const auth = req.headers.get('authorization') || '', jwt = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!jwt) return json(401, { error: 'sign in first' });
  const perms = await db(env, d).permissions(jwt).catch(() => [] as string[]);
  if (!perms.includes('config.manage') && !perms.includes('*')) return json(403, { error: 'needs config.manage' });
  const b = await body(req), region = FLEET[String(b.region)] ? String(b.region) : 'na', domain = new URL(site(env)).host;
  try {
    const t = await token(env, d, { grant_type: 'client_credentials', client_id: env.TESLA_CLIENT_ID!, client_secret: env.TESLA_CLIENT_SECRET!, audience: FLEET[region], scope: 'openid vehicle_device_data vehicle_location' });
    const reg = await fleet(d, region, '/api/1/partner_accounts', t.access_token, { method: 'POST', body: JSON.stringify({ domain }) });
    const check = await fleet(d, region, '/api/1/partner_accounts/public_key?domain=' + encodeURIComponent(domain), t.access_token);
    return json(reg.ok && check.ok ? 200 : 502, { region, domain, registered: reg.ok, status: reg.status, key_on_file: check.ok });
  } catch (e) { return json(502, { error: 'Tesla refused the partner sign-in', status: (e as { status?: number }).status ?? null }); }
}
