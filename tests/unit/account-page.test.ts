// @vitest-environment happy-dom
// The parent account page (F7c) against a fake Supabase: the accounts flag, linking a car with the code the car shows
// (typed or from its QR link), privacy settings, linked cars and the children's switch that stays locked.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const html = readFileSync(resolve(import.meta.dirname, '../../account.html'), 'utf8');
const body = html.slice(html.indexOf('<main>'), html.indexOf('</main>') + 7);

type Call = [string, Record<string, unknown>];
let calls: Call[];
let flagsOn: boolean;
let childAvailable: boolean;
let families: any[];

const fakeSb = {
  auth: { getSession: async () => ({ data: { session: { user: { id: 'u1' } } } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) },
  from: () => ({ select: () => ({ order: async () => ({ data: families, error: null }) }) }),
  rpc: async (fn: string, args: Record<string, unknown> = {}) => {
    calls.push([fn, args]);
    if (fn === 'get_public_config') return { data: { 'privacy.child_cloud_sync': childAvailable }, error: null };
    if (fn === 'pair_approve') return { data: args.p_code === 'ABC234' ? 'device-1' : null, error: null };
    return { data: null, error: null };
  },
};

const family = (over: Record<string, unknown> = {}) => ({
  id: 'fam-1', name: 'The Rivers',
  player_profiles: [{ id: 'p0', kind: 'shared' }],
  family_settings: { sync_enabled: true, pairing_enabled: true, child_cloud_sync: false },
  paired_devices: [
    { id: 'd1', label: 'Model Y', created_at: '2026-12-01T10:00:00Z', last_seen_at: '2026-12-07T10:00:00Z', revoked_at: null },
    { id: 'd2', label: 'Old car', created_at: '2026-11-01T10:00:00Z', last_seen_at: null, revoked_at: '2026-11-20T10:00:00Z' },
  ],
  consent_records: [],
  ...over,
});

async function open(hash = '') {
  document.body.innerHTML = body;
  history.replaceState(null, '', '/account' + hash);
  vi.stubGlobal('fetch', async () => ({ json: async () => ({ flags: { accounts: flagsOn } }) }));
  vi.doMock('../../src/backend/client', () => ({
    getClient: async () => fakeSb, oauthProviders: () => [],
    sendSignInCode: async () => ({ ok: true }), verifySignInCode: async () => ({ ok: true }),
    signInWithProvider: async () => {}, signOut: async () => {},
  }));
  await import('../../src/account/main');
  await vi.waitFor(() => { if (document.querySelector('#off:not([hidden]), #families li') === null) throw new Error('not ready'); });
}
const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const text = (sel: string) => $(sel).textContent ?? '';
const tick = (title: string) => [...document.querySelectorAll('label.tick')].find(l => l.textContent?.includes(title))!.querySelector('input') as HTMLInputElement;
const submit = async (id: string) => { $(id).dispatchEvent(new Event('submit', { cancelable: true })); await vi.waitFor(() => { if (/Linking…/.test(text('#pair-msg'))) throw new Error('busy'); }); };

beforeEach(() => {
  vi.resetModules();
  calls = []; flagsOn = true; childAvailable = false; families = [family()];
  sessionStorage.clear();
  vi.stubGlobal('confirm', () => true);
});
afterEach(() => { vi.unstubAllGlobals(); vi.doUnmock('../../src/backend/client'); });

describe('the account page', () => {
  it('stays closed while the accounts flag is off', async () => {
    flagsOn = false;
    await open();
    expect($('#off').hidden).toBe(false);
    expect(text('#off-why')).toMatch(/still being tested/);
    expect($('#signin').hidden).toBe(true);
    expect(calls).toEqual([]);
  });

  it('fills in the code from the car\'s QR link and links the car', async () => {
    await open('#pair=abc234');
    expect(location.hash).toBe('');   // the code doesn't stay in the address bar or history
    expect(($('#pair-code') as HTMLInputElement).value).toBe('ABC234');
    expect($('#pair-family-row').hidden).toBe(true);   // one family: nothing to choose
    await submit('#pair-form');
    expect(calls).toContainEqual(['pair_approve', { p_code: 'ABC234', p_family: 'fam-1' }]);
    expect(text('#pair-msg')).toMatch(/Car linked/);
    expect(sessionStorage.getItem('groo_pair_code')).toBeNull();
  });

  it('says so when a typed code is malformed or doesn\'t match', async () => {
    await open();
    ($('#pair-code') as HTMLInputElement).value = 'abc';
    await submit('#pair-form');
    expect(text('#pair-msg')).toMatch(/6 letters and numbers/);
    expect(calls.some(c => c[0] === 'pair_approve')).toBe(false);
    ($('#pair-code') as HTMLInputElement).value = 'xyz 789';
    await submit('#pair-form');
    expect(calls).toContainEqual(['pair_approve', { p_code: 'XYZ789', p_family: 'fam-1' }]);
    expect(text('#pair-msg')).toMatch(/didn't match/);
  });

  it('lets a parent pick the family when there are several', async () => {
    families = [family(), family({ id: 'fam-2', name: 'Grandma\'s' })];
    await open();
    expect($('#pair-family-row').hidden).toBe(false);
    expect([...document.querySelectorAll('#pair-family option')].map(o => o.textContent)).toEqual(['The Rivers', 'Grandma\'s']);
  });

  it('lists linked cars (not unlinked ones) and unlinks', async () => {
    await open();
    expect(text('#families')).toContain('Model Y');
    expect(text('#families')).not.toContain('Old car');
    const unlink = [...document.querySelectorAll('#families button')].find(b => b.textContent === 'Unlink') as HTMLButtonElement;
    unlink.click();
    await vi.waitFor(() => { if (!calls.some(c => c[0] === 'pair_unlink')) throw new Error('waiting'); });
    expect(calls).toContainEqual(['pair_unlink', { p_device: 'd1' }]);
  });

  it('changes one privacy setting at a time', async () => {
    await open();
    const sync = tick('Sync progress');
    sync.checked = false;
    sync.dispatchEvent(new Event('change'));
    await vi.waitFor(() => { if (!calls.some(c => c[0] === 'set_family_settings')) throw new Error('waiting'); });
    expect(calls).toContainEqual(['set_family_settings', { p_family: 'fam-1', p_sync: false, p_pairing: null, p_children: null }]);
  });

  it('keeps children\'s cloud sync locked until the owner opens it, then asks for consent first', async () => {
    await open();
    expect(tick('Children').disabled).toBe(true);
    expect(text('#families')).toMatch(/Not available yet/);

    vi.resetModules();
    childAvailable = true; calls = [];
    await open();
    const kids = tick('Children');
    expect(kids.disabled).toBe(false);
    kids.checked = true;
    kids.dispatchEvent(new Event('change'));
    await vi.waitFor(() => { if (!calls.some(c => c[0] === 'set_family_settings')) throw new Error('waiting'); });
    const names = calls.map(c => c[0]);
    expect(names.indexOf('record_consent')).toBeGreaterThan(-1);
    expect(names.indexOf('record_consent')).toBeLessThan(names.indexOf('set_family_settings'));
    expect(calls.find(c => c[0] === 'record_consent')![1]).toMatchObject({ p_family: 'fam-1', p_purpose: 'child_cloud_sync', p_method: 'in_app_checkbox' });
  });

  it('records nothing if the parent doesn\'t agree', async () => {
    childAvailable = true;
    vi.stubGlobal('confirm', () => false);
    await open();
    const kids = tick('Children');
    kids.checked = true;
    kids.dispatchEvent(new Event('change'));
    await new Promise(r => setTimeout(r, 20));
    expect(kids.checked).toBe(false);
    expect(calls.some(c => c[0] === 'record_consent' || c[0] === 'set_family_settings')).toBe(false);
  });
});
