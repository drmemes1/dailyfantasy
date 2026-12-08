// Groo Studio (/admin): where staff create, balance, test and publish the game. It is a separate page from the game and loads the Supabase client only
// here. Getting in takes three steps, each checked by the database, not this page:
//   1. sign in with an emailed code,
//   2. a second factor (an authenticator app), because every admin permission needs an aal2 session,
//   3. at least one admin role.
// With no backend configured, ?demo opens the same dashboard on in-memory demo data.
// Fonts are bundled with the Studio (latin only), never fetched from a font service, and never part of the game page.
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-700.css';
import '@fontsource/figtree/latin-800.css';
import { backendConfig } from '../backend/config';
import { getClient, sendSignInCode, signOut, verifySignInCode } from '../backend/client';
import { LiveAdminApi } from './api';
import type { AdminApi } from './api';
import { DemoAdminApi } from './demo';
import { ALIASES, PAGES, setRender } from './pages';
import { h, toast } from './ui';

const root = document.getElementById('app')!;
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

  const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.data?.currentLevel !== 'aal2') return secondFactor(aal.data?.nextLevel === 'aal2');

  const api = new LiveAdminApi(sb);
  const me = await api.me().catch(() => ({ email: data.session!.user.email ?? '', permissions: [] as string[] }));
  if (!me.permissions.length) {
    return screen('No admin role',
      h('p', { class: 'muted' }, `${me.email} is signed in with a second factor but has no admin role. A super admin can grant one in Settings, Staff and roles.`),
      h('button', { class: 'quiet', onclick: () => void signOut() }, 'Sign out'));
  }
  return shell(api, me.email, ENV);
}

function signIn() {
  const email = h('input', { id: 'email', type: 'email', autocomplete: 'email', required: true });
  const code = h('input', { id: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', required: true });
  const msg = h('p', { class: 'msg', role: 'status' });
  const step2 = h('form', { hidden: true, onsubmit: async (e: Event) => {
    e.preventDefault();
    const r = await verifySignInCode(email.value.trim(), code.value);
    if (r.ok) void start(); else msg.textContent = `That code didn't work: ${r.error}`;
  } }, h('label', { for: 'code' }, 'Code from the email'), code, h('button', { class: 'primary' }, 'Continue'));
  const step1 = h('form', { onsubmit: async (e: Event) => {
    e.preventDefault();
    msg.textContent = 'Sending…';
    const r = await sendSignInCode(email.value.trim(), '/admin');
    if (!r.ok) { msg.textContent = `Couldn't send the code: ${r.error}`; return; }
    step1.hidden = true; step2.hidden = false; msg.textContent = 'Check your email for the six-digit code.'; code.focus();
  } }, h('label', { for: 'email' }, 'Staff email'), email, h('button', { class: 'primary' }, 'Email me a code'));
  screen('Sign in', h('p', { class: 'muted' }, 'For Groo staff. You will also need your authenticator app.'), step1, step2, msg);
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

  const render = async () => {
    const [raw, ...rest] = location.hash.replace(/^#\/?/, '').split('/');
    const id = ALIASES[raw] ?? raw;
    const allowed = PAGES.filter(p => p.allowed(perms));
    const page = allowed.find(p => p.id === id) ?? allowed[0];
    nav.replaceChildren(...allowed.map(p => h('a', { href: `#/${p.id}`, class: p === page ? 'active' : undefined, 'aria-current': p === page ? 'page' : undefined },
      h('span', { class: 'icon', 'aria-hidden': 'true' }, p.icon), p.label)));
    title.textContent = page.label;
    main.replaceChildren(h('p', { class: 'loading' }, 'Loading…'));
    try {
      main.replaceChildren(await page.render({ api, perms }));
    } catch (e: any) {
      main.replaceChildren(h('div', { class: 'card' }, h('h2', {}, 'This page couldn\'t load'), h('p', { class: 'bad' }, e?.message ?? String(e))));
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
          api.mode === 'live' ? h('button', { class: 'quiet small', onclick: () => void signOut() }, 'Sign out') : null)),
      main)));

  window.addEventListener('hashchange', () => void render());
  void api.me().then(me => { perms = me.permissions; return render(); }).catch(e => toast(e.message, true));
}

void start();
