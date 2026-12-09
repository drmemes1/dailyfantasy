// Groo Studio (/admin): where staff create, balance, test and publish the game. It is a separate page from the game and loads the Supabase client only
// here. Getting in is checked by the database, not this page:
//   1. sign in with a password (or an emailed code, the first time and if the password is forgotten),
//   2. the account's email must be on the admin allow-list (private.admin_allowed_emails, kept by the owner),
//   3. at least one admin role.
// An authenticator code is asked for only while admin.require_mfa is on (the owner turned it off for password sign-in).
// With no backend configured, ?demo opens the same dashboard on in-memory demo data.
// Fonts are bundled with the Studio (latin only), never fetched from a font service, and never part of the game page.
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/figtree/latin-800.css';
import { backendConfig } from '../backend/config';
import { getClient, sendSignInCode, signInWithPassword, signOut, verifySignInCode } from '../backend/client';
import { LiveAdminApi } from './api';
import type { AdminApi } from './api';
import { DemoAdminApi } from './demo';
import { ALIASES, PAGES, setRender } from './pages';
import { h, toast } from './ui';

const root = document.getElementById('app')!;
const SET_PASSWORD = 'groo-studio-set-password';
const ENV = (import.meta.env.VITE_GROO_ENV as string | undefined)?.trim() || 'Development';

function screen(title: string, ...body: Array<Node | string | null>) {
  root.replaceChildren(h('div', { class: 'gate' }, h('div', { class: 'gate-card' },
    h('div', { class: 'brand' }, h('span', { class: 'logo' }, 'groo'), h('span', { class: 'brand-sub' }, 'STUDIO')),
    h('h1', {}, title), ...body)));
}

async function start() {
  const params = new URLSearchParams(location.search);
  if (!backendConfig()) {
    if (params.has('demo')) {
      const perms = params.get('demo')?.split(',').filter(Boolean);
      return shell(new DemoAdminApi(perms?.length ? perms : ['*']), 'you@demo.groo', 'Demo');
    }
    return screen('Not connected',
      h('p', { class: 'muted' }, 'This copy of Groo has no backend configured, so there is nothing to administer. Set the Supabase variables (docs/DEPLOYMENT.md) and redeploy.'),
      h('a', { class: 'button primary', href: '?demo' }, 'Open the demo'),
      h('p', { class: 'muted small' }, 'The demo uses the game\'s own content in this tab only. Nothing is saved or sent.'));
  }
  const sb = (await getClient())!;
  sb.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') void start(); });
  const { data } = await sb.auth.getSession();
  if (!data.session) return signIn();

  const email = data.session.user.email ?? '';
  const out = h('button', { class: 'quiet', onclick: () => void signOut() }, 'Sign out');
  const { data: access, error } = await sb.rpc('admin_access');
  if (error) return screen('Studio is unavailable', h('p', { class: 'msg' }, error.message), out);
  if (!access?.allowed) {
    return screen('Not a Studio account', h('p', { class: 'muted' }, `${email} can't open Groo Studio. Only the accounts the owner has approved can.`), out);
  }
  const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if ((access.mfa_required || aal.data?.nextLevel === 'aal2') && aal.data?.currentLevel !== 'aal2') return secondFactor(aal.data?.nextLevel === 'aal2');
  if (sessionStorage.getItem(SET_PASSWORD)) return setPassword(true);

  const api = new LiveAdminApi(sb);
  const me = await api.me().catch(() => ({ email, permissions: [] as string[] }));
  if (!me.permissions.length) {
    return screen('No admin role yet',
      h('p', { class: 'muted' }, `${me.email} is approved for Studio but has no role yet. The first one is given once, from the Supabase SQL editor: `,
        h('code', {}, 'select public.bootstrap_super_admin(\'your email\');'), '. After that, roles are given in Settings, Staff and roles.'),
      out);
  }
  return shell(api, me.email, ENV);
}

