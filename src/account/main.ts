// The parent account page (/account), behind the accounts flag (F7):
//   * sign in with an emailed code (no pop-ups, works in the car's browser too);
//   * create a family; link a car with the code it shows (typed, or filled in from its QR: /account#pair=ABC234);
//   * per family: privacy settings, linked cars (unlink), consents (withdraw);
//   * download everything, or ask for the account to be deleted.
// Profiles in the cloud carry no names or ages: riders are added in the car, and their names stay there (decision D2).
import { getClient, oauthProviders, sendSignInCode, signInWithProvider, signOut, verifySignInCode } from '../backend/client';
import { codeFromHash, isCode, normalizeCode } from '../backend/cloud/code';
import { flagsFrom } from '../engine/cloud-loader';

/** The privacy notice a consent recorded here refers to. Change it when the notice's wording changes. */
const NOTICE_VERSION = 'family-privacy-2026-12';
const PENDING = 'groo_pair_code';
const PURPOSES: Record<string, string> = {
  child_cloud_sync: "Children's progress in the cloud",
  location_features: 'Location features',
  voice_processing: 'Voice processing',
  image_upload: 'Drawings uploaded',
  travel_journal: 'Travel journal',
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => { $(id).hidden = !on; };
const say = (id: string, text: string, bad = false) => { const e = $(id); e.textContent = text; e.classList.toggle('bad', bad); };
function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Array<Node | string>): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  e.append(...kids);
  return e;
}
const day = (s?: string | null) => s ? new Date(s).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const one = <T>(v: T | T[] | null | undefined): T | null => Array.isArray(v) ? v[0] ?? null : v ?? null;

async function flags(): Promise<Record<string, boolean>> {
  let file = null;
  try { file = (await (await fetch('/flags.json', { cache: 'no-cache' })).json()).flags ?? null; } catch { /* none */ }
  return flagsFrom(file, location.search);
}

