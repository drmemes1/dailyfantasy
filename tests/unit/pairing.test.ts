// @vitest-environment happy-dom
// F7 device pairing on the car: the code screen, the parked-only rule, approval, expiry and unlinking.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { codeFromHash, formatCode, isCode, normalizeCode, pairUrl } from '../../src/backend/cloud/code';
import { mountPairing, qrSvg, type Rpc } from '../../src/backend/cloud/pair';
import type { DeviceLink } from '../../src/backend/cloud/link';

describe('pairing codes', () => {
  it('reads codes the way a parent might type them', () => {
    expect(normalizeCode(' abc-123 ')).toBe('ABC123');
    expect(isCode('abc 234')).toBe(true);
    expect(isCode('ABC12')).toBe(false);
    expect(isCode('ABCIO1')).toBe(false);   // no look-alikes in the alphabet
    expect(formatCode('abc234')).toBe('ABC 234');
  });
  it('round-trips through the QR link', () => {
    const url = pairUrl('https://groo.example/account', 'abc234');
    expect(url).toBe('https://groo.example/account#pair=ABC234');
    expect(codeFromHash(new URL(url).hash)).toBe('ABC234');
    expect(codeFromHash('#pair=nope')).toBeNull();
    expect(codeFromHash('')).toBeNull();
  });
  it('draws a QR code', () => {
    const svg = qrSvg('https://groo.example/account#pair=ABC234');
    expect(svg).toMatch(/^<svg [^>]*viewBox="-2 -2 \d+ \d+"/);
    expect(svg).toContain('<path d="M');
  });
});

describe('the car\'s pairing panel', () => {
  let t = 1_000_000;
  let parked = true;
  let link: DeviceLink | null = null;
  let status: Record<string, unknown> = { status: 'waiting' };
  let calls: Array<[string, Record<string, unknown>]> = [];
  let down = false;
  let ui: ReturnType<typeof mountPairing>;
  const onLinked = vi.fn((l: DeviceLink) => { link = l; });
  const onUnlinked = vi.fn(() => { link = null; });
  const rpc: Rpc = async (fn, args) => {
    calls.push([fn, args]);
    if (fn === 'pair_start') return { data: { code: 'ABC234', token: 'x'.repeat(64), expires_at: new Date(t + 600_000).toISOString() }, error: null };
    if (down) return { data: null, error: { message: 'Failed to fetch' } };
    if (fn === 'pair_status') return { data: status, error: null };
    if (fn === 'device_unlink') return { data: null, error: null };
    return { data: null, error: { message: 'unknown' } };
  };
  const $ = (sel: string) => document.querySelector(sel) as HTMLElement | null;
  const button = (text: string) => [...document.querySelectorAll('button')].find(b => b.textContent === text) as HTMLButtonElement | undefined;
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };

  beforeEach(() => {
    vi.useFakeTimers();
    t = 1_000_000; down = false; parked = true; link = null; status = { status: 'waiting' }; calls = [];
    onLinked.mockClear(); onUnlinked.mockClear();
    document.body.innerHTML = '<div id="setup"><p id="sofar"></p></div>';
    ui = mountPairing(document, $('#setup')!, {
      rpc, parked: () => parked, link: () => link, onLinked, onUnlinked,
      accountUrl: 'https://groo.example/account', pollMs: 3000, tickMs: 1000, now: () => t,
    });
  });
  afterEach(() => { ui.destroy(); vi.useRealTimers(); });

  it('shows "Link this car" on the start screen only while parked', async () => {
    expect($('#carlink')!.style.display).toBe('');
    expect(button('Link this car')).toBeTruthy();
    expect($('#carlink')!.nextElementSibling?.id).toBe('sofar');
    parked = false;
    vi.advanceTimersByTime(1000);
    expect($('#carlink')!.style.display).toBe('none');
    button('Link this car')!.click();   // even if something presses it while moving, nothing happens
    await flush();
    expect(calls).toEqual([]);
  });

  it('shows a code and QR, waits for a parent, then links', async () => {
    button('Link this car')!.click();
    await flush();
    expect(calls[0]).toEqual(['pair_start', { p_label: 'Car' }]);
    expect($('#pairbox .code')!.textContent).toBe('ABC 234');
    expect($('#pairbox svg')).toBeTruthy();
    expect($('#pairbox')!.textContent).toContain('groo.example/account');
    expect($('#pairbox')!.textContent).toContain('10 more minutes');

    vi.advanceTimersByTime(3000); await flush();
    expect(calls.filter(c => c[0] === 'pair_status')).toHaveLength(1);
    expect(ui.state().kind).toBe('code');

    status = { status: 'linked', device_id: 'd1', family_id: 'f1', family_name: 'The Rivers' };
    vi.advanceTimersByTime(3000); await flush();
    expect(onLinked).toHaveBeenCalledOnce();
    expect(onLinked.mock.calls[0][0]).toMatchObject({ token: 'x'.repeat(64), deviceId: 'd1', familyId: 'f1', familyName: 'The Rivers' });
    expect($('#pairbox')!.textContent).toContain('The Rivers');
    const asked = calls.length;
    vi.advanceTimersByTime(9000); await flush();
    expect(calls.length).toBe(asked);   // it stops asking once linked

    button('Done')!.click();
    expect($('#pairbox')).toBeNull();
    expect($('#carlink')!.textContent).toContain('Linked to The Rivers.');
  });

  it('closes the code screen and stops asking when the car moves', async () => {
    button('Link this car')!.click();
    await flush();
    expect($('#pairbox')).toBeTruthy();
    parked = false;
    vi.advanceTimersByTime(1000); await flush();
    expect($('#pairbox')).toBeNull();
    const asked = calls.length;
    vi.advanceTimersByTime(30_000); await flush();
    expect(calls.length).toBe(asked);
  });

  it('says when the code ran out and offers a new one', async () => {
    button('Link this car')!.click();
    await flush();
    status = { status: 'expired' };
    vi.advanceTimersByTime(3000); await flush();
    expect(ui.state().kind).toBe('expired');
    expect($('#pairbox')!.textContent).toContain('ran out');
    button('Get a new code')!.click();
    await flush();
    expect(calls.filter(c => c[0] === 'pair_start')).toHaveLength(2);
    expect(ui.state().kind).toBe('code');
  });

  it('keeps trying through a dropped connection', async () => {
    button('Link this car')!.click();
    await flush();
    down = true;
    vi.advanceTimersByTime(9000); await flush();
    expect(ui.state().kind).toBe('code');   // a failed check is not the end
    down = false;
    status = { status: 'linked', device_id: 'd1', family_id: 'f1', family_name: 'The Rivers' };
    vi.advanceTimersByTime(3000); await flush();
    expect(onLinked).toHaveBeenCalledOnce();
  });

  it('unlinks only after a second press', async () => {
    link = { token: 'y'.repeat(64), deviceId: 'd1', familyId: 'f1', familyName: 'The Rivers', linkedAt: '' };
    ui.tick();
    expect($('#carlink')!.textContent).toContain('Linked to The Rivers.');
    button('Unlink this car')!.click();
    expect(button('Keep it linked')).toBeTruthy();
    expect(calls).toEqual([]);
    button('Unlink this car')!.click();
    await flush();
    expect(calls).toEqual([['device_unlink', { p_token: 'y'.repeat(64) }]]);
    expect(onUnlinked).toHaveBeenCalledOnce();
    expect(button('Link this car')).toBeTruthy();
  });
});
