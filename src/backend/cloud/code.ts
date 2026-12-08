// Pairing codes (F7): six characters from an alphabet without look-alikes (no I, O, 0 or 1), shown in the car as
// "ABC 123" and typed, or scanned as a link, on a parent's phone.
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;

/** What a parent typed, made comparable: upper case, without spaces or dashes. */
export function normalizeCode(s: string): string {
  return String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
export function isCode(s: string): boolean { return CODE_RE.test(normalizeCode(s)); }

/** "ABC123" as the car shows it: "ABC 123". */
export function formatCode(code: string): string { const c = normalizeCode(code); return c.length === 6 ? `${c.slice(0, 3)} ${c.slice(3)}` : c; }

/** The link in the car's QR code, which opens the account page with the code filled in. */
export function pairUrl(accountUrl: string, code: string): string { return `${accountUrl}#pair=${normalizeCode(code)}`; }

/** The code from an account page address like /account#pair=ABC123, if there is a valid one. */
export function codeFromHash(hash: string): string | null {
  const m = /(?:^#|&)pair=([A-Za-z0-9 -]{6,9})/.exec(hash ?? '');
  const c = m ? normalizeCode(m[1]) : '';
  return CODE_RE.test(c) ? c : null;
}