async function start() {
  // A code from the car's QR code survives signing in (which may come back through the email's link).
  const fromLink = codeFromHash(location.hash);
  if (fromLink) { sessionStorage.setItem(PENDING, fromLink); history.replaceState(null, '', location.pathname + location.search); }

  const sb = await getClient();
  if (!sb) { show('off'); return; }
  if (!(await flags()).accounts) {
    say('off-why', 'Family accounts are still being tested. The game works fully without one.');
    show('off');
    return;
  }
  sb.auth.onAuthStateChange((_e, session) => { void render(!!session); });
  const { data } = await sb.auth.getSession();
  await render(!!data.session);

  for (const p of oauthProviders()) {
    const b = el('button', { type: 'button', className: 'quiet', textContent: p === 'google' ? 'Continue with Google' : 'Continue with Apple' });
    b.onclick = () => void signInWithProvider(p);
    $('providers').append(b);
  }

  $('email-form').onsubmit = async e => {
    e.preventDefault();
    say('signin-msg', 'Sending…');
    const r = await sendSignInCode($<HTMLInputElement>('email').value.trim());
    if (!r.ok) return say('signin-msg', `Couldn't send the code: ${r.error}`, true);
    show('email-form', false); show('code-form');
    say('signin-msg', 'Check your email for the code. It works for a few minutes.');
    $<HTMLInputElement>('code').focus();
  };
  $('code-form').onsubmit = async e => {
    e.preventDefault();
    const r = await verifySignInCode($<HTMLInputElement>('email').value.trim(), $<HTMLInputElement>('code').value);
    say('signin-msg', r.ok ? '' : `That code didn't work: ${r.error}`, !r.ok);
  };
  $('restart').onclick = () => { show('code-form', false); show('email-form'); say('signin-msg', ''); };

  $('pair-form').onsubmit = async e => {
    e.preventDefault();
    const code = normalizeCode($<HTMLInputElement>('pair-code').value);
    const family = $<HTMLSelectElement>('pair-family').value;
    if (!isCode(code)) return say('pair-msg', 'Codes are 6 letters and numbers, like ABC 234.', true);
    if (!family) return say('pair-msg', 'Create a family first, below.', true);
    say('pair-msg', 'Linking…');
    const { data: device, error } = await sb.rpc('pair_approve', { p_code: code, p_family: family });
    if (error) {
      const hint = (error as { hint?: string }).hint;
      return say('pair-msg', hint === 'pairing_off' ? 'Linking cars is turned off for this family. Turn it on under Privacy, below.'
        : hint === 'too_many_attempts' ? 'Too many codes that didn\'t match. Try again in an hour.' : error.message, true);
    }
    if (!device) return say('pair-msg', 'That code didn\'t match. Check it on the car\'s screen: codes last 10 minutes.', true);
    sessionStorage.removeItem(PENDING);
    $<HTMLInputElement>('pair-code').value = '';
    say('pair-msg', 'Car linked. In a few seconds the car says "This car is linked".');
    await loadFamilies();
  };

  $('family-form').onsubmit = async e => {
    e.preventDefault();
    const { error } = await sb.rpc('create_family', { p_name: $<HTMLInputElement>('family-name').value.trim() });
    if (error) return say('home-msg', error.message, true);
    $<HTMLInputElement>('family-name').value = '';
    await loadFamilies();
  };
  $('export').onclick = async () => {
    const { data: dump, error } = await sb.rpc('export_my_data');
    if (error) return say('data-msg', error.message, true);
    el('a', { href: URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' })), download: 'groo-account-data.json' }).click();
  };
  $('delete').onclick = async () => {
    if (!confirm('Ask Groo to delete your account and every family where you are the only grown-up? This cannot be undone once processed.')) return;
    const { error } = await sb.rpc('request_account_deletion');
    say('data-msg', error ? error.message : 'Request received. We will process it and email you.', !!error);
  };
  $('signout').onclick = () => void signOut();
}

async function render(signedIn: boolean) {
  show('signin', !signedIn); show('home', signedIn); show('data', signedIn); show('pair', signedIn);
  if (!signedIn) return;
  const pending = sessionStorage.getItem(PENDING);
  if (pending) { $<HTMLInputElement>('pair-code').value = pending; $('pair').scrollIntoView(); }
  await loadFamilies();
}

interface Settings { sync_enabled: boolean; pairing_enabled: boolean; child_cloud_sync: boolean }
interface Family {
  id: string; name: string;
  player_profiles: Array<{ id: string; kind: string }>;
  family_settings: Settings | Settings[] | null;
  paired_devices: Array<{ id: string; label: string; created_at: string; last_seen_at: string | null; revoked_at: string | null }>;
  consent_records: Array<{ id: string; purpose: string; granted_at: string; revoked_at: string | null }>;
}

async function loadFamilies() {
  const sb = (await getClient())!;
  const [{ data: families, error }, { data: config }] = await Promise.all([
    sb.from('families').select('id, name, player_profiles(id, kind), family_settings(sync_enabled, pairing_enabled, child_cloud_sync), '
      + 'paired_devices(id, label, created_at, last_seen_at, revoked_at), consent_records(id, purpose, granted_at, revoked_at)').order('created_at'),
    sb.rpc('get_public_config'),
  ]);
  const childAvailable = (config as Record<string, unknown> | null)?.['privacy.child_cloud_sync'] === true;
  const list = $('families');
  list.replaceChildren();
  const pick = $<HTMLSelectElement>('pair-family');
  pick.replaceChildren();
  if (error) return say('home-msg', error.message, true);
  if (!families?.length) { list.append(el('li', { className: 'muted', textContent: 'No family yet. Create one below.' })); show('pair-family-row', false); return; }
  for (const f of families as unknown as Family[]) {
    pick.append(el('option', { value: f.id, textContent: f.name }));
    list.append(familyCard(f, childAvailable));
  }
  show('pair-family-row', families.length > 1);
}

function familyCard(f: Family, childAvailable: boolean): HTMLElement {
  const s: Settings = one(f.family_settings) ?? { sync_enabled: true, pairing_enabled: true, child_cloud_sync: false };
  const cars = f.paired_devices.filter(d => !d.revoked_at);
  const consents = f.consent_records.filter(c => !c.revoked_at);
  const msg = el('p', { className: 'msg' });
  msg.setAttribute('role', 'status');
  const rpc = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await (await getClient())!.rpc(fn, args);
    if (error) { msg.textContent = error.message; msg.classList.add('bad'); return null; }
    return data ?? true;
  };
  const save = async (next: Partial<Settings>) => {
    const ok = await rpc('set_family_settings', { p_family: f.id, p_sync: next.sync_enabled ?? null, p_pairing: next.pairing_enabled ?? null, p_children: next.child_cloud_sync ?? null });
    if (ok) await loadFamilies();
  };
  const tick = (on: boolean, title: string, note: string, change: (on: boolean, box: HTMLInputElement) => void, disabled = false) => {
    const box = el('input', { type: 'checkbox', checked: on, disabled });
    box.onchange = () => change(box.checked, box);
    return el('label', { className: 'tick' }, box, el('span', {}, title, el('small', { textContent: note })));
  };

  const kids = f.player_profiles.filter(p => p.kind === 'child').length;
  const players = f.player_profiles.filter(p => p.kind !== 'shared').length;
  const card = el('li', { className: 'fam' },
    el('strong', { textContent: f.name }),
    el('div', { className: 'muted', textContent: `${players ? `${players} player profile${players > 1 ? 's' : ''} in the cloud, with no names. ` : ''}Riders are added in the car, and their names stay there.` }),
    el('h3', { textContent: 'Privacy' }),
    tick(s.sync_enabled, 'Sync progress between this family\'s cars and screens',
      'The card book, rides and finds. Turned off, every car keeps its own copy and nothing is sent.', on => void save({ sync_enabled: on })),
    tick(s.pairing_enabled, 'Allow new cars to be linked', 'Cars already linked stay linked.', on => void save({ pairing_enabled: on })),
    childAvailable
      ? tick(s.child_cloud_sync && consents.some(c => c.purpose === 'child_cloud_sync'), 'Children\'s progress in the cloud',
          `Needs your consent as their parent or guardian. Only a random id, an avatar and game progress are kept: never a name, an age or a birth date.${kids ? ` ${kids} child profile${kids > 1 ? 's' : ''} now.` : ''}`,
          async (on, box) => {
            if (on) {
              if (!consents.some(c => c.purpose === 'child_cloud_sync')) {
                if (!confirm('I am the parent or legal guardian of the children in this family, and I agree that their game progress (no names, ages or birth dates) is kept in Groo\'s cloud so it follows them between our devices. I can withdraw this at any time.')) { box.checked = false; return; }
                if (!(await rpc('record_consent', { p_family: f.id, p_purpose: 'child_cloud_sync', p_notice_version: NOTICE_VERSION, p_method: 'in_app_checkbox' }))) { box.checked = false; return; }
              }
            } else if (!confirm('Remove your children\'s profiles from the cloud? Each device keeps its own copy.')) { box.checked = true; return; }
            await save({ child_cloud_sync: on });
          })
      : tick(false, 'Children\'s progress in the cloud', 'Not available yet. Children\'s profiles stay on each device.', () => {}, true),
    el('h3', { textContent: 'Linked cars' }),
  );
  if (!cars.length) card.append(el('p', { className: 'muted', textContent: 'No cars linked. Use "Link a car" above.' }));
  for (const d of cars) {
    const b = el('button', { className: 'quiet', textContent: 'Unlink' });
    b.onclick = async () => {
      if (!confirm(`Unlink "${d.label}"? It stops syncing and keeps everything already on it.`)) return;
      if (await rpc('pair_unlink', { p_device: d.id })) await loadFamilies();
    };
    card.append(el('div', { className: 'item' },
      el('span', {}, d.label, el('small', { className: 'muted', textContent: ` · linked ${day(d.created_at)}${d.last_seen_at ? ` · last seen ${day(d.last_seen_at)}` : ''}` })), b));
  }
  if (consents.length) {
    card.append(el('h3', { textContent: 'Consents you gave' }));
    for (const c of consents) {
      const b = el('button', { className: 'quiet', textContent: 'Withdraw' });
      b.onclick = async () => {
        if (!confirm('Withdraw this consent? Anything that depends on it is switched off and removed from the cloud.')) return;
        if (await rpc('revoke_consent', { p_consent: c.id })) await loadFamilies();
      };
      card.append(el('div', { className: 'item' }, el('span', {}, PURPOSES[c.purpose] ?? c.purpose, el('small', { className: 'muted', textContent: ` · since ${day(c.granted_at)}` })), b));
    }
  }
  card.append(msg);
  return card;
}

void start();
