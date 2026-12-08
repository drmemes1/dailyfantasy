// The parent account page (/account): sign in with an emailed code, create a family, add grown-up profiles,
// download or delete your data. Child profiles are not offered: they stay on the device until decision D2.
import { getClient, oauthProviders, sendSignInCode, signInWithProvider, signOut, verifySignInCode } from '../backend/client';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const show = (id: string, on = true) => { $(id).hidden = !on; };
const say = (id: string, text: string, bad = false) => { const el = $(id); el.textContent = text; el.classList.toggle('bad', bad); };

async function start() {
  const sb = await getClient();
  if (!sb) { show('off'); return; }
  sb.auth.onAuthStateChange((_e, session) => { void render(!!session); });
  const { data } = await sb.auth.getSession();
  await render(!!data.session);

  for (const p of oauthProviders()) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'quiet';
    b.textContent = p === 'google' ? 'Continue with Google' : 'Continue with Apple';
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
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' }));
    a.download = 'groo-account-data.json';
    a.click();
  };
  $('delete').onclick = async () => {
    if (!confirm('Ask Groo to delete your account and every family where you are the only grown-up? This cannot be undone once processed.')) return;
    const { error } = await sb.rpc('request_account_deletion');
    say('data-msg', error ? error.message : 'Request received. We will process it and email you.', !!error);
  };
  $('signout').onclick = () => void signOut();
}

async function render(signedIn: boolean) {
  show('signin', !signedIn); show('home', signedIn); show('data', signedIn);
  if (signedIn) await loadFamilies();
}

async function loadFamilies() {
  const sb = (await getClient())!;
  const { data: families, error } = await sb.from('families').select('id, name, player_profiles(id, kind, nickname, age_bracket)').order('created_at');
  const list = $('families');
  list.replaceChildren();
  if (error) return say('home-msg', error.message, true);
  if (!families?.length) { list.innerHTML = '<li class="muted">No family yet. Create one below.</li>'; return; }
  for (const f of families as any[]) {
    const li = document.createElement('li');
    const grownUps = f.player_profiles.filter((p: any) => p.kind === 'adult');
    li.innerHTML = '<strong></strong><div class="muted"></div>';
    li.querySelector('strong')!.textContent = f.name;
    li.querySelector('div')!.textContent = grownUps.length
      ? `Grown-up players: ${grownUps.map((p: any) => p.nickname ?? 'unnamed').join(', ')}. Children's profiles stay on your devices.`
      : "No grown-up players yet. Children's profiles stay on your devices.";
    const add = document.createElement('button');
    add.className = 'quiet';
    add.textContent = 'Add a grown-up player';
    add.onclick = async () => {
      const nickname = prompt('Nickname (no full names)')?.trim();
      if (!nickname) return;
      const { error: e } = await sb.from('player_profiles').insert({ family_id: f.id, kind: 'adult', nickname, age_bracket: 'adult' });
      if (e) say('home-msg', e.message, true); else await loadFamilies();
    };
    li.append(add);
    list.append(li);
  }
}

void start();
