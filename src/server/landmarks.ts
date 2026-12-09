// POST /api/landmarks: draws one landmark's art draft (Stage 2, docs/LANDMARKS.md). Server only; the keys never
// reach a browser. Claude writes the art brief from what is known about the place (GROO_VERCEL), the image provider
// draws a day sprite and the same sprite at night (OpenAI by default, OPENAI_API_KEY; GROO_ART_MODEL picks the model).
// Drawn from the description only: no photo is fetched, copied or traced.
//
// Who may call: a signed-in staff member with assets.manage (a car's Device token is refused). GROO_ART=on switches it on.
// The two pictures go to the staff-only generated-temp bucket under landmarks/<id>/, uploaded with the caller's own
// session (storage checks the permission too), and are recorded as a draft for review (admin_landmark_drafted).
import Anthropic from '@anthropic-ai/sdk';
import OpenAI, { toFile } from 'openai';
import * as z from 'zod';
import { guard, json, metric, type Env } from './guard.js';

/** What every sprite must look like. Also kept in content/landmarks.json "style" for the Studio to show. */
export const STYLE = "Flat storybook illustration in Groo's palette: warm cream, sage green, sky blue, soft coral and slate. "
  + 'Seen from above and to the south at the map\'s tilt (about 35 degrees), lit from the upper left, with one soft shadow falling to the lower right. '
  + 'Clean shapes, gentle outlines, no fine texture. Transparent background, the subject centred and filling most of the square. '
  + 'No text, no letters or numbers, no logos or signs, no people, no vehicles.';
export const NIGHT = 'The same illustration at night, keeping every shape, the framing and the transparent background exactly: '
  + 'deep navy ambient light (#16284A), soft moonlight from the upper left, a few warm lit windows (#FFD27A) where the building has windows, '
  + 'and no added sky, moon or stars.';

/** The one interface every image provider implements. */
export interface ImageProvider {
  readonly name: string;
  draw(prompt: string): Promise<Uint8Array>;
  /** The same picture changed as the prompt says (used for the night sprite, so it matches the day one). */
  restyle(image: Uint8Array, prompt: string): Promise<Uint8Array>;
}

export function openAiImages(client: OpenAI, model: string): ImageProvider {
  const png = (b64?: string | null) => { if (!b64) throw new Error('no image'); return new Uint8Array(Buffer.from(b64, 'base64')); };
  return {
    name: 'openai:' + model,
    async draw(prompt) {
      const r = await client.images.generate({ model, prompt, size: '1024x1024', background: 'transparent', output_format: 'png', quality: 'high', n: 1 });
      return png(r.data?.[0]?.b64_json);
    },
    async restyle(image, prompt) {
      const r = await client.images.edit({ model, prompt, image: await toFile(image, 'day.png', { type: 'image/png' }), size: '1024x1024',
        background: 'transparent', output_format: 'png', quality: 'high', ...(model.startsWith('gpt-image-1') ? { input_fidelity: 'high' as const } : {}) });
      return png(r.data?.[0]?.b64_json);
    },
  };
}

export const Place = z.object({
  id: z.string().regex(/^[a-z0-9][a-z0-9_-]{1,48}$/),
  name: z.string().min(1).max(80),
  kind: z.string().regex(/^[a-z][a-z_]{1,31}$/),
  facts: z.object({ height: z.number().optional(), colour: z.string().max(40).optional(), year: z.number().optional(), description: z.string().max(200).optional() })
    .passthrough().default({}),
  /** A brief a person wrote or edited in the Studio: drawn as it is, without asking Claude. */
  brief: z.string().max(1200).optional(),
  /** What to change on another try ("the spire is too short"). */
  note: z.string().max(300).optional(),
});
export type Place = z.infer<typeof Place>;

export type WriteBrief = (p: Place) => Promise<string>;

export const BRIEF_SYSTEM = `You write art briefs for a children's car game. Each brief describes one famous public landmark so an illustrator who has never seen it can draw it as a small map sprite.
Describe only what is drawn: the overall shape and proportions, the main materials and colours, and the two or three features that make it recognisable at a glance from above at a tilt. Use general knowledge of the place; never mention photographs, websites or artists.
Leave out text, signs, logos, flags with writing, people, vehicles and anything sad or frightening. Keep it under 90 words, plain sentences, no lists, no preamble.`;

export function claudeBriefs(client: Anthropic, model: string): WriteBrief {
  return async p => {
    const facts = [p.facts.description, p.facts.height ? `about ${p.facts.height} m tall` : '', p.facts.colour ? `colour: ${p.facts.colour}` : '',
      p.facts.year ? `built ${p.facts.year}` : ''].filter(Boolean).join('; ');
    const r = await client.messages.create({
      model, max_tokens: 400,
      system: [{ type: 'text', text: BRIEF_SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `Landmark: ${p.name} (${p.kind.replace(/_/g, ' ')}). ${facts}.${p.note ? ` The last drawing needs this change: ${p.note}` : ''}` }],
    });
    if (r.stop_reason === 'refusal') throw new Error('refused');
    return r.content.map(b => (b.type === 'text' ? b.text : '')).join('').trim();
  };
}

