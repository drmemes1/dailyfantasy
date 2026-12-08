// Linking a car to a family (F7 device pairing), on the start screen of the car.
//
//   * The panel shows only while the car is parked (unknown speed counts as moving), and closes the moment it moves.
//   * "Link this car" asks the server for a code. The car shows it large, with a QR code of the account page's address
//     and the code. A parent approves it on their phone. The car never asks for an email or a password.
//   * While the code waits, the car asks every few seconds whether it was approved. Once it is, the car keeps the secret
//     that came with the code (link.ts) and cloud sync starts. Codes last 10 minutes.
//   * A linked car can unlink itself here; a parent can unlink it from the account page.
import qrcode from 'qrcode-generator';
import { formatCode, pairUrl } from './code';
import type { DeviceLink } from './link';

export type Rpc = (fn: string, args: Record<string, unknown>) => PromiseLike<{ data: any; error: { message?: string; code?: string; hint?: string } | null }>;

export interface PairDeps {
  rpc: Rpc;
  parked: () => boolean;
  link: () => DeviceLink | null;
  onLinked: (link: DeviceLink) => void;
  onUnlinked: () => void;
  /** The account page's address, for the QR code and the words under the code. */
  accountUrl: string;
  label?: string;
  pollMs?: number;
  tickMs?: number;
  now?: () => number;
}

export type PairState =
  | { kind: 'closed' }
  | { kind: 'asking' }
  | { kind: 'code'; code: string; token: string; expiresAt: number }
  | { kind: 'linked'; familyName: string }
  | { kind: 'expired' }
  | { kind: 'error'; message: string };

const CSS = `
#carlink{max-width:44ch;margin-top:20px}
#carlink .row{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:10px}
#pairbox{position:fixed;inset:0;z-index:60;background:rgba(10,14,20,.94);color:#fff;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center}
#pairbox .in{max-width:640px;display:flex;flex-direction:column;align-items:center;gap:14px}
#pairbox h2{margin:0;font-size:32px;font-weight:800}
#pairbox p{margin:0;font-size:20px;font-weight:700;color:#cfd8e3;max-width:36ch}
#pairbox .code{font:800 72px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.12em;background:#fff;color:#10161d;border-radius:18px;padding:14px 26px}
#pairbox svg{width:220px;height:220px;background:#fff;border-radius:14px;padding:10px}
#pairbox .row{display:flex;gap:12px;flex-wrap:wrap;justify-content:center}
`;

/** The QR code as an SVG string: black squares on white, drawn from the library's grid. */
export function qrSvg(text: string): string {
  const q = qrcode(0, 'M');
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 -2 ${n + 4} ${n + 4}" role="img" aria-label="QR code"><path d="${d}" fill="#000"/></svg>`;
}