function signIn() {
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'username', required: true });
  const password = h('input', { id: 'password', type: 'password', autocomplete: 'current-password', required: true });
  const code = h('input', { id: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', required: true });
  const msg = h('p', { class: 'msg', role: 'status' });
  const withPassword = h('form', { onsubmit: async (e: Event) => {
    e.preventDefault();
    msg.textContent = 'Signing in…';
    const r = await signInWithPassword(email.value.trim(), password.value);
    if (r.ok) { msg.textContent = ''; void start(); } else msg.textContent = `That didn't work: ${r.error}. No password yet, or forgot it? Use an emailed code.`;
  } }, h('label', { for: 'email' }, 'Email'), email, h('label', { for: 'password' }, 'Password'), password, h('button', { class: 'primary' }, 'Sign in'));
  const step2 = h('form', { hidden: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    const r = await verifySignInCode(email.value.trim(), code.value);
    if (r.ok) { sessionStorage.setItem(SET_PASSWORD, '1'); void start(); } else msg.textContent = `That code didn't work: ${r.error}`;
  } }, h('label', { for: 'code' }, 'Code from the email'), code, h('button', { class: 'primary' }, 'Continue'));
  const byCode = h('button', { type: 'button', class: 'quiet', onclick: async () => {
    if (!email.reportValidity()) return;
    msg.textContent = 'Sending…';
    const r = await sendSignInCode(email.value.trim(), '/admin');
    if (!r.ok) { msg.textContent = `Couldn't send the code: ${r.error}`; return; }
    withPassword.hidden = true; byCode.hidden = true; step2.hidden = false;
    msg.textContent = 'Check your email for the six-digit code. You can set a password next.'; code.focus();
  } }, 'Email me a code instead');
  screen('Sign in', h('p', { class: 'muted' }, 'For the people building Groo.'), withPassword, step2, byCode, msg);
}

/** Sets (or changes) the signed-in account's password. After a code sign-in it is offered once, and can be skipped. */
function setPassword(first: boolean) {
  const pw = h('input', { id: 'pw', type: 'password', autocomplete: 'new-password', minlength: 10, required: true });
  const again = h('input', { id: 'pw2', type: 'password', autocomplete: 'new-password', minlength: 10, required: true });
  const msg = h('p', { class: 'msg', role: 'status' });
  const done = () => { sessionStorage.removeItem(SET_PASSWORD); void start(); };
  screen(first ? 'Set a password' : 'Change your password',
    h('p', { class: 'muted' }, 'At least 10 characters. Next time, sign in with your email and this password.'),
    h('form', { onsubmit: async (e: Event) => {
      e.preventDefault();
      if (pw.value !== again.value) { msg.textContent = 'The two passwords are different.'; return; }
      msg.textContent = 'Saving…';
      const sb = (await getClient())!;
      const { error } = await sb.auth.updateUser({ password: pw.value });
      if (error) { msg.textContent = `Couldn't save it: ${error.message}`; return; }
      done();
    } }, h('label', { for: 'pw' }, 'New password'), pw, h('label', { for: 'pw2' }, 'Type it again'), again, h('button', { class: 'primary' }, 'Save password')),
    msg, h('button', { class: 'quiet', onclick: done }, first ? 'Skip for now' : 'Cancel'));
  pw.focus();
}

async function secondFactor(hasFactor: boolean) {
  const sb = (await getClient())!;
  const code = h('input', { id: 'totp', inputmode: 'numeric', autocomplete: 'one-time-code', required: true, maxlength: 6 });
  const msg = h('p', { class: 'msg', role: 'status' });
  let factorId = '';
  const parts: Node[] = [];
  if (hasFactor) {
    const { data } = await sb.auth.mfa.listFactors();
    factorId = data?.totp.find(f => f.status === 'verified')?.id ?? '';
    parts.push(h('p', { class: 'muted' }, 'Enter the six-digit code from your authenticator app.'));
  } else {
    // A setup that was started and never finished (a reload, a QR shown to someone else) is removed first, so every
    // visit shows a fresh key and the names never clash.
    const { data: existing } = await sb.auth.mfa.listFactors();
    for (const f of existing?.all ?? []) if (f.factor_type === 'totp' && f.status === 'unverified') await sb.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Groo admin ${new Date().toISOString().slice(0, 16).replace('T', ' ')}` });
    if (error || !data) return screen('Second factor', h('p', { class: 'msg' }, `Couldn't start: ${error?.message ?? 'unknown error'}. Is TOTP turned on in Supabase Auth?`));
    factorId = data.id;
    parts.push(h('p', { class: 'muted' }, 'Admin pages need a second factor. Scan this with an authenticator app (1Password, Google Authenticator, Authy…), then enter the code it shows.'),
      h('img', { class: 'qr', src: data.totp.qr_code, alt: 'QR code for your authenticator app', width: 200, height: 200 }),
      h('details', {}, h('summary', {}, 'Can\'t scan? Type this key instead'), h('code', { class: 'secret' }, data.totp.secret)));
  }
  screen(hasFactor ? 'Second factor' : 'Set up a second factor', ...parts,
    h('form', { onsubmit: async (e: Event) => {
      e.preventDefault();
      const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code: code.value.replace(/\s/g, '') });
      if (error) msg.textContent = `That code didn't work: ${error.message}`; else void start();
    } }, h('label', { for: 'totp' }, 'Code'), code, h('button', { class: 'primary' }, 'Verify')),
    msg, h('button', { class: 'quiet', onclick: () => void signOut() }, 'Sign out'));
  code.focus();
}

