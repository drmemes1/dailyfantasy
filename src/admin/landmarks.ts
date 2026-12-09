// Studio: Landmarks (Stage 2, docs/LANDMARKS.md). A queue of art drafts. Each shows the brief it was drawn from and
// the sprite on the real map by day and by night; a person approves it, asks for another try (with a note), edits
// the brief and redraws, or rejects it with a reason (kept in the log). Only approved art can be published, and only
// published landmarks reach the game's next build. Drawing is a paid request to the image provider, made by the
// server (api/landmarks); this page never holds a key.
import type { SupabaseClient } from '@supabase/supabase-js';
import found from '../../content/landmarks.json';
import { can } from './api';
import type { Ctx } from './catalog';
import { attempt, card, empty, h, modal, pill, succeeded, table, toast, when } from './ui';

export interface LandmarkRow {
  id: string; qid: string; name: string; kind: string; lat: number; lon: number; rot: number | null; notability: number;
  facts: Record<string, unknown>; brief: string; status: 'found' | 'review' | 'approved' | 'published' | 'rejected';
  anchor: number[]; updated_at: string;
  draft?: { day: string; night: string } | null; art?: { day: string; night: string } | null;
  lastReject?: string | null;
}
export interface LandmarkApi {
  list(): Promise<LandmarkRow[]>;
  load(places: unknown[]): Promise<number>;
  /** Draws a draft on the server: Claude's brief (or the one given), then the day and night sprites. */
  draw(l: LandmarkRow, o?: { brief?: string; note?: string }): Promise<{ brief: string }>;
  decide(id: string, action: 'reject' | 'redraw' | 'brief', reason: string): Promise<void>;
  /** Copies the waiting draft into public-assets and makes it the landmark's art. */
  approve(l: LandmarkRow): Promise<void>;
  publish(id: string, on: boolean): Promise<void>;
  /** A URL the page can show: signed for a draft (staff only), public for approved art. */
  url(path: string, draft: boolean): Promise<string>;
}

const check = <T>(r: { data: T | null; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data as T; };

export function liveLandmarks(sb: SupabaseClient): LandmarkApi {
  const paths = async (ids: (string | null)[]) => {
    const want = ids.filter(Boolean) as string[];
    if (!want.length) return new Map<string, string>();
    const rows = check(await sb.from('asset_library').select('id, path').in('id', want)) as { id: string; path: string }[];
    return new Map(rows.map(r => [r.id, r.path]));
  };
  return {
    async list() {
      const rows = check(await sb.from('landmarks').select('*').order('notability', { ascending: false })) as any[];
      const p = await paths(rows.flatMap(r => [r.draft_day, r.draft_night, r.art_day, r.art_night]));
      const rejects = check(await sb.from('landmark_art_log').select('landmark_id, reason').eq('action', 'rejected').order('id', { ascending: false })) as { landmark_id: string; reason: string }[];
      return rows.map(r => ({ ...r,
        draft: r.draft_day ? { day: p.get(r.draft_day)!, night: p.get(r.draft_night)! } : null,
        art: r.art_day ? { day: p.get(r.art_day)!, night: p.get(r.art_night)! } : null,
        lastReject: rejects.find(x => x.landmark_id === r.id)?.reason ?? null }));
    },
    async load(places) { return check(await sb.rpc('admin_landmarks_load', { p_places: places })) as number; },
    async draw(l, o = {}) {
      const { data } = await sb.auth.getSession();
      const r = await fetch('/api/landmarks', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + (data.session?.access_token ?? '') },
        body: JSON.stringify({ id: l.id, name: l.name, kind: l.kind, facts: l.facts, brief: o.brief, note: o.note }) });
      const b = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(`Drawing ${l.name} failed: ${b.why ?? b.error ?? r.status}`);
      return b;
    },
    async decide(id, action, reason) { check(await sb.rpc('admin_landmark_decide', { p_id: id, p_action: action, p_reason: reason })); },
    async approve(l) {
      if (!l.draft) throw new Error('No draft to approve');
      const copy = async (from: string) => {
        const blob = await small(check(await sb.storage.from('generated-temp').download(from)) as Blob);
        check(await sb.storage.from('public-assets').upload(from, blob, { contentType: 'image/png', upsert: true }));   // same path, public bucket
        return { path: from, bytes: blob.size };
      };
      const [day, night] = [await copy(l.draft.day), await copy(l.draft.night)];
      check(await sb.rpc('admin_landmark_decide', { p_id: l.id, p_action: 'approve', p_reason: '', p_day: day.path, p_night: night.path, p_day_bytes: day.bytes, p_night_bytes: night.bytes }));
    },
    async publish(id, on) { check(await sb.rpc('admin_landmark_publish', { p_id: id, p_publish: on })); },
    async url(path, draft) {
      if (!draft) return sb.storage.from('public-assets').getPublicUrl(path).data.publicUrl;
      return (check(await sb.storage.from('generated-temp').createSignedUrl(path, 3600)) as { signedUrl: string }).signedUrl;
    },
  };
}