export function mountPairing(doc: Document, host: HTMLElement, deps: PairDeps) {
  const now = deps.now ?? Date.now;
  const style = doc.createElement('style');
  style.textContent = CSS;
  doc.head.append(style);

  const panel = doc.createElement('div');
  panel.id = 'carlink';
  panel.className = 'opt';
  const before = host.querySelector('#sofar');
  if (before) host.insertBefore(panel, before); else host.append(panel);

  let box: HTMLElement | null = null;
  let state: PairState = { kind: 'closed' };
  let poll: ReturnType<typeof setInterval> | null = null;
  let confirmUnlink = false;
  let panelKey = '';
  let shownMins = -1;
  const minsLeft = (expiresAt: number) => Math.max(1, Math.ceil((expiresAt - now()) / 60_000));

  const btn = (text: string, cls: string, on: () => void) => {
    const b = doc.createElement('button');
    b.textContent = text;
    if (cls) b.className = cls;
    b.onclick = () => { if (deps.parked()) on(); };   // nothing on this screen works while moving
    return b;
  };

  function drawPanel() {
    const link = deps.link();
    const key = `${link?.familyName ?? ''}|${confirmUnlink}|${!!box}`;
    if (key === panelKey) return;
    panelKey = key;
    panel.replaceChildren();
    const p = doc.createElement('span');
    const b = doc.createElement('b');
    const row = doc.createElement('div');
    row.className = 'row';
    if (link) {
      b.textContent = `Linked to ${link.familyName || 'your family'}.`;
      p.append(b, ' The card book and rides follow your family to its other screens. Riders\' names stay on this car.');
      if (confirmUnlink) {
        row.append(btn('Unlink this car', 'soft', () => void unlink()), btn('Keep it linked', 'soft', () => { confirmUnlink = false; drawPanel(); }));
      } else {
        row.append(btn('Unlink this car', 'soft', () => { confirmUnlink = true; drawPanel(); }));
      }
    } else {
      b.textContent = 'Family account.';
      p.append(b, ' Link this car so your card book and rides follow your family to its other screens. A grown-up approves it on their phone. Riders\' names stay on this car.');
      row.append(btn('Link this car', 'soft', () => void begin()));
    }
    panel.append(p, row);
  }

  function drawBox() {
    if (state.kind === 'closed') { box?.remove(); box = null; return; }
    if (!box) { box = doc.createElement('div'); box.id = 'pairbox'; box.setAttribute('role', 'dialog'); doc.body.append(box); }
    const inner = doc.createElement('div');
    inner.className = 'in';
    const h = doc.createElement('h2');
    const say = (t: string) => { const el = doc.createElement('p'); el.textContent = t; return el; };
    const row = doc.createElement('div');
    row.className = 'row';
    const close = btn(state.kind === 'linked' ? 'Done' : 'Cancel', state.kind === 'linked' ? 'go' : 'soft', () => end());
    switch (state.kind) {
      case 'asking':
        h.textContent = 'Getting a code…';
        inner.append(h);
        row.append(close);
        break;
      case 'code': {
        h.textContent = 'Link this car';
        const code = doc.createElement('div');
        code.className = 'code';
        code.textContent = formatCode(state.code);
        const qr = doc.createElement('div');
        qr.innerHTML = qrSvg(pairUrl(deps.accountUrl, state.code));
        const mins = shownMins = minsLeft(state.expiresAt);
        inner.append(h, code, qr,
          say(`On a grown-up's phone, scan this, or open ${deps.accountUrl.replace(/^https?:\/\//, '')} and enter the code.`),
          say(`The code works for ${mins} more minute${mins === 1 ? '' : 's'}.`));
        row.append(close);
        break;
      }
      case 'linked':
        h.textContent = 'This car is linked';
        inner.append(h, say(`It now shares progress with ${state.familyName || 'your family'}.`));
        row.append(close);
        break;
      case 'expired':
        h.textContent = 'That code ran out';
        inner.append(h, say('Codes last 10 minutes. Get a new one when a grown-up is ready.'));
        row.append(btn('Get a new code', 'go', () => void begin()), close);
        break;
      case 'error':
        h.textContent = 'Couldn\'t link the car';
        inner.append(h, say(state.message));
        row.append(btn('Try again', 'go', () => void begin()), close);
        break;
    }
    inner.append(row);
    box.replaceChildren(inner);
  }

  function set(s: PairState) { state = s; drawBox(); panelKey = ''; drawPanel(); }

  function stopPoll() { if (poll) clearInterval(poll); poll = null; }

  function end() { stopPoll(); set({ kind: 'closed' }); }

  async function begin() {
    stopPoll();
    set({ kind: 'asking' });
    const { data, error } = await deps.rpc('pair_start', { p_label: deps.label ?? 'Car' });
    if (state.kind !== 'asking') return;   // closed meanwhile
    if (error || !data?.code || !data?.token) {
      set({ kind: 'error', message: /too many/i.test(error?.message ?? '') ? 'Lots of cars are linking right now. Try again in a few minutes.' : 'Groo couldn\'t be reached. Check the car\'s connection and try again.' });
      return;
    }
    const expiresAt = Date.parse(data.expires_at) || now() + 600_000;
    set({ kind: 'code', code: data.code, token: data.token, expiresAt });
    poll = setInterval(() => void check(), deps.pollMs ?? 3000);
  }

  let checking = false;
  async function check() {
    if (state.kind !== 'code' || checking) return;
    const { token, expiresAt } = state;
    checking = true;
    try {
      const { data, error } = await deps.rpc('pair_status', { p_token: token });
      if (state.kind !== 'code' || state.token !== token) return;
      if (!error && data?.status === 'linked') {
        stopPoll();
        const link: DeviceLink = { token, deviceId: data.device_id, familyId: data.family_id, familyName: data.family_name ?? '', linkedAt: new Date(now()).toISOString() };
        deps.onLinked(link);
        set({ kind: 'linked', familyName: link.familyName });
      } else if (!error && (data?.status === 'expired' || data?.status === 'unknown' || data?.status === 'unlinked')) {
        stopPoll();
        set({ kind: 'expired' });
      } else if (now() > expiresAt + 5000) {
        stopPoll();
        set({ kind: 'expired' });
      }
      // A network error while waiting: keep asking until the code runs out.
    } finally { checking = false; }
  }

  async function unlink() {
    const link = deps.link();
    confirmUnlink = false;
    if (!link) { drawPanel(); return; }
    const { error } = await deps.rpc('device_unlink', { p_token: link.token });
    // Already unlinked by a parent counts as done: the car forgets its secret either way once the server agrees.
    if (!error || /not a linked device/i.test(error.message ?? '')) deps.onUnlinked();
    panelKey = '';
    drawPanel();
  }

  // Once a second: the panel shows only while parked, and moving closes the pairing screen (and stops asking).
  function tick() {
    const parked = deps.parked();
    panel.style.display = parked ? '' : 'none';
    if (!parked && state.kind !== 'closed') { end(); confirmUnlink = false; }
    if (state.kind === 'code') { if (minsLeft(state.expiresAt) !== shownMins) drawBox(); if (now() > state.expiresAt + 5000) void check(); }
    drawPanel();
  }
  const ticker = setInterval(tick, deps.tickMs ?? 1000);
  tick();

  return {
    state: () => state,
    tick,
    destroy() { clearInterval(ticker); stopPoll(); box?.remove(); panel.remove(); style.remove(); },
  };
}