// Light by default; dark is a choice remembered on this computer (admin.html applies it before the first paint).
function themeButton() {
  const label = () => document.documentElement.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
  const b = h('button', { class: 'quiet small theme', 'aria-label': label(), title: label(), onclick: () => {
    const dark = document.documentElement.dataset.theme !== 'dark';
    if (dark) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme;
    try { localStorage.setItem('groo-studio-theme', dark ? 'dark' : 'light'); } catch { /* private mode: just this visit */ }
    b.textContent = dark ? '☀' : '☾'; b.setAttribute('aria-label', label()); b.title = label();
  } }, document.documentElement.dataset.theme === 'dark' ? '☀' : '☾');
  return b;
}

function shell(api: AdminApi, email: string, env: string) {
  let perms: string[] = [];
  const nav = h('nav', { class: 'side-nav', 'aria-label': 'Sections' });
  const title = h('h1', {});
  const main = h('main', { class: 'content', id: 'content' });

  let shown = 0;   // a page that finishes loading after another was opened is dropped, never drawn over it
  const render = async () => {
    const mine = ++shown;
    const [raw, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
    const id = ALIASES[raw] ?? raw;
    const allowed = PAGES.filter(p => p.allowed(perms));
    const page = allowed.find(p => p.id === id) ?? allowed[0];
    nav.replaceChildren(...allowed.map(p => h('a', { href: `#/${p.id}`, class: p === page ? 'active' : undefined, 'aria-current': p === page ? 'page' : undefined },
      h('span', { class: 'icon', 'aria-hidden': 'true' }, p.icon), p.label)));
    title.textContent = page.label;
    main.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
    try {
      const el = await page.render({ api, perms });
      if (mine === shown) main.replaceChildren(el);
    } catch (e: any) {
      if (mine === shown) main.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'This page couldn\'t load'), h('p', { class: 'bad' }, e?.message ?? String(e))));
    }
    void rest;
  };
  setRender(render);

  root.replaceChildren(h('div', { class: 'app' },
    h('aside', { class: 'side' },
      h('div', { class: 'brand' }, h('span', { class: 'logo' }, 'groo'), h('span', { class: 'brand-sub' }, 'STUDIO')),
      nav,
      h('div', { class: 'side-foot' }, h('span', { class: `env env-${env.toLowerCase()}` }, env), themeButton())),
    h('div', { class: 'main' },
      h('header', { class: 'top' }, title,
        api.mode === 'demo' ? h('span', { class: 'demo-note' }, 'Demo data: nothing is saved') : null,
        h('div', { class: 'who' }, h('span', { class: 'muted' }, email),
          api.mode === 'live' ? h('button', { class: 'quiet small', onclick: () => setPassword(false) }, 'Password') : null,
          api.mode === 'live' ? h('button', { class: 'quiet small', onclick: () => void signOut() }, 'Sign out') : null)),
      main)));

  window.addEventListener('hashchange', () => void render());
  void api.me().then(me => { perms = me.permissions; return render(); }).catch(e => toast(e.message, true));
}

void start();