/** ?demo: the found places with a drawn placeholder, in this tab only. Nothing is sent or paid for. */
export function demoLandmarks(): LandmarkApi {
  let rows: LandmarkRow[] = [];
  const sprite = (l: LandmarkRow, night: boolean) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <ellipse cx="56" cy="88" rx="30" ry="7" fill="#000" opacity=".18"/><rect x="34" y="${30 - l.notability * 20}" width="32" height="${58 + l.notability * 20}" rx="3" fill="${night ? '#2A3A58' : '#E6DCC6'}" stroke="${night ? '#16284A' : '#C9BBA0'}" stroke-width="2"/>
    ${night ? '<rect x="40" y="50" width="6" height="6" fill="#FFD27A"/><rect x="54" y="64" width="6" height="6" fill="#FFD27A"/>' : ''}</svg>`);
  return {
    async list() { return rows.map(r => ({ ...r })); },
    async load(places) {
      for (const p of places as LandmarkRow[]) if (!rows.some(r => r.qid === p.qid))
        rows.push({ ...p, brief: '', status: 'found', anchor: [0.5, 0.86], updated_at: new Date().toISOString(), draft: null, art: null });
      return places.length;
    },
    async draw(l, o = {}) {
      const r = rows.find(x => x.id === l.id)!;
      r.brief = o.brief ?? `A demo brief for ${l.name}: the real one is written by Claude on the server.`;
      r.draft = { day: sprite(r, false), night: sprite(r, true) };
      if (r.status !== 'published') r.status = 'review';
      return { brief: r.brief };
    },
    async decide(id, action, reason) {
      const r = rows.find(x => x.id === id)!;
      if (action === 'reject') { r.lastReject = reason; r.draft = null; if (!r.art) r.status = 'rejected'; }
      if (action === 'brief') r.brief = reason;
    },
    async approve(l) { const r = rows.find(x => x.id === l.id)!; r.art = r.draft!; r.draft = null; if (r.status !== 'published') r.status = 'approved'; },
    async publish(id, on) { const r = rows.find(x => x.id === id)!; r.status = on ? 'published' : 'approved'; },
    async url(path) { return path; },
  };
}

/** The game's copy of approved art: 256 px, twice the 128 px the sprite is drawn at, so the build stays small. */
export async function small(blob: Blob, size = 256): Promise<Blob> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, size, size);
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('could not scale the picture'))), 'image/png'));
}

// --------------------------------------------------------------------------------------------- the real map

let mapLib: Promise<any> | null = null;
let world: Promise<any> | null = null;
function loadMap() {
  const add = (tag: 'script' | 'link', attrs: Record<string, string>) => new Promise<void>((ok, no) => {
    const el = document.createElement(tag); Object.assign(el, attrs); el.onload = () => ok(); el.onerror = () => no(new Error('could not load ' + (attrs.src || attrs.href)));
    document.head.append(el);
  });
  mapLib ??= Promise.all([add('script', { src: 'vendor/maplibre-gl.js' }), add('link', { rel: 'stylesheet', href: 'vendor/maplibre-gl.css' })])
    .then(() => add('script', { src: 'mapstyle.js' })).then(() => (window as any).maplibregl);
  world ??= fetch('world.json').then(r => r.json());
  return Promise.all([mapLib, world]);
}

/** The landmark's spot drawn in the game's sharper map style, at the game's tilt, with the sprite standing on it. */
function mapPreview(l: LandmarkRow, mode: 'day' | 'night', src: string): HTMLElement {
  const box = h('div', { class: 'lm-map', 'data-mode': mode }, h('span', { class: 'muted small' }, 'Loading the map…'));
  queueMicrotask(async () => {
    try {
      const [maplibregl, w] = await loadMap();
      box.replaceChildren();
      const style = (window as any).GrooMapStyle.style({ world: w, mode, simple: false, attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap contributors',
        glyphs: new URL('vendor/glyphs/', location.href).href + '{fontstack}/{range}.pbf' });
      style.sources.osm = { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: style.sources.osm.attribution };
      const map = new maplibregl.Map({ container: box, style, center: [l.lon, l.lat], zoom: 16, pitch: 35, bearing: l.rot ?? 0, interactive: true,
        attributionControl: { compact: false } });
      map.on('styleimagemissing', (e: any) => {
        const im = e.id.startsWith('m2') && (window as any).GrooMapStyle.image(e.id, w);
        if (im && !map.hasImage(e.id)) { const { data, ...o } = im; map.addImage(e.id, data, o); }
      });
      const img = h('img', { src, alt: `${l.name}, ${mode}`, style: 'width:120px;height:120px;filter:drop-shadow(0 4px 6px rgba(0,0,0,.25))' });
      new maplibregl.Marker({ element: img, anchor: 'bottom', offset: [0, Math.round(120 * (1 - (l.anchor?.[1] ?? 0.86)))] }).setLngLat([l.lon, l.lat]).addTo(map);
    } catch (e) { box.replaceChildren(h('span', { class: 'muted small' }, `The map could not load (${(e as Error).message}).`)); }
  });
  return box;
}

const STYLE_CSS = `.lm-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(340px,1fr));gap:16px}
.lm-maps{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}
.lm-map{height:220px;border-radius:12px;overflow:hidden;background:#eee;display:flex;align-items:center;justify-content:center;position:relative}
.lm-map[data-mode=night]{background:#16284A}
.lm-brief{width:100%;min-height:90px;font:inherit}
.lm-sprites{display:flex;gap:8px}.lm-sprites img{width:72px;height:72px;border-radius:8px;background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0/12px 12px}
.lm-sprites img.night{background:#16284A}`;

export async function landmarksPage(ctx: Ctx, rerender: () => void): Promise<HTMLElement> {
  const api = ctx.api.landmarks();
  const rows = await api.list();
  const edit = can(ctx.perms, 'assets.manage'), pub = can(ctx.perms, 'content.publish');
  const known = new Set(rows.map(r => r.qid));
  const fresh = found.places.filter(p => p.qid && !known.has(p.qid));   // places from the map tiles (no qid) live in the files only
  const waiting = rows.filter(r => r.status === 'review' && r.draft);
  const toDraw = rows.filter(r => r.status === 'found');
  const progress = h('p', { class: 'muted', role: 'status' });

  const drawMany = async (list: LandmarkRow[]) => {
    for (const [i, l] of list.entries()) {
      progress.textContent = `Drawing ${l.name} (${i + 1} of ${list.length})… about a minute each.`;
      if (!await succeeded(() => api.draw(l))) break;
    }
    progress.textContent = '';
    rerender();
  };

  const head = h('div', {},
    h('style', {}, STYLE_CSS),
    h('p', { class: 'intro' }, `Famous public places near ${found.home.name}, found through Wikidata and ranked by how many encyclopedias write about them. Claude writes each brief and OpenAI draws the sprite on the server, from the description only, never from a photo. Nothing reaches the game until a person approves it here and it is published.`),
    h('div', { class: 'toolbar' },
      edit && fresh.length ? h('button', { class: 'primary', onclick: async () => {
        if (await attempt(() => api.load(fresh), `${fresh.length} places loaded`) != null) rerender();
      } }, `Load the ${fresh.length} found places`) : null,
      edit && toDraw.length ? h('button', { class: toDraw.length && !fresh.length ? 'primary' : 'quiet', onclick: () => modal('Draw drafts',
        h('p', {}, `Draws a day and a night sprite for ${toDraw.length} places. Each is a paid request to OpenAI (and a short one to Claude for the brief). It stops at the first failure.`),
        [{ label: 'Cancel' }, { label: `Draw ${toDraw.length}`, primary: true, run: () => { void drawMany(toDraw); } }]) }, `Draw drafts for ${toDraw.length} places`) : null),
    progress);

  const queue = waiting.length ? h('div', { class: 'lm-grid' }, ...await Promise.all(waiting.map(async l => {
    const [day, night] = await Promise.all([api.url(l.draft!.day, true), api.url(l.draft!.night, true)]);
    const brief = h('textarea', { class: 'lm-brief', 'aria-label': `Brief for ${l.name}`, disabled: !edit }, l.brief);
    return card(l.name,
      h('div', { class: 'muted small' }, `${l.kind.replace(/_/g, ' ')} · notability ${l.notability.toFixed(2)} · `, h('a', { href: `https://www.wikidata.org/wiki/${l.qid}`, target: '_blank', rel: 'noopener' }, l.qid)),
      h('div', { class: 'lm-maps' }, mapPreview(l, 'day', day), mapPreview(l, 'night', night)),
      h('div', { class: 'lm-sprites' }, h('img', { src: day, alt: 'Day sprite' }), h('img', { class: 'night', src: night, alt: 'Night sprite' })),
      h('label', { class: 'muted small' }, 'Brief'), brief,
      edit ? h('div', { class: 'toolbar' },
        h('button', { class: 'primary', onclick: async () => { if (await succeeded(() => api.approve(l), `${l.name} approved`)) rerender(); } }, 'Approve'),
        h('button', { class: 'quiet', onclick: () => ask('Draw again', 'What should change? (optional)', false, async note => {
          await api.decide(l.id, 'redraw', note);
          progress.textContent = `Drawing ${l.name} again…`;
          await api.draw(l, { note: note || undefined });
        }) }, 'Regenerate'),
        h('button', { class: 'quiet', onclick: async () => {
          if (brief.value.trim() === l.brief) return toast('Change the brief first');
          progress.textContent = `Drawing ${l.name} from your brief…`;
          if (await succeeded(async () => { await api.decide(l.id, 'brief', brief.value.trim()); await api.draw(l, { brief: brief.value.trim() }); }, 'Redrawn from your brief')) rerender();
          progress.textContent = '';
        } }, 'Save brief and redraw'),
        h('button', { class: 'danger', onclick: () => ask(`Reject ${l.name}`, 'Why? This is kept with the draft.', true, reason => api.decide(l.id, 'reject', reason)) }, 'Reject'))
        : null);
  }))) : empty(toDraw.length ? 'No drafts are waiting. Draw some above.' : 'No drafts are waiting.');

  function ask(title: string, label: string, required: boolean, run: (text: string) => Promise<unknown>) {
    const input = h('textarea', { class: 'lm-brief', 'aria-label': label });
    modal(title, h('div', {}, h('p', {}, label), input), [{ label: 'Cancel' }, { label: 'OK', primary: true, run: async () => {
      if (required && !input.value.trim()) { toast('Please say why', true); return false; }
      if (await succeeded(() => run(input.value.trim()))) rerender();
      progress.textContent = '';
    } }]);
  }

  const all = table([
    { label: 'Place', cell: l => h('div', {}, l.name, h('div', { class: 'muted small' }, l.kind.replace(/_/g, ' '))) },
    { label: 'Status', cell: l => pill(l.status) },
    { label: 'Notability', cell: l => l.notability.toFixed(2) },
    { label: 'Art', cell: l => l.art ? h('span', { class: 'lm-sprites' }, ...[l.art.day, l.art.night].map((p, i) => {
        const img = h('img', { alt: i ? 'Night' : 'Day', class: i ? 'night' : '' }); void api.url(p, false).then(u => { img.src = u; }); return img; })) : '—' },
    { label: 'Last rejected because', cell: l => l.lastReject ?? '' },
    { label: 'Changed', cell: l => when(l.updated_at) },
    { label: '', cell: l => h('div', { class: 'toolbar' },
        edit && (l.status === 'found' || l.status === 'rejected') ? h('button', { class: 'quiet', onclick: async () => {
          progress.textContent = `Drawing ${l.name}…`; if (await succeeded(() => api.draw(l), `${l.name} drawn`)) rerender(); progress.textContent = ''; } }, 'Draw') : null,
        pub && l.status === 'approved' ? h('button', { class: 'quiet', onclick: async () => { if (await succeeded(() => api.publish(l.id, true), `${l.name} published`)) rerender(); } }, 'Publish') : null,
        pub && l.status === 'published' ? h('button', { class: 'quiet', onclick: async () => { if (await succeeded(() => api.publish(l.id, false), `${l.name} unpublished`)) rerender(); } }, 'Unpublish') : null) },
  ], rows);

  return h('div', {}, head, card(`Waiting for review (${waiting.length})`, queue), card(`All landmarks (${rows.length})`, rows.length ? all : empty('Load the found places to start.')));
}