/** A brief may only describe the picture: no links, no contact details, no request to copy a photo. */
export function checkBrief(b: string): { ok: true; brief: string } | { ok: false; why: string } {
  const t = b.replace(/\s+/g, ' ').trim();
  if (t.length < 20) return { ok: false, why: 'brief too short' };
  if (t.length > 1200) return { ok: false, why: 'brief too long' };
  if (/https?:\/\/|www\.|\S+@\S+\.\w/i.test(t)) return { ok: false, why: 'brief has a link' };
  if (/\b(photo(graph)?|trace|copy of|in the style of [A-Z])/i.test(t)) return { ok: false, why: 'brief asks to copy something' };
  return { ok: true, brief: t };
}

export const prompt = (brief: string, kind: string) => `${STYLE}\nSubject (${kind.replace(/_/g, ' ')}): ${brief}`;

/** Is the caller staff with assets.manage? Asked of our own Supabase project with the caller's own session. */
async function canManageAssets(base: string, key: string, bearer: string, f: typeof fetch) {
  const r = await f(base + '/rest/v1/rpc/my_admin_permissions', { method: 'POST', headers: { apikey: key, authorization: 'Bearer ' + bearer, 'content-type': 'application/json' }, body: '{}' });
  if (!r.ok) return false;
  const p = await r.json();
  return Array.isArray(p) && p.includes('assets.manage');
}

export async function handleLandmarks(req: Request, env: Env, deps: { fetch?: typeof fetch; brief?: WriteBrief; images?: ImageProvider; now?: () => number } = {}): Promise<Response> {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return json(401, { error: 'staff only' });
  const g = await guard(req, env, 'ART', { maxBytes: 4096, fetch: deps.fetch });
  if (!g.ok) return json(g.status, { error: g.error });
  const f = deps.fetch ?? fetch, bearer = auth.slice(7).trim();
  const base = String(env.SUPABASE_URL || env.VITE_SUPABASE_URL).replace(/\/$/, ''), key = String(env.SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY);
  if (!(await canManageAssets(base, key, bearer, f).catch(() => false))) return json(403, { error: 'needs assets.manage' });
  let place: Place;
  try { const p = Place.safeParse(await req.json()); if (!p.success) return json(400, { error: 'bad request' }); place = p.data; }
  catch { return json(400, { error: 'bad request' }); }

  const t0 = Date.now();
  const writeBrief = deps.brief ?? claudeBriefs(new Anthropic({ apiKey: env.GROO_VERCEL || env.ANTHROPIC_API_KEY }), env.GROO_ART_BRIEF_MODEL || 'claude-opus-5-5');
  const images = deps.images ?? openAiImages(new OpenAI({ apiKey: env.OPENAI_API_KEY }), env.GROO_ART_MODEL || 'gpt-image-1.5');
  let brief: string;
  try {
    const c = checkBrief(place.brief ?? await writeBrief(place));
    if (!c.ok) { metric({ service: 'art', provider: 'brief', ok: false, ms: Date.now() - t0, why: c.why }); return json(422, { error: 'brief dropped', why: c.why }); }
    brief = c.brief;
  } catch { metric({ service: 'art', provider: 'brief', ok: false, ms: Date.now() - t0, why: 'provider failed' }); return json(502, { error: 'brief failed' }); }

  let day: Uint8Array, night: Uint8Array;
  try {
    day = await images.draw(prompt(brief, place.kind));
    night = await images.restyle(day, NIGHT);
  } catch { metric({ service: 'art', provider: images.name, ok: false, ms: Date.now() - t0, why: 'provider failed' }); return json(502, { error: 'drawing failed' }); }

  const stamp = (deps.now ?? Date.now)().toString(36), dir = `landmarks/${place.id}/`;
  const paths = { day: `${dir}${stamp}-day.png`, night: `${dir}${stamp}-night.png` };
  const headers = { apikey: key, authorization: 'Bearer ' + bearer };
  for (const [k, bytes] of [['day', day], ['night', night]] as const) {
    const r = await f(`${base}/storage/v1/object/generated-temp/${paths[k]}`, { method: 'POST', headers: { ...headers, 'content-type': 'image/png', 'x-upsert': 'true' }, body: bytes as unknown as BodyInit });
    if (!r.ok) return json(502, { error: 'could not keep the draft' });
  }
  const rec = await f(base + '/rest/v1/rpc/admin_landmark_drafted', { method: 'POST', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify({ p_id: place.id, p_brief: brief, p_provider: images.name, p_day: paths.day, p_day_bytes: day.byteLength, p_night: paths.night, p_night_bytes: night.byteLength }) });
  if (!rec.ok) return json(502, { error: 'could not record the draft' });
  metric({ service: 'art', provider: images.name, ok: true, ms: Date.now() - t0, units: 2 });
  return json(200, { brief, provider: images.name, ...paths });
}
